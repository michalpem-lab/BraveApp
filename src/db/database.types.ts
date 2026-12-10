// Mirrors `npx supabase gen types typescript --local > src/db/database.types.ts`.
// Regenerate with that command once a local Supabase is running and keep the convenience aliases at the bottom.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      projects: {
        Row: {
          id: string;
          name: string;
          year: number;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          year: number;
          manager_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          year?: number;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      project_members: {
        Row: {
          id: string;
          project_id: string;
          user_id: string | null;
          display_name: string;
          role: Database["public"]["Enums"]["member_role"];
          joined_at: string;
          previous_user_ids: string[];
          removed_at: string | null;
        };
        Insert: {
          id?: string;
          project_id: string;
          user_id?: string | null;
          display_name: string;
          role?: Database["public"]["Enums"]["member_role"];
          joined_at?: string;
          previous_user_ids?: string[];
          removed_at?: string | null;
        };
        Update: {
          id?: string;
          project_id?: string;
          user_id?: string | null;
          display_name?: string;
          role?: Database["public"]["Enums"]["member_role"];
          joined_at?: string;
          previous_user_ids?: string[];
          removed_at?: string | null;
        };
        Relationships: [];
      };
      member_invites: {
        Row: {
          member_id: string;
          project_id: string;
          code: string;
        };
        Insert: {
          member_id: string;
          project_id: string;
          code?: string;
        };
        Update: {
          member_id?: string;
          project_id?: string;
          code?: string;
        };
        Relationships: [];
      };
      level_definitions: {
        Row: {
          id: string;
          project_id: string;
          category: Database["public"]["Enums"]["category"];
          level: number;
          body: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          category: Database["public"]["Enums"]["category"];
          level: number;
          body: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          category?: Database["public"]["Enums"]["category"];
          level?: number;
          body?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      level_definition_versions: {
        Row: {
          id: string;
          definition_id: string;
          project_id: string;
          body: string;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: {
          id?: string;
          definition_id: string;
          project_id: string;
          body: string;
          changed_by?: string | null;
          changed_at?: string;
        };
        Update: {
          id?: string;
          definition_id?: string;
          project_id?: string;
          body?: string;
          changed_by?: string | null;
          changed_at?: string;
        };
        Relationships: [];
      };
      assessments: {
        Row: {
          id: string;
          project_id: string;
          status: Database["public"]["Enums"]["assessment_status"];
          definitions_snapshot: Json | null;
          created_at: string;
          locked_at: string | null;
          locked_by: string | null;
        };
        Insert: {
          id?: string;
          project_id: string;
          status?: Database["public"]["Enums"]["assessment_status"];
          definitions_snapshot?: Json | null;
          created_at?: string;
          locked_at?: string | null;
          locked_by?: string | null;
        };
        Update: {
          id?: string;
          project_id?: string;
          status?: Database["public"]["Enums"]["assessment_status"];
          definitions_snapshot?: Json | null;
          created_at?: string;
          locked_at?: string | null;
          locked_by?: string | null;
        };
        Relationships: [];
      };
      assessment_entries: {
        Row: {
          id: string;
          assessment_id: string;
          project_id: string;
          category: Database["public"]["Enums"]["category"];
          current_level: number | null;
          current_explanation: string;
          target_level: number | null;
          target_description: string;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          assessment_id: string;
          project_id: string;
          category: Database["public"]["Enums"]["category"];
          current_level?: number | null;
          current_explanation?: string;
          target_level?: number | null;
          target_description?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          assessment_id?: string;
          project_id?: string;
          category?: Database["public"]["Enums"]["category"];
          current_level?: number | null;
          current_explanation?: string;
          target_level?: number | null;
          target_description?: string;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      goals: {
        Row: {
          id: string;
          project_id: string;
          category: Database["public"]["Enums"]["category"];
          title: string;
          description: string;
          success_metric: string;
          target_date: string | null;
          owner_member_id: string | null;
          rank: number;
          status: Database["public"]["Enums"]["goal_status"];
          status_changed_at: string | null;
          status_changed_by: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          category: Database["public"]["Enums"]["category"];
          title: string;
          description?: string;
          success_metric: string;
          target_date?: string | null;
          owner_member_id?: string | null;
          rank?: number;
          status?: Database["public"]["Enums"]["goal_status"];
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          category?: Database["public"]["Enums"]["category"];
          title?: string;
          description?: string;
          success_metric?: string;
          target_date?: string | null;
          owner_member_id?: string | null;
          rank?: number;
          status?: Database["public"]["Enums"]["goal_status"];
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      goal_progress_updates: {
        Row: {
          id: string;
          goal_id: string;
          project_id: string;
          percent_complete: number | null;
          metric_value: number | null;
          metric_target: number | null;
          metric_unit: string | null;
          note: string;
          author_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          goal_id: string;
          project_id?: string;
          percent_complete?: number | null;
          metric_value?: number | null;
          metric_target?: number | null;
          metric_unit?: string | null;
          note?: string;
          author_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          goal_id?: string;
          project_id?: string;
          percent_complete?: number | null;
          metric_value?: number | null;
          metric_target?: number | null;
          metric_unit?: string | null;
          note?: string;
          author_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      goal_comments: {
        Row: {
          id: string;
          goal_id: string;
          project_id: string;
          parent_id: string | null;
          body: string;
          author_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          goal_id: string;
          project_id?: string;
          parent_id?: string | null;
          body: string;
          author_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          goal_id?: string;
          project_id?: string;
          parent_id?: string | null;
          body?: string;
          author_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_project: {
        Args: { p_name: string; p_year: number; p_manager_name: string; p_member_names?: string[] };
        Returns: string;
      };
      add_members: {
        Args: { p_project_id: string; p_names: string[] };
        Returns: undefined;
      };
      rename_member: {
        Args: { p_member_id: string; p_display_name: string };
        Returns: undefined;
      };
      remove_member: {
        Args: { p_member_id: string };
        Returns: undefined;
      };
      reset_member_link: {
        Args: { p_member_id: string };
        Returns: string;
      };
      claim_member: {
        Args: { p_code: string };
        Returns: string;
      };
      reorder_goals: {
        Args: { p_project_id: string; p_goal_ids: string[] };
        Returns: undefined;
      };
      lock_assessment: {
        Args: { p_assessment_id: string };
        Returns: string;
      };
      is_project_member: {
        Args: { pid: string };
        Returns: boolean;
      };
      is_project_manager: {
        Args: { pid: string };
        Returns: boolean;
      };
    };
    Enums: {
      category: "quality" | "technology" | "efficiency" | "innovation" | "operation" | "people";
      member_role: "manager" | "member";
      assessment_status: "draft" | "locked";
      goal_status: "active" | "completed" | "postponed" | "not_applicable" | "stopped" | "not_completed";
    };
    CompositeTypes: Record<string, never>;
  };
}

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];
