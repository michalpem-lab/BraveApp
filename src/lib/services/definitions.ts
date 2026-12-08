import { fromPostgrest } from "@/lib/api";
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
): Promise<LevelDefinition> {
  const { data, error } = await supabase
    .from("level_definitions")
    .update({ body })
    .eq("id", definitionId)
    .eq("project_id", projectId)
    .select()
    .single();
  if (error) throw fromPostgrest(error);
  return data;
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
