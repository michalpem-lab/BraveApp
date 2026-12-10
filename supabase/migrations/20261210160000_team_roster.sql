-- Team roster (S-03): the manager lists the team up front and each person joins through a personal link.
-- Roster entries get their own id, so people exist (and own goals) before they have a login.
-- user_id is null while someone has not joined, after their link is reset, and after removal.
-- previous_user_ids keeps earlier logins so history (comments, progress, edits) keeps their name.
-- Personal codes live in member_invites, readable only by the manager and not broadcast over Realtime.

-- ---------------------------------------------------------------------------
-- Goals stop pointing at logins (must go before the member key changes).
-- ---------------------------------------------------------------------------
alter table public.goals drop constraint goals_project_id_owner_id_fkey;

-- ---------------------------------------------------------------------------
-- Roster entries
-- ---------------------------------------------------------------------------
alter table public.project_members add column id uuid not null default gen_random_uuid();
alter table public.project_members drop constraint project_members_pkey;
alter table public.project_members add primary key (id);
alter table public.project_members alter column user_id drop not null;
alter table public.project_members add constraint project_members_project_user_key unique (project_id, user_id);
alter table public.project_members add constraint project_members_project_id_key unique (project_id, id);
alter table public.project_members add column previous_user_ids uuid[] not null default '{}';
alter table public.project_members add column removed_at timestamptz;

-- ---------------------------------------------------------------------------
-- Goal owners point at roster entries
-- ---------------------------------------------------------------------------
alter table public.goals add column owner_member_id uuid;

-- The update trigger would stamp updated_at on every goal; this is a data move, not an edit.
alter table public.goals disable trigger goals_before_update;
update public.goals g
set owner_member_id = m.id
from public.project_members m
where m.project_id = g.project_id and m.user_id = g.owner_id;
alter table public.goals enable trigger goals_before_update;

alter table public.goals drop column owner_id;
alter table public.goals
  add constraint goals_owner_member_fkey
  foreign key (project_id, owner_member_id) references public.project_members (project_id, id)
  on delete set null (owner_member_id);

create function public.goals_owner_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_member_id is not null and exists (
    select 1 from public.project_members m where m.id = new.owner_member_id and m.removed_at is not null
  ) then
    raise exception 'Owner is no longer on the team' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger goals_owner_active
before insert or update of owner_member_id on public.goals
for each row execute function public.goals_owner_active();

