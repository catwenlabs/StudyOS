import { z } from "zod";

export const AgeBandSchema = z.enum([
  "EARLY_CHILDHOOD",
  "CHILD",
  "TEEN",
  "YOUNG_ADULT",
  "ADULT",
  "SENIOR",
]);
export type AgeBand = z.infer<typeof AgeBandSchema>;

export const UiThemeSchema = z.enum(["YOUTH", "CHILD"]);
export type UiTheme = z.infer<typeof UiThemeSchema>;

export const DampStageSchema = z.enum([
  "DIAGNOSE",
  "ANCHOR",
  "MASTER",
  "PROVE",
  "COMPLETED",
]);
export type DampStage = z.infer<typeof DampStageSchema>;

export const TeachingStrategySchema = z.enum([
  "direct_explain",
  "analogy_story",
  "socratic_probe",
  "feynman_teachback",
  "contrast_boundary",
  "counterexample_shock",
  "visual_chart",
  "prerequisite_backtrack",
]);
export type TeachingStrategy = z.infer<typeof TeachingStrategySchema>;

export const ExplanationBlockSchema = z.object({
  id: z.string(),
  type: z.literal("explanation"),
  title: z.string().optional(),
  markdown: z.string(),
  ttsText: z.string().optional(),
});

export const AnalogyBlockSchema = z.object({
  id: z.string(),
  type: z.literal("analogy"),
  title: z.string(),
  familiarDomain: z.string(),
  scenario: z.string(),
  mappings: z.array(
    z.object({
      familiar: z.string(),
      target: z.string(),
    })
  ),
});

export const FormulaBlockSchema = z.object({
  id: z.string(),
  type: z.literal("formula"),
  title: z.string().optional(),
  latex: z.string(),
  explanation: z.string(),
});

export const ChartBlockSchema = z.object({
  id: z.string(),
  type: z.literal("chart"),
  title: z.string(),
  chartType: z.enum(["line", "bar", "pie", "scatter"]),
  option: z.record(z.string(), z.unknown()),
  caption: z.string().optional(),
});

export const DiagramNodeKindSchema = z.enum([
  "default",
  "start",
  "end",
  "decision",
  "highlight",
]);
export type DiagramNodeKind = z.infer<typeof DiagramNodeKindSchema>;

export const DiagramNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  sublabel: z.string().optional(),
  kind: DiagramNodeKindSchema.optional(),
});
export type DiagramNode = z.infer<typeof DiagramNodeSchema>;

export const DiagramEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  style: z.enum(["solid", "dashed"]).optional(),
});
export type DiagramEdge = z.infer<typeof DiagramEdgeSchema>;

export const DiagramBlockSchema = z.object({
  id: z.string(),
  type: z.literal("diagram"),
  title: z.string(),
  direction: z.enum(["TB", "LR"]).optional(),
  nodes: z.array(DiagramNodeSchema).optional(),
  edges: z.array(DiagramEdgeSchema).optional(),
  mermaid: z.string().optional(),
  caption: z.string().optional(),
});

export const AnimationWeightItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  tag: z.string().optional(),
});
export type AnimationWeightItem = z.infer<typeof AnimationWeightItemSchema>;

export const AnimationWeightEntrySchema = z.object({
  targetId: z.string().min(1),
  weight: z.number().min(0),
  score: z.number().optional(),
});
export type AnimationWeightEntry = z.infer<typeof AnimationWeightEntrySchema>;

export const AnimationWeightScenarioSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  focusId: z.string().min(1),
  question: z.string().optional(),
  weights: z.array(AnimationWeightEntrySchema).min(1),
  summary: z.string().optional(),
});
export type AnimationWeightScenario = z.infer<
  typeof AnimationWeightScenarioSchema
>;

export const AnimationWeightPhaseSchema = z.enum([
  "query",
  "match",
  "normalize",
  "aggregate",
]);
export type AnimationWeightPhase = z.infer<typeof AnimationWeightPhaseSchema>;

export const AnimationWeightStepSchema = z.object({
  title: z.string().min(1),
  badge: z.string().optional(),
  description: z.string().min(1),
  phase: AnimationWeightPhaseSchema,
});
export type AnimationWeightStep = z.infer<typeof AnimationWeightStepSchema>;

export const AnimationFlowEdgeRefSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
});
export type AnimationFlowEdgeRef = z.infer<typeof AnimationFlowEdgeRefSchema>;

export const AnimationFlowStepSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  activeNodeIds: z.array(z.string().min(1)),
  activeEdges: z.array(AnimationFlowEdgeRefSchema).optional(),
  nodeBadges: z.record(z.string(), z.string()).optional(),
});
export type AnimationFlowStep = z.infer<typeof AnimationFlowStepSchema>;

export const AnimationBlockSchema = z.object({
  id: z.string(),
  type: z.literal("animation"),
  title: z.string(),
  mode: z.enum(["weight_arcs", "flow_steps"]),
  caption: z.string().optional(),
  // weight_arcs fields
  items: z.array(AnimationWeightItemSchema).optional(),
  scenarios: z.array(AnimationWeightScenarioSchema).optional(),
  weightSteps: z.array(AnimationWeightStepSchema).optional(),
  // flow_steps fields
  direction: z.enum(["TB", "LR"]).optional(),
  nodes: z.array(DiagramNodeSchema).optional(),
  edges: z.array(DiagramEdgeSchema).optional(),
  steps: z.array(AnimationFlowStepSchema).optional(),
});
export type AnimationBlock = z.infer<typeof AnimationBlockSchema>;

export const SocraticPromptBlockSchema = z.object({
  id: z.string(),
  type: z.literal("socratic_prompt"),
  question: z.string(),
  hint: z.string().optional(),
});

export const FeynmanCheckBlockSchema = z.object({
  id: z.string(),
  type: z.literal("feynman_check"),
  prompt: z.string(),
  targetAudience: z.string(),
  round: z.enum(["initial", "followup"]).optional(),
  jargonSpotted: z.array(z.string()).max(4).optional(),
  clarityTip: z.string().optional(),
});

export const QuizBlockSchema = z.object({
  id: z.string(),
  type: z.literal("quiz"),
  questionId: z.string(),
  questionType: z.enum(["single", "multi", "short_answer"]),
  stem: z.string(),
  options: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
      })
    )
    .optional(),
});

export const StoryCardBlockSchema = z.object({
  id: z.string(),
  type: z.literal("story_card"),
  character: z.string(),
  emoji: z.string().optional(),
  title: z.string().optional(),
  narration: z.string(),
  ttsText: z.string().optional(),
});

export const TapChoiceBlockSchema = z.object({
  id: z.string(),
  type: z.literal("tap_choice"),
  questionId: z.string(),
  prompt: z.string(),
  choices: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      emoji: z.string().optional(),
    })
  ),
});

export const TeachingBlockSchema = z.discriminatedUnion("type", [
  ExplanationBlockSchema,
  AnalogyBlockSchema,
  FormulaBlockSchema,
  ChartBlockSchema,
  DiagramBlockSchema,
  AnimationBlockSchema,
  SocraticPromptBlockSchema,
  FeynmanCheckBlockSchema,
  QuizBlockSchema,
  StoryCardBlockSchema,
  TapChoiceBlockSchema,
]);
export type TeachingBlock = z.infer<typeof TeachingBlockSchema>;
