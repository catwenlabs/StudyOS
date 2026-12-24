import { z } from "zod";
import { DampStageSchema, TeachingBlockSchema, TeachingStrategySchema } from "./teaching-block";

export const NodeStatusSchema = z.enum([
  "NOT_STARTED",
  "IN_PROGRESS",
  "NEEDS_REVIEW",
  "MASTERED",
  "SKIPPED",
]);
export type NodeStatus = z.infer<typeof NodeStatusSchema>;

export const EdgeTypeSchema = z.enum(["PREREQUISITE", "RELATED"]);
export type EdgeType = z.infer<typeof EdgeTypeSchema>;

export const GoalStatusSchema = z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const CreateGoalRequestSchema = z.object({
  title: z.string().min(1, "请输入你想学习的主题").max(80),
  objective: z.string().max(300).optional(),
  targetLevel: z.string().max(120).optional(),
  diagnosticContext: z.string().max(1000).optional(),
});
export type CreateGoalRequest = z.infer<typeof CreateGoalRequestSchema>;

export const RegenerateGoalRequestSchema = z.object({
  feedback: z.string().max(400).optional(),
});
export type RegenerateGoalRequest = z.infer<typeof RegenerateGoalRequestSchema>;

export const DiagnoseCourseTurnSchema = z.object({
  role: z.enum(["tutor", "learner"]),
  text: z.string().min(1).max(1000),
});

export const DiagnoseCourseRequestSchema = z.object({
  title: z.string().min(1, "请输入你想学习的主题").max(80),
  objective: z.string().max(300).optional(),
  history: z.array(DiagnoseCourseTurnSchema).max(8).default([]),
});
export type DiagnoseCourseRequest = z.infer<typeof DiagnoseCourseRequestSchema>;

export const DiagnoseCourseResponseSchema = z.object({
  readyToDesign: z.boolean(),
  tutorMessage: z.string(),
  quickChoices: z.array(z.string()).default([]),
  diagnosticContext: z.string().nullable().default(null),
  foundationSummary: z.string().nullable().default(null),
  profileUpdated: z
    .object({
      identity: z.string().nullable(),
      backgroundBio: z.string().nullable(),
    })
    .nullable()
    .optional(),
});
export type DiagnoseCourseResponse = z.infer<typeof DiagnoseCourseResponseSchema>;

export const LearningGoalSummaryDtoSchema = z.object({
  id: z.string(),
  profileId: z.string(),
  title: z.string(),
  objective: z.string(),
  targetLevel: z.string(),
  status: GoalStatusSchema,
  totalNodes: z.number(),
  masteredNodes: z.number(),
  inProgressNodes: z.number(),
  needsReviewNodes: z.number(),
  createdAt: z.string(),
  lastStudiedAt: z.string().nullable(),
});
export type LearningGoalSummaryDto = z.infer<typeof LearningGoalSummaryDtoSchema>;

export const FlashcardDtoSchema = z.object({
  id: z.string(),
  front: z.string(),
  back: z.string(),
  difficulty: z.enum(["hard", "medium", "easy"]).default("medium"),
  createdAt: z.string().optional(),
});
export type FlashcardDto = z.infer<typeof FlashcardDtoSchema>;

export const MistakeRecordDtoSchema = z.object({
  id: z.string(),
  question: z.string(),
  learnerAnswer: z.string(),
  misconceptionTag: z.string().nullable().default(null),
  correctionHint: z.string(),
  createdAt: z.string(),
});
export type MistakeRecordDto = z.infer<typeof MistakeRecordDtoSchema>;

export const KnowledgeNodeDtoSchema = z.object({
  id: z.string(),
  goalId: z.string(),
  parentNodeId: z.string().nullable(),
  title: z.string(),
  summary: z.string(),
  difficulty: z.number(),
  orderIndex: z.number(),
  status: NodeStatusSchema,
  masteryScore: z.number(),
  confidence: z.number(),
  reviewStage: z.number(),
  nextReviewAt: z.string().nullable(),
  lastStudiedAt: z.string().nullable(),
  flashcards: z.array(FlashcardDtoSchema).default([]),
  mistakes: z.array(MistakeRecordDtoSchema).default([]),
  feynmanExplanation: z.string().nullable().default(null),
  latestCompletedSessionId: z.string().nullable().optional(),
});
export type KnowledgeNodeDto = z.infer<typeof KnowledgeNodeDtoSchema>;

export const KnowledgeEdgeDtoSchema = z.object({
  id: z.string(),
  goalId: z.string(),
  sourceNodeId: z.string(),
  targetNodeId: z.string(),
  edgeType: EdgeTypeSchema,
  label: z.string().nullable(),
});
export type KnowledgeEdgeDto = z.infer<typeof KnowledgeEdgeDtoSchema>;

export const LearningGraphDtoSchema = z.object({
  goal: LearningGoalSummaryDtoSchema,
  nodes: z.array(KnowledgeNodeDtoSchema),
  edges: z.array(KnowledgeEdgeDtoSchema),
  priorMasteredHints: z.array(z.string()).default([]),
});
export type LearningGraphDto = z.infer<typeof LearningGraphDtoSchema>;

export const SessionModeSchema = z.enum(["LEARN", "QUICK_REVIEW"]);
export type SessionMode = z.infer<typeof SessionModeSchema>;

