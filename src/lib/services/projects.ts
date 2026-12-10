import { fromPostgrest, HttpError } from "@/lib/api";
import type { TypedSupabaseClient } from "@/lib/supabase";
import type { Project, ProjectContext } from "@/types";

export async function listProjects(supabase: TypedSupabaseClient): Promise<Project[]> {
  const { data, error } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
  if (error) throw fromPostgrest(error);
  return data;
}

// Returns null when the project does not exist or the user is not a member (RLS hides it).
export async function getProjectContext(
  supabase: TypedSupabaseClient,
  projectId: string,
  userId: string,
): Promise<ProjectContext | null> {
  const [projectResult, membersResult] = await Promise.all([
    supabase.from("projects").select("*").eq("id", projectId).maybeSingle(),
    supabase
      .from("project_members")
      .select("id, user_id, display_name, role, previous_user_ids, removed_at")
      .eq("project_id", projectId)
      .order("joined_at"),
  ]);
  if (projectResult.error) throw fromPostgrest(projectResult.error);
  if (membersResult.error) throw fromPostgrest(membersResult.error);
  const project = projectResult.data;
  if (!project) return null;
  return {
    project,
    members: membersResult.data,
    isManager: project.manager_id === userId,
    currentUserId: userId,
  };
}

// API-level guard for manager-only actions; the database enforces the same rule independently.
export async function assertManager(supabase: TypedSupabaseClient, projectId: string, userId: string): Promise<void> {
  const { data, error } = await supabase.from("projects").select("manager_id").eq("id", projectId).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new HttpError(404, "Project not found");
  if (data.manager_id !== userId) throw new HttpError(403, "Only the manager can do this");
}

export async function assertMember(supabase: TypedSupabaseClient, projectId: string): Promise<void> {
  const { data, error } = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw new HttpError(404, "Project not found");
}

export async function createProject(
  supabase: TypedSupabaseClient,
  input: { name: string; year: number; managerName: string; members?: string[] },
): Promise<string> {
  const { data, error } = await supabase.rpc("create_project", {
    p_name: input.name,
    p_year: input.year,
    p_manager_name: input.managerName,
    p_member_names: input.members ?? [],
  });
  if (error) throw fromPostgrest(error);
  return data;
}

// Binds the signed-in browser to the roster entry behind a personal link; returns the project id.
export async function claimMember(supabase: TypedSupabaseClient, code: string): Promise<string> {
  const { data, error } = await supabase.rpc("claim_member", { p_code: code });
  if (error) throw fromPostgrest(error);
  return data;
}