-- ---------------------------------------------------------------------------
-- Personal links
-- ---------------------------------------------------------------------------
create table public.member_invites (
  member_id uuid primary key references public.project_members (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  code text not null unique default replace(gen_random_uuid()::text, '-', '')
);
create index member_invites_project_idx on public.member_invites (project_id);

alter table public.member_invites enable row level security;
create policy "manager can view personal links" on public.member_invites
  for select to authenticated using ((select public.is_project_manager(project_id)));

grant select on public.member_invites to authenticated;
grant all on public.member_invites to service_role;

-- Every existing team member gets a personal link; the manager signs in with email instead.
insert into public.member_invites (member_id, project_id)
select m.id, m.project_id from public.project_members m where m.role = 'member';

-- ---------------------------------------------------------------------------
-- The shared team link goes away; roster writes go through the RPCs below.
-- ---------------------------------------------------------------------------
drop function public.join_project(text, text);
drop function public.rotate_invite_code(uuid);
drop function public.create_project(text, integer, text);
alter table public.projects drop column invite_code;

drop policy "manager can remove other members" on public.project_members;
revoke delete on public.project_members from authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Internal: adds not-yet-joined entries with personal links. Callers check permissions.
create function public.insert_roster_entries(pid uuid, names text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(array_length(names, 1), 0) > 50 then
    raise exception 'Add at most 50 people at a time' using errcode = '22023';
  end if;
  with added as (
    insert into public.project_members (project_id, display_name, role)
    select pid, btrim(n), 'member'
    from unnest(coalesce(names, '{}')) with ordinality as t (n, ord)
    where btrim(n) <> ''
    order by ord
    returning id, project_id
  )
  insert into public.member_invites (member_id, project_id)
  select added.id, added.project_id from added;
end;
$$;

-- Creates the project, the manager entry, the listed team, 30 default level definitions and a draft assessment.
create function public.create_project(p_name text, p_year integer, p_manager_name text, p_member_names text[] default '{}')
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

  perform public.insert_roster_entries(pid, p_member_names);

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

create function public.add_members(p_project_id uuid, p_names text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_project_manager(p_project_id) then
    raise exception 'Only the manager can add people' using errcode = '42501';
  end if;
  perform public.insert_roster_entries(p_project_id, p_names);
end;
$$;

create function public.rename_member(p_member_id uuid, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
begin
  select m.project_id into pid from public.project_members m where m.id = p_member_id and m.removed_at is null;
  if pid is null then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if not public.is_project_manager(pid) then
    raise exception 'Only the manager can rename people' using errcode = '42501';
  end if;
  update public.project_members set display_name = btrim(p_display_name) where id = p_member_id;
end;
$$;

-- Soft delete: the entry stays so history keeps the name; access, link and goal ownership go.
create function public.remove_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
begin
  select pm.project_id, pm.role into m
  from public.project_members pm where pm.id = p_member_id and pm.removed_at is null
  for update;
  if not found then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if not public.is_project_manager(m.project_id) then
    raise exception 'Only the manager can remove people' using errcode = '42501';
  end if;
  if m.role = 'manager' then
    raise exception 'The manager cannot be removed' using errcode = '42501';
  end if;

  update public.goals set owner_member_id = null where owner_member_id = p_member_id;
  update public.project_members
  set removed_at = now(),
      previous_user_ids = case when user_id is null then previous_user_ids else array_append(previous_user_ids, user_id) end,
      user_id = null
  where id = p_member_id;
  delete from public.member_invites where member_id = p_member_id;
end;
$$;

-- New code; whoever holds the entry is signed out of the project until the new link is opened.
create function public.reset_member_link(p_member_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  new_code text := replace(gen_random_uuid()::text, '-', '');
begin
  select pm.project_id, pm.role into m
  from public.project_members pm where pm.id = p_member_id and pm.removed_at is null
  for update;
  if not found then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if not public.is_project_manager(m.project_id) then
    raise exception 'Only the manager can reset links' using errcode = '42501';
  end if;
  if m.role = 'manager' then
    raise exception 'The manager signs in with email and has no personal link' using errcode = '42501';
  end if;

  insert into public.member_invites (member_id, project_id, code)
  values (p_member_id, m.project_id, new_code)
  on conflict (member_id) do update set code = excluded.code;

  update public.project_members
  set previous_user_ids = case when user_id is null then previous_user_ids else array_append(previous_user_ids, user_id) end,
      user_id = null
  where id = p_member_id;

  return new_code;
end;
$$;

-- Binds the caller's login to the entry behind a personal link (one device at a time).
create function public.claim_member(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  m record;
  other_name text;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  -- FOR UPDATE: two devices opening the same link at once cannot both bind.
  select pm.id, pm.project_id, pm.user_id into m
  from public.member_invites i
  join public.project_members pm on pm.id = i.member_id
  where i.code = p_code and pm.removed_at is null
  for update of pm;
  if not found then
    raise exception 'Invalid personal link' using errcode = 'P0002';
  end if;
  if m.user_id = uid then
    return m.project_id;
  end if;

  select pm.display_name into other_name
  from public.project_members pm where pm.project_id = m.project_id and pm.user_id = uid;
  if other_name is not null then
    raise exception 'This browser is already signed in as % in this project', other_name using errcode = '23505';
  end if;

  update public.project_members
  set previous_user_ids = array_remove(
        case when user_id is null then previous_user_ids else array_append(previous_user_ids, user_id) end,
        uid),
      user_id = uid
  where id = m.id;

  return m.project_id;
end;
$$;

revoke execute on function public.insert_roster_entries(uuid, text[]) from public, anon, authenticated;
revoke execute on function public.goals_owner_active() from public, anon;
revoke execute on function public.create_project(text, integer, text, text[]) from public, anon;
revoke execute on function public.add_members(uuid, text[]) from public, anon;
revoke execute on function public.rename_member(uuid, text) from public, anon;
revoke execute on function public.remove_member(uuid) from public, anon;
revoke execute on function public.reset_member_link(uuid) from public, anon;
revoke execute on function public.claim_member(text) from public, anon;
grant execute on function public.create_project(text, integer, text, text[]) to authenticated;
grant execute on function public.add_members(uuid, text[]) to authenticated;
grant execute on function public.rename_member(uuid, text) to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;
grant execute on function public.reset_member_link(uuid) to authenticated;
grant execute on function public.claim_member(text) to authenticated;