export const SessionStatusSchema = z.enum(["ACTIVE", "PAUSED", "COMPLETED"]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const CreateClassroomRequestSchema = z.object({
  nodeId: z.string().min(1),
  mode: SessionModeSchema.default("LEARN"),
  forceNew: z.boolean().default(false),
});
export type CreateClassroomRequest = z.infer<typeof CreateClassroomRequestSchema>;

export const RespondClassroomRequestSchema = z.object({
  message: z.string().min(1, "请输入回复内容").max(4000),
  questionId: z.string().optional(),
  selectedChoiceIds: z.array(z.string()).optional(),
  usedPeek: z.boolean().optional(),
});
export type RespondClassroomRequest = z.infer<typeof RespondClassroomRequestSchema>;

export const ClassroomTurnDtoSchema = z.object({
  id: z.string(),
  turnIndex: z.number(),
  role: z.enum(["TUTOR", "LEARNER", "SYSTEM"]),
  rawText: z.string().nullable(),
  blocks: z.array(TeachingBlockSchema),
  strategyUsed: z.string().nullable(),
  dampStage: DampStageSchema.nullable(),
  createdAt: z.string(),
});
export type ClassroomTurnDto = z.infer<typeof ClassroomTurnDtoSchema>;

export const DiscussionRoleSchema = z.enum(["USER", "ASSISTANT"]);
export type DiscussionRole = z.infer<typeof DiscussionRoleSchema>;

export const ClassroomDiscussionMessageDtoSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  role: DiscussionRoleSchema,
  contentMarkdown: z.string(),
  createdAt: z.string(),
});
export type ClassroomDiscussionMessageDto = z.infer<
  typeof ClassroomDiscussionMessageDtoSchema
>;

export const SendDiscussionMessageRequestSchema = z.object({
  message: z.string().min(1, "请输入你想讨论的问题").max(4000),
});
export type SendDiscussionMessageRequest = z.infer<
  typeof SendDiscussionMessageRequestSchema
>;

export const ClassroomSessionDtoSchema = z.object({
  id: z.string(),
  profileId: z.string(),
  goalId: z.string(),
  goalTitle: z.string(),
  nodeId: z.string(),
  nodeTitle: z.string(),
  nodeSummary: z.string(),
  nodeMasteryScore: z.number(),
  nodeConfidence: z.number(),
  nodeStatus: NodeStatusSchema,
  nodeFeynmanExplanation: z.string().nullable().default(null),
  mode: SessionModeSchema,
  dampStage: DampStageSchema,
  activeStrategy: TeachingStrategySchema,
  turnCount: z.number(),
  consecutiveErrors: z.number(),
  feynmanProbeCount: z.number().default(0),
  inBacktrack: z.boolean(),
  backtrackTopic: z.string().nullable(),
  summaryMarkdown: z.string().nullable(),
  flashcards: z.array(FlashcardDtoSchema).default([]),
  mistakes: z.array(MistakeRecordDtoSchema).default([]),
  status: SessionStatusSchema,
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  turns: z.array(ClassroomTurnDtoSchema),
  discussionMessages: z.array(ClassroomDiscussionMessageDtoSchema).default([]),
});
export type ClassroomSessionDto = z.infer<typeof ClassroomSessionDtoSchema>;

export const PacePreferenceSchema = z.enum(["CONCISE", "BALANCED", "DETAILED"]);
export type PacePreference = z.infer<typeof PacePreferenceSchema>;

export const FeedbackStyleSchema = z.enum(["ENCOURAGING", "DIRECT", "PLAYFUL"]);
export type FeedbackStyle = z.infer<typeof FeedbackStyleSchema>;

export const LearnerHabitProfileDtoSchema = z.object({
  id: z.string(),
  profileId: z.string(),
  preferredStrategies: z.array(z.string()),
  interestAnchors: z.array(z.string()),
  pacePreference: PacePreferenceSchema,
  feedbackStyle: FeedbackStyleSchema,
  commonPitfalls: z.array(z.string()),
  summaryForUser: z.string(),
  updatedAt: z.string(),
});
export type LearnerHabitProfileDto = z.infer<typeof LearnerHabitProfileDtoSchema>;

export const UpdateHabitProfileRequestSchema = z.object({
  preferredStrategies: z.array(TeachingStrategySchema).max(5).optional(),
  interestAnchors: z.array(z.string().min(1).max(24)).max(8).optional(),
  pacePreference: PacePreferenceSchema.optional(),
  feedbackStyle: FeedbackStyleSchema.optional(),
});
export type UpdateHabitProfileRequest = z.infer<typeof UpdateHabitProfileRequestSchema>;

export const TodayReviewNodeDtoSchema = z.object({
  nodeId: z.string(),
  goalId: z.string(),
  goalTitle: z.string(),
  nodeTitle: z.string(),
  masteryScore: z.number(),
  status: NodeStatusSchema,
  reviewStage: z.number(),
  nextReviewAt: z.string().nullable(),
});
export type TodayReviewNodeDto = z.infer<typeof TodayReviewNodeDtoSchema>;

export const ActiveSessionSummaryDtoSchema = z.object({
  id: z.string(),
  goalId: z.string(),
  goalTitle: z.string(),
  nodeId: z.string(),
  nodeTitle: z.string(),
  mode: SessionModeSchema,
  dampStage: DampStageSchema,
  turnCount: z.number(),
  updatedAt: z.string(),
});
export type ActiveSessionSummaryDto = z.infer<typeof ActiveSessionSummaryDtoSchema>;

export const TopicRecommendationDtoSchema = z.object({
  topic: z.string(),
  category: z.string().optional(),
  reason: z.string().optional(),
});
export type TopicRecommendationDto = z.infer<typeof TopicRecommendationDtoSchema>;

export const TopicRecommendationsResponseSchema = z.object({
  topics: z.array(TopicRecommendationDtoSchema),
  source: z.enum(["ai", "curated"]),
  generatedAt: z.string(),
});
export type TopicRecommendationsResponse = z.infer<
  typeof TopicRecommendationsResponseSchema
>;
