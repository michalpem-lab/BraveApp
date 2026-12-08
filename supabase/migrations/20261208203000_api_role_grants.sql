-- Explicit table privileges for the Data API roles. This project does not grant them by default,
-- so without these every request fails with "permission denied" before RLS is even evaluated.
-- Grants mirror the RLS policies in the core schema; RLS still decides which rows each user can touch.
-- anon gets nothing: every app user, including invited team members, has an authenticated (possibly anonymous) session.

grant select on
  public.projects,
  public.project_members,
  public.level_definitions,
  public.level_definition_versions,
  public.assessments,
  public.assessment_entries,
  public.goals,
  public.goal_progress_updates,
  public.goal_comments
to authenticated;

grant update on public.level_definitions, public.assessment_entries, public.goals to authenticated;
grant insert on public.goals, public.goal_progress_updates, public.goal_comments to authenticated;
grant delete on public.project_members, public.goals, public.goal_comments to authenticated;

grant all on
  public.projects,
  public.project_members,
  public.level_definitions,
  public.level_definition_versions,
  public.assessments,
  public.assessment_entries,
  public.goals,
  public.goal_progress_updates,
  public.goal_comments
to service_role;
