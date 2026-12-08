import { fromPostgrest, HttpError } from "@/lib/api";
import type { TypedSupabaseClient } from "@/lib/supabase";
import type { TablesUpdate } from "@/db/database.types";
import type { Assessment, AssessmentEntry, AssessmentState, AssessmentWithEntries } from "@/types";

export async function getAssessmentState(supabase: TypedSupabaseClient, projectId: string): Promise<AssessmentState> {
  const { data: assessments, error } = await supabase
    .from("assessments")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw fromPostgrest(error);

  const draft = assessments.find((a) => a.status === "draft") ?? null;
  const locked = assessments.filter((a) => a.status === "locked");
  return {
    draft: draft ? await withEntries(supabase, draft) : null,
    locked,
  };
}

export async function getAssessment(
  supabase: TypedSupabaseClient,
  projectId: string,
  assessmentId: string,
): Promise<AssessmentWithEntries | null> {
  const { data, error } = await supabase
    .from("assessments")
    .select("*")
    .eq("project_id", projectId)
    .eq("id", assessmentId)
    .maybeSingle();
  if (error) throw fromPostgrest(error);
  return data ? withEntries(supabase, data) : null;
}

async function withEntries(supabase: TypedSupabaseClient, assessment: Assessment): Promise<AssessmentWithEntries> {
  const { data, error } = await supabase
    .from("assessment_entries")
    .select("*")
    .eq("assessment_id", assessment.id)
    .order("category");
  if (error) throw fromPostgrest(error);
  return { ...assessment, entries: data };
}

export interface EntryPatch {
  currentLevel?: number | null;
  currentExplanation?: string;
  targetLevel?: number | null;
  targetDescription?: string;
}

export async function updateEntry(
  supabase: TypedSupabaseClient,
  projectId: string,
  entryId: string,
  patch: EntryPatch,
): Promise<AssessmentEntry> {
  const update: TablesUpdate<"assessment_entries"> = {};
  if (patch.currentLevel !== undefined) update.current_level = patch.currentLevel;
  if (patch.currentExplanation !== undefined) update.current_explanation = patch.currentExplanation;
  if (patch.targetLevel !== undefined) update.target_level = patch.targetLevel;
  if (patch.targetDescription !== undefined) update.target_description = patch.targetDescription;

  const { data, error } = await supabase
    .from("assessment_entries")
    .update(update)
    .eq("id", entryId)
    .eq("project_id", projectId)
    .select()
    .single();
  if (error) throw fromPostgrest(error);
  return data;
}

export async function lockAssessment(
  supabase: TypedSupabaseClient,
  projectId: string,
  assessmentId: string,
): Promise<string> {
  const assessment = await getAssessment(supabase, projectId, assessmentId);
  if (!assessment) throw new HttpError(404, "Assessment not found");
  const { data, error } = await supabase.rpc("lock_assessment", { p_assessment_id: assessmentId });
  if (error) throw fromPostgrest(error);
  return data;
}
