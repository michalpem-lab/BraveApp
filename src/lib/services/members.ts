import { fromPostgrest } from "@/lib/api";
import type { TypedSupabaseClient } from "@/lib/supabase";

export interface RosterEntry {
  id: string;
  displayName: string;
  role: "manager" | "member";
  joined: boolean;
  // Personal link code; null for the manager (signs in with email). Visible to the manager only (RLS).
  code: string | null;
}

export async function listRoster(supabase: TypedSupabaseClient, projectId: string): Promise<RosterEntry[]> {
  const [membersResult, invitesResult] = await Promise.all([
    supabase
      .from("project_members")
      .select("id, display_name, role, user_id")
      .eq("project_id", projectId)
      .is("removed_at", null)
      .order("joined_at"),
    supabase.from("member_invites").select("member_id, code").eq("project_id", projectId),
  ]);
  if (membersResult.error) throw fromPostgrest(membersResult.error);
  if (invitesResult.error) throw fromPostgrest(invitesResult.error);
  const codes = new Map(invitesResult.data.map((i) => [i.member_id, i.code]));
  return membersResult.data.map((m) => ({
    id: m.id,
    displayName: m.display_name,
    role: m.role,
    joined: m.user_id !== null,
    code: codes.get(m.id) ?? null,
  }));
}

export async function addMembers(supabase: TypedSupabaseClient, projectId: string, names: string[]): Promise<void> {
  const { error } = await supabase.rpc("add_members", { p_project_id: projectId, p_names: names });
  if (error) throw fromPostgrest(error);
}

export async function renameMember(
  supabase: TypedSupabaseClient,
  memberId: string,
  displayName: string,
): Promise<void> {
  const { error } = await supabase.rpc("rename_member", { p_member_id: memberId, p_display_name: displayName });
  if (error) throw fromPostgrest(error);
}

export async function removeMember(supabase: TypedSupabaseClient, memberId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_member", { p_member_id: memberId });
  if (error) throw fromPostgrest(error);
}

export async function resetMemberLink(supabase: TypedSupabaseClient, memberId: string): Promise<string> {
  const { data, error } = await supabase.rpc("reset_member_link", { p_member_id: memberId });
  if (error) throw fromPostgrest(error);
  return data;
}

// Roster RPCs take only the member id; this keeps a member of one project from being changed via another's URL.
export async function assertMemberInProject(
  supabase: TypedSupabaseClient,
  projectId: string,
  memberId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("project_members")
    .select("id")
    .eq("id", memberId)
    .eq("project_id", projectId)
    .is("removed_at", null)
    .maybeSingle();
  if (error) throw fromPostgrest(error);
  if (!data) throw fromPostgrest({ code: "P0002", message: "Member not found" });
}
