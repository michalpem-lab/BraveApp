-- Core schema for the Team Goals Management Platform.
-- Identity: managers are email users; team members join anonymously through an invite code.
-- Manager-only rules (goal status, goal rank, assessment lock) are enforced here, not only in the API.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.category as enum ('quality', 'technology', 'efficiency', 'innovation', 'operation', 'people');
create type public.member_role as enum ('manager', 'member');
create type public.assessment_status as enum ('draft', 'locked');
create type public.goal_status as enum ('active', 'completed', 'postponed', 'not_applicable', 'stopped', 'not_completed');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  year integer not null check (year between 2000 and 2100),
  manager_id uuid not null references auth.users (id) on delete cascade,
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role public.member_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_members_user_id_idx on public.project_members (user_id);

create table public.level_definitions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  category public.category not null,
  level smallint not null check (level between 1 and 5),
  body text not null check (char_length(body) between 1 and 2000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (project_id, category, level)
);

create table public.level_definition_versions (
  id uuid primary key default gen_random_uuid(),
  definition_id uuid not null references public.level_definitions (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  body text not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index level_definition_versions_definition_idx on public.level_definition_versions (definition_id, changed_at desc);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  status public.assessment_status not null default 'draft',
  definitions_snapshot jsonb,
  created_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by uuid references auth.users (id) on delete set null
);
create unique index assessments_one_draft_per_project on public.assessments (project_id) where status = 'draft';

create table public.assessment_entries (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  category public.category not null,
  current_level smallint check (current_level between 1 and 5),
  current_explanation text not null default '' check (char_length(current_explanation) <= 2000),
  target_level smallint check (target_level between 1 and 5),
  target_description text not null default '' check (char_length(target_description) <= 2000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (assessment_id, category)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  category public.category not null,
  title text not null check (char_length(title) between 3 and 200),
  description text not null default '' check (char_length(description) <= 4000),
  success_metric text not null check (char_length(success_metric) between 1 and 500),
  target_date date,
  owner_id uuid,
  rank integer not null default 0,
  status public.goal_status not null default 'active',
  status_changed_at timestamptz,
  status_changed_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Owner must be a member of the same project.
  foreign key (project_id, owner_id) references public.project_members (project_id, user_id) on delete set null (owner_id)
);
create index goals_project_rank_idx on public.goals (project_id, rank);

create table public.goal_progress_updates (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  percent_complete numeric(5, 2) check (percent_complete between 0 and 100),
  metric_value numeric,
  metric_target numeric,
  metric_unit text check (char_length(metric_unit) <= 40),
  note text not null default '' check (char_length(note) <= 2000),
  author_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Objective metrics over status alone: every update must carry a number.
  check (percent_complete is not null or metric_value is not null)
);
create index goal_progress_updates_goal_idx on public.goal_progress_updates (goal_id, created_at desc);

create table public.goal_comments (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  parent_id uuid references public.goal_comments (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  author_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index goal_comments_goal_idx on public.goal_comments (goal_id, created_at);

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER so policies can call them without recursion)
-- ---------------------------------------------------------------------------
create function public.is_project_member(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = pid and m.user_id = (select auth.uid())
  );
$$;

create function public.is_project_manager(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = pid and p.manager_id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- level_definitions: stamp editor, freeze identity columns, record every body version.
create function public.level_definitions_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.project_id <> old.project_id or new.category <> old.category or new.level <> old.level then
    raise exception 'Level definition identity cannot change' using errcode = '42501';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

create trigger level_definitions_before_update
before update on public.level_definitions
for each row execute function public.level_definitions_before_update();

create function public.level_definitions_record_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.body is distinct from old.body then
    insert into public.level_definition_versions (definition_id, project_id, body, changed_by)
    values (new.id, new.project_id, new.body, auth.uid());
  end if;
  return null;
end;
$$;

create trigger level_definitions_record_version
after insert or update on public.level_definitions
for each row execute function public.level_definitions_record_version();

-- assessment_entries: locked assessments are immutable.
create function public.assessment_entries_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assessment_id <> old.assessment_id or new.project_id <> old.project_id or new.category <> old.category then
    raise exception 'Assessment entry identity cannot change' using errcode = '42501';
  end if;
  -- FOR SHARE serialises with lock_assessment's FOR UPDATE, so an in-flight edit cannot land after the lock.
  if (select a.status from public.assessments a where a.id = old.assessment_id for share) = 'locked' then
    raise exception 'Assessment is locked' using errcode = '42501';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

create trigger assessment_entries_before_update
before update on public.assessment_entries
for each row execute function public.assessment_entries_before_update();

-- goals: server-assigned rank/author on insert; status and rank changes are manager-only.
create function public.goals_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_by := auth.uid();
  new.status := 'active';
  new.status_changed_at := null;
  new.status_changed_by := null;
  new.rank := coalesce((select max(g.rank) from public.goals g where g.project_id = new.project_id), 0) + 1;
  return new;
end;
$$;

create trigger goals_before_insert
before insert on public.goals
for each row execute function public.goals_before_insert();

create function public.goals_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_id <> old.project_id or new.created_by is distinct from old.created_by then
    raise exception 'Goal identity cannot change' using errcode = '42501';
  end if;
  if (new.status is distinct from old.status or new.rank is distinct from old.rank)
     and not public.is_project_manager(old.project_id) then
    raise exception 'Only the manager can change goal status or priority' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    new.status_changed_by := auth.uid();
  else
    new.status_changed_at := old.status_changed_at;
    new.status_changed_by := old.status_changed_by;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger goals_before_update
before update on public.goals
for each row execute function public.goals_before_update();

-- Progress updates and comments: derive project_id from the goal and stamp the author.
create function public.goal_child_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select g.project_id into new.project_id from public.goals g where g.id = new.goal_id;
  if new.project_id is null then
    raise exception 'Goal not found' using errcode = '23503';
  end if;
  new.author_id := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

create trigger goal_progress_updates_before_insert
before insert on public.goal_progress_updates
for each row execute function public.goal_child_before_insert();

create function public.goal_comments_validate_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent record;
begin
  if new.parent_id is not null then
    select c.goal_id, c.parent_id into parent from public.goal_comments c where c.id = new.parent_id;
    if not found or parent.goal_id <> new.goal_id then
      raise exception 'Parent comment must belong to the same goal' using errcode = '23503';
    end if;
    if parent.parent_id is not null then
      raise exception 'Replies can only be one level deep' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- Trigger names fire alphabetically: project_id is resolved before the parent check.
create trigger goal_comments_before_insert
before insert on public.goal_comments
for each row execute function public.goal_child_before_insert();

create trigger goal_comments_validate_parent
before insert on public.goal_comments
for each row execute function public.goal_comments_validate_parent();

-- ---------------------------------------------------------------------------
-- Row level security (one policy per operation and role)
-- ---------------------------------------------------------------------------
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.level_definitions enable row level security;
alter table public.level_definition_versions enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_entries enable row level security;
alter table public.goals enable row level security;
alter table public.goal_progress_updates enable row level security;
alter table public.goal_comments enable row level security;

-- projects: created/rotated only through RPCs.
create policy "members can view their projects" on public.projects
  for select to authenticated using ((select public.is_project_member(id)));

-- project_members: joined only through join_project().
create policy "members can view fellow members" on public.project_members
  for select to authenticated using ((select public.is_project_member(project_id)));
create policy "manager can remove other members" on public.project_members
  for delete to authenticated
  using ((select public.is_project_manager(project_id)) and user_id <> (select auth.uid()));

-- level_definitions: seeded by create_project(); any member may edit the text.
create policy "members can view level definitions" on public.level_definitions
  for select to authenticated using ((select public.is_project_member(project_id)));
create policy "members can edit level definitions" on public.level_definitions
  for update to authenticated
  using ((select public.is_project_member(project_id)))
  with check ((select public.is_project_member(project_id)));

-- level_definition_versions: written by trigger only.
create policy "members can view definition history" on public.level_definition_versions
  for select to authenticated using ((select public.is_project_member(project_id)));

-- assessments: created/locked through RPCs only.
create policy "members can view assessments" on public.assessments
  for select to authenticated using ((select public.is_project_member(project_id)));

-- assessment_entries: created with the assessment; members edit while the assessment is a draft.
create policy "members can view assessment entries" on public.assessment_entries
  for select to authenticated using ((select public.is_project_member(project_id)));
create policy "members can edit draft assessment entries" on public.assessment_entries
  for update to authenticated
  using ((select public.is_project_member(project_id)))
  with check ((select public.is_project_member(project_id)));

-- goals
create policy "members can view goals" on public.goals
  for select to authenticated using ((select public.is_project_member(project_id)));
create policy "members can create goals" on public.goals
  for insert to authenticated with check ((select public.is_project_member(project_id)));
create policy "members can edit goals" on public.goals
  for update to authenticated
  using ((select public.is_project_member(project_id)))
  with check ((select public.is_project_member(project_id)));
create policy "manager can delete goals" on public.goals
  for delete to authenticated using ((select public.is_project_manager(project_id)));

-- goal_progress_updates: append-only.
create policy "members can view progress" on public.goal_progress_updates
  for select to authenticated using ((select public.is_project_member(project_id)));
create policy "members can add progress" on public.goal_progress_updates
  for insert to authenticated with check ((select public.is_project_member(project_id)));

-- goal_comments
create policy "members can view comments" on public.goal_comments
  for select to authenticated using ((select public.is_project_member(project_id)));
create policy "members can add comments" on public.goal_comments
  for insert to authenticated with check ((select public.is_project_member(project_id)));
create policy "authors and manager can delete comments" on public.goal_comments
  for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_project_manager(project_id)));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Creates the project, the manager membership, 30 default level definitions and a draft assessment.
create function public.create_project(p_name text, p_year integer, p_manager_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  pid uuid;
  aid uuid;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Only registered users can create projects' using errcode = '42501';
  end if;

  insert into public.projects (name, year, manager_id)
  values (p_name, p_year, uid)
  returning id into pid;

  insert into public.project_members (project_id, user_id, display_name, role)
  values (pid, uid, p_manager_name, 'manager');

  insert into public.level_definitions (project_id, category, level, body)
  select pid, c.category, l.level,
         replace(l.template, '{category}', initcap(c.category::text))
  from unnest(enum_range(null::public.category)) as c (category)
  cross join (values
    (1::smallint, 'Initial: no defined {category} practices; outcomes depend on individual effort.'),
    (2::smallint, 'Developing: some {category} practices exist but are informal and applied inconsistently.'),
    (3::smallint, 'Defined: {category} practices are documented and followed most of the time.'),
    (4::smallint, 'Managed: {category} practices are applied consistently and measured.'),
    (5::smallint, 'Optimizing: {category} practices are continuously improved based on data.')
  ) as l (level, template);

  insert into public.assessments (project_id) values (pid) returning id into aid;
  insert into public.assessment_entries (assessment_id, project_id, category)
  select aid, pid, c.category from unnest(enum_range(null::public.category)) as c (category);

  return pid;
end;
$$;

create function public.join_project(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  pid uuid;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  select p.id into pid from public.projects p where p.invite_code = p_code;
  if pid is null then
    raise exception 'Invalid invite code' using errcode = 'P0002';
  end if;
  insert into public.project_members (project_id, user_id, display_name, role)
  values (pid, uid, p_display_name, 'member')
  on conflict (project_id, user_id) do update set display_name = excluded.display_name;
  return pid;
end;
$$;

create function public.rotate_invite_code(p_project_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  code text;
begin
  if not public.is_project_manager(p_project_id) then
    raise exception 'Only the manager can rotate the invite code' using errcode = '42501';
  end if;
  update public.projects
  set invite_code = replace(gen_random_uuid()::text, '-', '')
  where id = p_project_id
  returning invite_code into code;
  return code;
end;
$$;

create function public.reorder_goals(p_project_id uuid, p_goal_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_project_manager(p_project_id) then
    raise exception 'Only the manager can re-rank goals' using errcode = '42501';
  end if;
  if (select count(distinct x) from unnest(p_goal_ids) as x) <> coalesce(array_length(p_goal_ids, 1), 0)
     or (select array_agg(x order by x) from unnest(p_goal_ids) as x)
        is distinct from (select array_agg(g.id order by g.id) from public.goals g where g.project_id = p_project_id) then
    raise exception 'Ranking must list every goal of the project exactly once' using errcode = '22023';
  end if;
  update public.goals g
  set rank = o.ord
  from unnest(p_goal_ids) with ordinality as o (id, ord)
  where g.id = o.id and g.project_id = p_project_id and g.rank <> o.ord;
end;
$$;

-- Freezes the draft assessment (with a copy of the definitions in force) and opens a fresh draft.
create function public.lock_assessment(p_assessment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
  new_aid uuid;
begin
  select a.project_id into pid from public.assessments a
  where a.id = p_assessment_id and a.status = 'draft'
  for update;
  if pid is null then
    raise exception 'Draft assessment not found' using errcode = 'P0002';
  end if;
  if not public.is_project_manager(pid) then
    raise exception 'Only the manager can lock an assessment' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.assessment_entries e
    where e.assessment_id = p_assessment_id and (e.current_level is null or e.target_level is null)
  ) then
    raise exception 'Every category needs a current and target level before locking' using errcode = '23514';
  end if;

  update public.assessments
  set status = 'locked',
      locked_at = now(),
      locked_by = auth.uid(),
      definitions_snapshot = (
        select jsonb_agg(jsonb_build_object('category', d.category, 'level', d.level, 'body', d.body)
                         order by d.category, d.level)
        from public.level_definitions d where d.project_id = pid
      )
  where id = p_assessment_id;

  -- The next planning session starts from the locked state.
  insert into public.assessments (project_id) values (pid) returning id into new_aid;
  insert into public.assessment_entries
    (assessment_id, project_id, category, current_level, current_explanation, target_level, target_description)
  select new_aid, pid, e.category, e.current_level, e.current_explanation, e.target_level, e.target_description
  from public.assessment_entries e where e.assessment_id = p_assessment_id;

  return new_aid;
end;
$$;

revoke execute on function public.create_project(text, integer, text) from public, anon;
revoke execute on function public.join_project(text, text) from public, anon;
revoke execute on function public.rotate_invite_code(uuid) from public, anon;
revoke execute on function public.reorder_goals(uuid, uuid[]) from public, anon;
revoke execute on function public.lock_assessment(uuid) from public, anon;
grant execute on function public.create_project(text, integer, text) to authenticated;
grant execute on function public.join_project(text, text) to authenticated;
grant execute on function public.rotate_invite_code(uuid) to authenticated;
grant execute on function public.reorder_goals(uuid, uuid[]) to authenticated;
grant execute on function public.lock_assessment(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.project_members,
  public.level_definitions,
  public.assessments,
  public.assessment_entries,
  public.goals,
  public.goal_progress_updates,
  public.goal_comments;
