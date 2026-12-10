import type { Tables } from "@/db/database.types";

export type Project = Tables<"projects">;
export type Member = Pick<
  Tables<"project_members">,
  "id" | "user_id" | "display_name" | "role" | "previous_user_ids" | "removed_at"
>;
export type LevelDefinition = Tables<"level_definitions">;
export type LevelDefinitionVersion = Tables<"level_definition_versions">;
export type Assessment = Tables<"assessments">;
export type AssessmentEntry = Tables<"assessment_entries">;
export type Goal = Tables<"goals">;
export type ProgressUpdate = Tables<"goal_progress_updates">;
export type GoalComment = Tables<"goal_comments">;

export interface ProjectContext {
  project: Project;
  members: Member[];
  isManager: boolean;
  currentUserId: string;
}

export interface AssessmentWithEntries extends Assessment {
  entries: AssessmentEntry[];
}

export interface AssessmentState {
  draft: AssessmentWithEntries | null;
  locked: Assessment[];
}

export interface GoalWithProgress extends Goal {
  latest_progress: ProgressUpdate | null;
}

export interface GoalDetail {
  goal: Goal;
  progress: ProgressUpdate[];
  comments: GoalComment[];
}

export interface SnapshotDefinition {
  category: Tables<"level_definitions">["category"];
  level: number;
  body: string;
}

export interface CategoryTarget {
  current: number | null;
  target: number | null;
  description: string;
}
