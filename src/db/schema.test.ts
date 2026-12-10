import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs the real Supabase migrations in an in-process Postgres with a minimal stub of Supabase's
// auth schema and roles, so RLS policies and manager-only triggers are tested without Docker.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create publication supabase_realtime;
`;

const MANAGER = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000002";
const OUTSIDER = "00000000-0000-4000-8000-000000000003";
// The same team member signing in again from another device (a new anonymous login).
const MEMBER_DEVICE2 = "00000000-0000-4000-8000-000000000004";

let db: PGlite;

async function as<T>(userId: string, fn: () => Promise<T>, isAnonymous = false): Promise<T> {
  const claims = JSON.stringify({ sub: userId, role: "authenticated", is_anonymous: isAnonymous });
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
  await db.exec("set role authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', '', false)");
  }
}

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await db.query<T>(sql, params);
  const row = result.rows[0];
  if (row === undefined) throw new Error(`No rows for: ${sql}`);
  return row;
}

async function createProject(): Promise<string> {
  const row = await as(MANAGER, () =>
    one<{ id: string }>("select public.create_project('Team 2027', 2027, 'Mia Manager', array['Tom Team']) as id"),
  );
  const code = await personalCode(row.id, "Tom Team");
  await as(MEMBER, () => db.query("select public.claim_member($1)", [code]), true);
  return row.id;
}

// Personal codes are read as the database owner: members cannot see them (covered below).
async function personalCode(projectId: string, name: string): Promise<string> {
  const { code } = await one<{ code: string }>(
    `select i.code from public.member_invites i join public.project_members m on m.id = i.member_id
     where m.project_id = $1 and m.display_name = $2`,
    [projectId, name],
  );
  return code;
}

async function memberId(projectId: string, name: string): Promise<string> {
  const { id } = await one<{ id: string }>(
    "select id from public.project_members where project_id = $1 and display_name = $2",
    [projectId, name],
  );
  return id;
}

async function createGoal(projectId: string, title: string): Promise<string> {
  const owner = await memberId(projectId, "Tom Team");
  const row = await as(MEMBER, () =>
    one<{ id: string }>(
      `insert into public.goals (project_id, category, title, success_metric, owner_member_id, status, rank)
       values ($1, 'quality', $2, '100% of PRs checked', $3, 'completed', 99) returning id`,
      [projectId, title, owner],
    ),
  );
  return row.id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
  for (const file of readdirSync(dir).sort()) {
    await db.exec(readFileSync(path.join(dir, file), "utf8"));
  }
  await db.query("insert into auth.users (id) values ($1), ($2), ($3), ($4)", [
    MANAGER,
    MEMBER,
    OUTSIDER,
    MEMBER_DEVICE2,
  ]);
});

afterAll(async () => {
  await db.close();
});

describe("project setup and access", () => {
  it("seeds 30 level definitions and a draft assessment with 6 entries", async () => {
    const projectId = await createProject();
    const counts = await as(MEMBER, () =>
      one<{ defs: number; versions: number; entries: number }>(
        `select
           (select count(*)::int from public.level_definitions where project_id = $1) as defs,
           (select count(*)::int from public.level_definition_versions where project_id = $1) as versions,
           (select count(*)::int from public.assessment_entries where project_id = $1) as entries`,
        [projectId],
      ),
    );
    expect(counts).toEqual({ defs: 30, versions: 30, entries: 6 });
  });

  it("hides project data from non-members", async () => {
    const projectId = await createProject();
    const rows = await as(OUTSIDER, () => db.query("select id from public.goals where project_id = $1", [projectId]));
    const defs = await as(OUTSIDER, () =>
      db.query("select id from public.level_definitions where project_id = $1", [projectId]),
    );
    expect(rows.rows).toHaveLength(0);
    expect(defs.rows).toHaveLength(0);
  });

  it("refuses project creation for anonymous users", async () => {
    await expect(as(MEMBER, () => db.query("select public.create_project('X', 2027, 'Anon')"), true)).rejects.toThrow(
      /registered users/,
    );
  });

  it("rejects an unknown personal link", async () => {
    await expect(as(OUTSIDER, () => db.query("select public.claim_member('nope')"), true)).rejects.toThrow(
      /Invalid personal link/,
    );
  });

  // Table privileges are granted explicitly (the hosted project has no default grants), so signed-out requests fail.
  it("gives the anon role no table access", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select id from public.projects")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("level definitions", () => {
  it("lets members edit and keeps every version", async () => {
    const projectId = await createProject();
    await as(MEMBER, () =>
      db.query(
        "update public.level_definitions set body = 'Light, not written process' where project_id = $1 and category = 'quality' and level = 1",
        [projectId],
      ),
    );
    const history = await as(MANAGER, () =>
      db.query<{ body: string; changed_by: string | null }>(
        `select v.body, v.changed_by from public.level_definition_versions v
         join public.level_definitions d on d.id = v.definition_id
         where d.project_id = $1 and d.category = 'quality' and d.level = 1 order by v.changed_at, v.body`,
        [projectId],
      ),
    );
    expect(history.rows.map((r) => r.body)).toContain("Light, not written process");
    expect(history.rows).toHaveLength(2);
  });
});

describe("assessment lock", () => {
  it("is manager-only, requires all levels, and makes the snapshot immutable", async () => {
    const projectId = await createProject();
    const { id: assessmentId } = await one<{ id: string }>(
      "select id from public.assessments where project_id = $1 and status = 'draft'",
      [projectId],
    );

    await expect(as(MANAGER, () => db.query("select public.lock_assessment($1)", [assessmentId]))).rejects.toThrow(
      /current and target level/,
    );

    await as(MEMBER, () =>
      db.query("update public.assessment_entries set current_level = 3, target_level = 4 where assessment_id = $1", [
        assessmentId,
      ]),
    );

    await expect(as(MEMBER, () => db.query("select public.lock_assessment($1)", [assessmentId]))).rejects.toThrow(
      /Only the manager/,
    );

    await as(MANAGER, () => db.query("select public.lock_assessment($1)", [assessmentId]));

    await expect(
      as(MANAGER, () =>
        db.query("update public.assessment_entries set current_level = 5 where assessment_id = $1", [assessmentId]),
      ),
    ).rejects.toThrow(/locked/);

    const next = await as(MEMBER, () =>
      one<{ drafts: number; carried: number }>(
        `select count(distinct a.id)::int as drafts, count(*) filter (where e.current_level = 3)::int as carried
         from public.assessments a join public.assessment_entries e on e.assessment_id = a.id
         where a.project_id = $1 and a.status = 'draft'`,
        [projectId],
      ),
    );
    expect(next).toEqual({ drafts: 1, carried: 6 });
  });
});

describe("goals", () => {
  it("ignores client-supplied status and rank on insert", async () => {
    const projectId = await createProject();
    const goalId = await createGoal(projectId, "Automate quality checks");
    const goal = await one<{ status: string; rank: number; created_by: string }>(
      "select status, rank, created_by from public.goals where id = $1",
      [goalId],
    );
    expect(goal).toEqual({ status: "active", rank: 1, created_by: MEMBER });
  });

  it("allows only the manager to change status", async () => {
    const projectId = await createProject();
    const goalId = await createGoal(projectId, "Automate quality checks");

    await expect(
      as(MEMBER, () => db.query("update public.goals set status = 'completed' where id = $1", [goalId])),
    ).rejects.toThrow(/Only the manager/);

    await as(MEMBER, () => db.query("update public.goals set title = 'Automate all checks' where id = $1", [goalId]));
    await as(MANAGER, () => db.query("update public.goals set status = 'completed' where id = $1", [goalId]));

    const goal = await one<{ status: string; title: string; status_changed_by: string }>(
      "select status, title, status_changed_by from public.goals where id = $1",
      [goalId],
    );
    expect(goal).toEqual({ status: "completed", title: "Automate all checks", status_changed_by: MANAGER });
  });

  it("re-ranks only through the manager with a complete list", async () => {
    const projectId = await createProject();
    const a = await createGoal(projectId, "Goal A");
    const b = await createGoal(projectId, "Goal B");

    await expect(
      as(MEMBER, () => db.query("select public.reorder_goals($1, $2)", [projectId, [b, a]])),
    ).rejects.toThrow(/Only the manager/);
    await expect(as(MANAGER, () => db.query("select public.reorder_goals($1, $2)", [projectId, [b]]))).rejects.toThrow(
      /exactly once/,
    );

    await as(MANAGER, () => db.query("select public.reorder_goals($1, $2)", [projectId, [b, a]]));
    const order = await db.query<{ id: string }>("select id from public.goals where project_id = $1 order by rank", [
      projectId,
    ]);
    expect(order.rows.map((r) => r.id)).toEqual([b, a]);
  });

  it("rejects an owner from another project", async () => {
    const projectId = await createProject();
    const otherProject = await createProject();
    const foreignOwner = await memberId(otherProject, "Tom Team");
    await expect(
      as(MEMBER, () =>
        db.query(
          "insert into public.goals (project_id, category, title, success_metric, owner_member_id) values ($1, 'people', 'Hire', '1 hire', $2)",
          [projectId, foreignOwner],
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("keeps outsiders from creating goals", async () => {
    const projectId = await createProject();
    await expect(
      as(OUTSIDER, () =>
        db.query(
          "insert into public.goals (project_id, category, title, success_metric) values ($1, 'people', 'Hire', '1 hire')",
          [projectId],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("progress and comments", () => {
  it("requires an objective metric on progress updates", async () => {
    const projectId = await createProject();
    const goalId = await createGoal(projectId, "Automate quality checks");
    await expect(
      as(MEMBER, () =>
        db.query("insert into public.goal_progress_updates (goal_id, note) values ($1, 'going well')", [goalId]),
      ),
    ).rejects.toThrow(/check constraint/);

    const row = await as(MEMBER, () =>
      one<{ project_id: string; author_id: string }>(
        "insert into public.goal_progress_updates (goal_id, percent_complete, note) values ($1, 60, '3 of 5') returning project_id, author_id",
        [goalId],
      ),
    );
    expect(row).toEqual({ project_id: projectId, author_id: MEMBER });
  });

  it("allows one level of replies only", async () => {
    const projectId = await createProject();
    const goalId = await createGoal(projectId, "Automate quality checks");
    const root = await as(MEMBER, () =>
      one<{ id: string }>("insert into public.goal_comments (goal_id, body) values ($1, 'blocked') returning id", [
        goalId,
      ]),
    );
    const reply = await as(MANAGER, () =>
      one<{ id: string }>(
        "insert into public.goal_comments (goal_id, parent_id, body) values ($1, $2, 'on it') returning id",
        [goalId, root.id],
      ),
    );
    await expect(
      as(MEMBER, () =>
        db.query("insert into public.goal_comments (goal_id, parent_id, body) values ($1, $2, 'deeper')", [
          goalId,
          reply.id,
        ]),
      ),
    ).rejects.toThrow(/one level deep/);
  });
});

describe("team roster", () => {
  it("lets a goal be assigned to someone who has not joined yet", async () => {
    const projectId = await createProject();
    await as(MANAGER, () => db.query("select public.add_members($1, array['Ana New'])", [projectId]));
    const ana = await memberId(projectId, "Ana New");
    const row = await as(MEMBER, () =>
      one<{ owner_member_id: string }>(
        "insert into public.goals (project_id, category, title, success_metric, owner_member_id) values ($1, 'people', 'Mentor', '2 mentees', $2) returning owner_member_id",
        [projectId, ana],
      ),
    );
    expect(row.owner_member_id).toBe(ana);
  });

  it("shows personal links to the manager only", async () => {
    const projectId = await createProject();
    const forMember = await as(MEMBER, () =>
      db.query("select code from public.member_invites where project_id = $1", [projectId]),
    );
    const forManager = await as(MANAGER, () =>
      db.query("select code from public.member_invites where project_id = $1", [projectId]),
    );
    expect(forMember.rows).toHaveLength(0);
    expect(forManager.rows).toHaveLength(1);
  });

  it("moves the entry to a new device and keeps the old login for history", async () => {
    const projectId = await createProject();
    const code = await personalCode(projectId, "Tom Team");
    await as(MEMBER_DEVICE2, () => db.query("select public.claim_member($1)", [code]), true);

    const oldDevice = await as(MEMBER, () =>
      db.query("select id from public.goals where project_id = $1", [projectId]),
    );
    const goalId = await as(MEMBER_DEVICE2, () =>
      one<{ id: string }>(
        "insert into public.goals (project_id, category, title, success_metric) values ($1, 'people', 'Hire', '1 hire') returning id",
        [projectId],
      ),
    );
    const entry = await one<{ user_id: string; previous_user_ids: string[] }>(
      "select user_id, previous_user_ids from public.project_members where project_id = $1 and display_name = 'Tom Team'",
      [projectId],
    );
    expect(goalId.id).toBeTruthy();
    expect(oldDevice.rows).toHaveLength(0);
    await expect(
      as(MEMBER, () =>
        db.query(
          "insert into public.goals (project_id, category, title, success_metric) values ($1, 'people', 'Hire', '1 hire')",
          [projectId],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    expect(entry).toEqual({ user_id: MEMBER_DEVICE2, previous_user_ids: [MEMBER] });
  });

  it("refuses a link for someone else when already in the project", async () => {
    const projectId = await createProject();
    await as(MANAGER, () => db.query("select public.add_members($1, array['Ana New'])", [projectId]));
    const anaCode = await personalCode(projectId, "Ana New");
    await expect(as(MEMBER, () => db.query("select public.claim_member($1)", [anaCode]), true)).rejects.toThrow(
      /already signed in as Tom Team/,
    );
  });

  it("resets a link: the old code stops working and the device is signed out", async () => {
    const projectId = await createProject();
    const tom = await memberId(projectId, "Tom Team");
    const oldCode = await personalCode(projectId, "Tom Team");
    const { code } = await as(MANAGER, () =>
      one<{ code: string }>("select public.reset_member_link($1) as code", [tom]),
    );
    expect(code).not.toBe(oldCode);
    await expect(as(MEMBER, () => db.query("select public.claim_member($1)", [oldCode]), true)).rejects.toThrow(
      /Invalid personal link/,
    );
    const goals = await as(MEMBER, () => db.query("select id from public.goals where project_id = $1", [projectId]));
    expect(goals.rows).toHaveLength(0);
    await as(MEMBER, () => db.query("select public.claim_member($1)", [code]), true);
  });

  it("removes a member softly: goals unassigned, name kept, access gone", async () => {
    const projectId = await createProject();
    const tom = await memberId(projectId, "Tom Team");
    const goalId = await createGoal(projectId, "Automate quality checks");
    await as(MANAGER, () => db.query("select public.remove_member($1)", [tom]));

    const goal = await one<{ owner_member_id: string | null }>(
      "select owner_member_id from public.goals where id = $1",
      [goalId],
    );
    const entry = await one<{ display_name: string; user_id: string | null; removed: boolean }>(
      "select display_name, user_id, removed_at is not null as removed from public.project_members where id = $1",
      [tom],
    );
    const visible = await as(MEMBER, () => db.query("select id from public.goals where project_id = $1", [projectId]));
    expect(goal.owner_member_id).toBeNull();
    expect(entry).toEqual({ display_name: "Tom Team", user_id: null, removed: true });
    expect(visible.rows).toHaveLength(0);
    await expect(
      as(MANAGER, () => db.query("update public.goals set owner_member_id = $1 where id = $2", [tom, goalId])),
    ).rejects.toThrow(/no longer on the team/);
  });

  it("refuses to remove the manager", async () => {
    const projectId = await createProject();
    const mia = await memberId(projectId, "Mia Manager");
    await expect(as(MANAGER, () => db.query("select public.remove_member($1)", [mia]))).rejects.toThrow(
      /manager cannot be removed/,
    );
  });

  it("keeps roster changes manager-only", async () => {
    const projectId = await createProject();
    const tom = await memberId(projectId, "Tom Team");
    for (const sql of [
      ["select public.add_members($1, array['Eve'])", projectId],
      ["select public.rename_member($1, 'Tommy')", tom],
      ["select public.remove_member($1)", tom],
      ["select public.reset_member_link($1)", tom],
    ] as const) {
      await expect(as(MEMBER, () => db.query(sql[0], [sql[1]]), true)).rejects.toThrow(/Only the manager/);
    }
    await as(MANAGER, () => db.query("select public.rename_member($1, 'Tommy')", [tom]));
    const { display_name } = await one<{ display_name: string }>(
      "select display_name from public.project_members where id = $1",
      [tom],
    );
    expect(display_name).toBe("Tommy");
  });

  it("gives members no direct writes to the roster", async () => {
    const projectId = await createProject();
    await expect(
      as(MANAGER, () => db.query("delete from public.project_members where project_id = $1", [projectId])),
    ).rejects.toThrow(/permission denied/);
  });
});
