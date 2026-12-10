import { fromPostgrest, HttpError } from "@/lib/api";
import type { TypedSupabaseClient } from "@/lib/supabase";
import type { TablesUpdate } from "@/db/database.types";
import type { Category, GoalStatus } from "@/lib/domain";
import type { Goal, GoalComment, GoalDetail, GoalWithProgress, ProgressUpdate } from "@/types";

export async function listGoals(supabase: TypedSupabaseClient, projectId: string): Promise<GoalWithProgress[]> {
  const [goalsResult, progressResult] = await Promise.all([
    supabase.from("goals").select("*").eq("project_id", projectId).order("rank").order("created_at"),
    supabase
      .from("goal_progress_updates")
      .select("*")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false }),
  ]);
  if (goalsResult.error) throw fromPostgrest(goalsResult.error);
  if (progressResult.error) throw fromPostgrest(progressResult.error);

  const latest = new Map<string, ProgressUpdate>();
  for (const update of progressResult.data) {
    if (!latest.has(update.goal_id)) latest.set(update.goal_id, update);
  }
  return goalsResult.data.map((goal) => ({ ...goal, latest_progress: latest.get(goal.id) ?? null }));
}

export async function getGoalDetail(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
): Promise<GoalDetail | null> {
  const [goalResult, progressResult, commentsResult] = await Promise.all([
    supabase.from("goals").select("*").eq("project_id", projectId).eq("id", goalId).maybeSingle(),
    supabase.from("goal_progress_updates").select("*").eq("goal_id", goalId).order("created_at", { ascending: false }),
    supabase.from("goal_comments").select("*").eq("goal_id", goalId).order("created_at"),
  ]);
  if (goalResult.error) throw fromPostgrest(goalResult.error);
  if (progressResult.error) throw fromPostgrest(progressResult.error);
  if (commentsResult.error) throw fromPostgrest(commentsResult.error);
  if (!goalResult.data) return null;
  return { goal: goalResult.data, progress: progressResult.data, comments: commentsResult.data };
}

export interface GoalInput {
  category: Category;
  title: string;
  description: string;
  successMetric: string;
  targetDate: string | null;
  ownerId: string | null;
}

export async function createGoal(supabase: TypedSupabaseClient, projectId: string, input: GoalInput): Promise<Goal> {
  const { data, error } = await supabase
    .from("goals")
    .insert({
      project_id: projectId,
      category: input.category,
      title: input.title,
      description: input.description,
      success_metric: input.successMetric,
      target_date: input.targetDate,
      owner_member_id: input.ownerId,
    })
    .select()
    .single();
  if (error) throw fromPostgrest(error);
  return data;
}

export async function updateGoal(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
  input: Partial<GoalInput>,
): Promise<Goal> {
  const update: TablesUpdate<"goals"> = {};
  if (input.category !== undefined) update.category = input.category;
  if (input.title !== undefined) update.title = input.title;
  if (input.description !== undefined) update.description = input.description;
  if (input.successMetric !== undefined) update.success_metric = input.successMetric;
  if (input.targetDate !== undefined) update.target_date = input.targetDate;
  if (input.ownerId !== undefined) update.owner_member_id = input.ownerId;
  return patchGoal(supabase, projectId, goalId, update);
}

export async function setGoalStatus(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
  status: GoalStatus,
): Promise<Goal> {
  return patchGoal(supabase, projectId, goalId, { status });
}

async function patchGoal(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
  update: TablesUpdate<"goals">,
): Promise<Goal> {
  const { data, error } = await supabase
    .from("goals")
    .update(update)
    .eq("id", goalId)
    .eq("project_id", projectId)
    .select()
    .maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new HttpError(404, "Goal not found");
  return data;
}

export async function reorderGoals(supabase: TypedSupabaseClient, projectId: string, goalIds: string[]): Promise<void> {
  const { error } = await supabase.rpc("reorder_goals", { p_project_id: projectId, p_goal_ids: goalIds });
  if (error) throw fromPostgrest(error);
}

export async function deleteGoal(supabase: TypedSupabaseClient, projectId: string, goalId: string): Promise<void> {
  const { data, error } = await supabase
    .from("goals")
    .delete()
    .eq("id", goalId)
    .eq("project_id", projectId)
    .select("id");
  if (error) throw fromPostgrest(error);
  if (data.length === 0) throw new HttpError(404, "Goal not found");
}

export interface ProgressInput {
  percentComplete: number | null;
  metricValue: number | null;
  metricTarget: number | null;
  metricUnit: string | null;
  note: string;
}

export async function addProgress(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
  input: ProgressInput,
): Promise<ProgressUpdate> {
  await assertGoalInProject(supabase, projectId, goalId);
  const { data, error } = await supabase
    .from("goal_progress_updates")
    .insert({
      goal_id: goalId,
      percent_complete: input.percentComplete,
      metric_value: input.metricValue,
      metric_target: input.metricTarget,
      metric_unit: input.metricUnit?.length ? input.metricUnit : null,
      note: input.note,
    })
    .select()
    .single();
  if (error) throw fromPostgrest(error);
  return data;
}

export async function addComment(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
  input: { body: string; parentId: string | null },
): Promise<GoalComment> {
  await assertGoalInProject(supabase, projectId, goalId);
  const { data, error } = await supabase
    .from("goal_comments")
    .insert({ goal_id: goalId, body: input.body, parent_id: input.parentId })
    .select()
    .single();
  if (error) throw fromPostgrest(error);
  return data;
}

export async function deleteComment(
  supabase: TypedSupabaseClient,
  projectId: string,
  goalId: string,
  commentId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("goal_comments")
    .delete()
    .eq("id", commentId)
    .eq("goal_id", goalId)
    .eq("project_id", projectId)
    .select("id");
  if (error) throw fromPostgrest(error);
  if (data.length === 0) throw new HttpError(403, "You can only delete your own comments");
}

async function assertGoalInProject(supabase: TypedSupabaseClient, projectId: string, goalId: string): Promise<void> {
  const { data, error } = await supabase
    .from("goals")
    .select("id")
    .eq("id", goalId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new HttpError(404, "Goal not found");
}
