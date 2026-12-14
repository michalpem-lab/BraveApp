import type { Enums } from "@/db/database.types";

export type Category = Enums<"category">;
export type GoalStatus = Enums<"goal_status">;

export const CATEGORIES = [
  "quality",
  "technology",
  "efficiency",
  "innovation",
  "operation",
  "people",
] as const satisfies readonly Category[];

export const CATEGORY_LABELS: Record<Category, string> = {
  quality: "Quality",
  technology: "Technology",
  efficiency: "Efficiency",
  innovation: "Innovation",
  operation: "Operation",
  people: "People",
};

// Column order of the report's goals-by-dimension board (follows the design mockup, not CATEGORIES).
export const BOARD_ORDER = [
  "technology",
  "efficiency",
  "quality",
  "innovation",
  "operation",
  "people",
] as const satisfies readonly Category[];

export const LEVELS = [1, 2, 3, 4, 5] as const;

export const GOAL_STATUSES = [
  "active",
  "completed",
  "postponed",
  "not_applicable",
  "stopped",
  "not_completed",
] as const satisfies readonly GoalStatus[];

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "Active",
  completed: "Completed",
  postponed: "Postponed",
  not_applicable: "Not applicable",
  stopped: "Stopped",
  not_completed: "Not completed",
};

export const GOAL_STATUS_STYLES: Record<GoalStatus, string> = {
  active: "bg-blue-100 text-blue-800",
  completed: "bg-green-100 text-green-800",
  postponed: "bg-amber-100 text-amber-800",
  not_applicable: "bg-gray-100 text-gray-700",
  stopped: "bg-red-100 text-red-800",
  not_completed: "bg-rose-100 text-rose-800",
};
