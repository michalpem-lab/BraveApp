import { z } from "astro/zod";
import { CATEGORIES, GOAL_STATUSES } from "@/lib/domain";

const trimmed = (max: number) => z.string().trim().max(max);
const level = z.number().int().min(1).max(5);

const personName = trimmed(60).min(1, "Names cannot be empty");

export const createProjectSchema = z.object({
  name: trimmed(120).min(1, "Project name is required"),
  year: z.coerce.number().int().min(2000).max(2100),
  managerName: trimmed(60).min(1, "Your name is required"),
  members: z.array(personName).max(50, "Add at most 50 people").default([]),
});

export const joinProjectSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{32}$/, "Invalid personal link"),
});

export const addMembersSchema = z.object({
  names: z.array(personName).min(1, "Add at least one name").max(50, "Add at most 50 people"),
});

export const renameMemberSchema = z.object({
  displayName: personName,
});

export const updateDefinitionSchema = z.object({
  body: trimmed(2000).min(1, "Definition cannot be empty"),
  // Opaque version token: the updated_at string exactly as the API returned it (microsecond precision).
  expectedUpdatedAt: z.iso.datetime({ offset: true }),
});

export const updateAssessmentEntrySchema = z
  .object({
    currentLevel: level.nullable(),
    currentExplanation: trimmed(2000),
    targetLevel: level.nullable(),
    targetDescription: trimmed(2000),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const lockAssessmentSchema = z.object({
  assessmentId: z.uuid(),
});

const goalFields = {
  category: z.enum(CATEGORIES),
  title: trimmed(200).min(3, "Title must be at least 3 characters"),
  description: trimmed(4000),
  successMetric: trimmed(500).min(1, "Describe how success is measured"),
  targetDate: z.iso.date().nullable(),
  ownerId: z.uuid().nullable(),
};

export const createGoalSchema = z.object({
  ...goalFields,
  description: goalFields.description.default(""),
  targetDate: goalFields.targetDate.default(null),
  ownerId: goalFields.ownerId.default(null),
});

export const updateGoalSchema = z
  .object(goalFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const reorderGoalsSchema = z.object({
  goalIds: z.array(z.uuid()).max(500),
});

export const goalStatusSchema = z.object({
  status: z.enum(GOAL_STATUSES),
});

export const progressUpdateSchema = z
  .object({
    percentComplete: z.number().min(0).max(100).nullable().default(null),
    metricValue: z.number().nullable().default(null),
    metricTarget: z.number().nullable().default(null),
    metricUnit: trimmed(40).nullable().default(null),
    note: trimmed(2000).default(""),
  })
  .refine((v) => v.percentComplete !== null || v.metricValue !== null, {
    error: "Provide a percentage or a measured value",
    path: ["percentComplete"],
  });

export const commentSchema = z.object({
  body: trimmed(4000).min(1, "Comment cannot be empty"),
  parentId: z.uuid().nullable().default(null),
});

export const idParam = z.uuid();

export const clientErrorSchema = z.object({
  source: z.enum(["error", "unhandledrejection", "hydration"]),
  message: trimmed(500).min(1, "Message is required"),
  stack: trimmed(4000).optional(),
  path: trimmed(300),
  projectId: z.uuid().optional(),
});

export const credentialsSchema = z.object({
  email: z.email("Enter a valid email address").trim().max(254),
  password: z.string().min(6, "Password must be at least 6 characters").max(72),
});
