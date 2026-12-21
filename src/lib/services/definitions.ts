import { fromPostgrest, HttpError } from "@/lib/api";
import type { TypedSupabaseClient } from "@/lib/supabase";
import type { LevelDefinition, LevelDefinitionVersion } from "@/types";

export async function listDefinitions(supabase: TypedSupabaseClient, projectId: string): Promise<LevelDefinition[]> {
  const { data, error } = await supabase
    .from("level_definitions")
    .select("*")
    .eq("project_id", projectId)
    .order("category")
    .order("level");
  if (error) throw fromPostgrest(error);
  return data;
}

export async function updateDefinition(
  supabase: TypedSupabaseClient,
  projectId: string,
  definitionId: string,
  body: string,
  expectedUpdatedAt: string,
): Promise<LevelDefinition> {
  const { data, error } = await supabase
    .from("level_definitions")
    .update({ body })
    .eq("id", definitionId)
    .eq("project_id", projectId)
    .eq("updated_at", expectedUpdatedAt)
    .select()
    .maybeSingle();
  if (error) throw fromPostgrest(error);
  if (data) return data;

  const { data: current, error: readError } = await supabase
    .from("level_definitions")
    .select("*")
    .eq("id", definitionId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (readError) throw fromPostgrest(readError);
  if (!current) throw new HttpError(404, "Definition not found");
  throw new HttpError(409, "This definition was changed by someone else", current);
}

export async function listDefinitionVersions(
  supabase: TypedSupabaseClient,
  projectId: string,
  definitionId: string,
): Promise<LevelDefinitionVersion[]> {
  const { data, error } = await supabase
    .from("level_definition_versions")
    .select("*")
    .eq("project_id", projectId)
    .eq("definition_id", definitionId)
    .order("changed_at", { ascending: false });
  if (error) throw fromPostgrest(error);
  return data;
}
