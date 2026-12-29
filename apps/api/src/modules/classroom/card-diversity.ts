import type { DampStage } from "@studyos/database";
import type { TeachingStrategy } from "@studyos/protocol";

export type ContentBlockType =
  | "explanation"
  | "analogy"
  | "story_card"
  | "diagram"
  | "animation"
  | "chart"
  | "formula";

export type InteractiveBlockType =
  | "tap_choice"
  | "socratic_prompt"
  | "quiz"
  | "feynman_check";

export type AnyBlockType = ContentBlockType | InteractiveBlockType;

const ALL_CONTENT_TYPES: ContentBlockType[] = [
  "explanation",
  "analogy",
  "story_card",
  "diagram",
  "animation",
  "chart",
  "formula",
];

const ALL_INTERACTIVE_TYPES: InteractiveBlockType[] = [
  "tap_choice",
  "socratic_prompt",
  "quiz",
  "feynman_check",
];

const BLOCK_LABELS: Record<AnyBlockType, string> = {
  explanation: "explanation（文字精讲）",
  analogy: "analogy（生活类比对照卡）",
  story_card: "story_card（真实案例/情境故事卡）",
  diagram: "diagram（结构化流程/原理图）",
  animation: "animation（分步交互动画卡）",
  chart: "chart（ECharts 数据趋势/对比图）",
  formula: "formula（KaTeX 核心公式卡）",
  tap_choice: "tap_choice（轻量直觉快选卡）",
  socratic_prompt: "socratic_prompt（苏格拉底追问卡）",
  quiz: "quiz（随堂测验单/多选卡）",
  feynman_check: "feynman_check（费曼反向表达卡）",
};

export interface AnimationSuitability {
  recommended: boolean;
  suggestedMode: "weight_arcs" | "flow_steps" | null;
  reason: string | null;
}

const WEIGHT_ARCS_CONCEPT_RE =
  /(注意力|attention|transformer|self-attention|cross-attention|softmax|权重分配|加权|相关性|相似度|推荐系统|协同过滤|贝叶斯|概率分布|图神经|归因|贡献度|多头)/i;

const FLOW_STEPS_CONCEPT_RE =
  /(反向传播|backprop|梯度下降|神经网络|卷积|握手|tcp|http|事件循环|event\s*loop|状态机|流水线|调度|缓存|lru|垃圾回收|gc|死锁|并发|事务|索引|b\+树|协议|共识|raft|传导|反馈回路|路由|递归|排序|搜索|算法|演化|机制|链路|消息队列|编译|渲染|免疫|代谢|神经冲动|加密|密钥交换|oauth)/i;

export function assessAnimationSuitability(
  nodeTitle?: string,
  nodeSummary?: string
): AnimationSuitability {
  const combined = `${nodeTitle ?? ""} ${nodeSummary ?? ""}`.trim();
  if (!combined) {
    return { recommended: false, suggestedMode: null, reason: null };
  }
  if (WEIGHT_ARCS_CONCEPT_RE.test(combined)) {
    return {
      recommended: true,
      suggestedMode: "weight_arcs",
      reason: "涉及隐形权重分配、关联强度或概率聚焦，极适合用 weight_arcs 交互动画直观呈现",
    };
  }
  if (FLOW_STEPS_CONCEPT_RE.test(combined)) {
    return {
      recommended: true,
      suggestedMode: "flow_steps",
      reason: "涉及多步状态流转、信号传递或动态演化，极适合用 flow_steps 分步交互动画直观呈现",
    };
  }
  return { recommended: false, suggestedMode: null, reason: null };
}

export interface TurnHistoryLike {
  role: string;
  blocksJson?: unknown;
}

export interface CardDiversityInput {
  turns: TurnHistoryLike[];
  dampStage: DampStage;
  activeStrategy: TeachingStrategy;
  isFrameworkOverview: boolean;
  learnerMessage?: string;
  /** Optional lesson order index so opening turns vary naturally across lessons. */
  lessonOrderIndex?: number;
  /** Optional concept metadata so animation can auto-trigger for dynamic/abstract mechanisms. */
  nodeTitle?: string;
  nodeSummary?: string;
  /** Optional consecutive error count to boost animation rescue when learner gets stuck. */
  consecutiveErrors?: number;
}

export interface CardDiversityPlan {
  counts: Record<AnyBlockType, number>;
  cooldownTypes: AnyBlockType[];
  recommendedContent: ContentBlockType[];
  recommendedInteractive: InteractiveBlockType | null;
  explicitDiagramRequested: boolean;
  explicitAnimationRequested: boolean;
  explicitQuizRequested: boolean;
  animationSuitability: AnimationSuitability;
  promptDirective: string;
}

function extractBlockTypes(blocksJson: unknown): AnyBlockType[] {
  if (!Array.isArray(blocksJson)) return [];
  const types: AnyBlockType[] = [];
  for (const item of blocksJson) {
    if (!item || typeof item !== "object") continue;
    const t = String((item as Record<string, unknown>).type ?? "") as AnyBlockType;
    if (t in BLOCK_LABELS) {
      types.push(t);
    }
  }
  return types;
}

function isExplicitDiagramRequest(message?: string): boolean {
  if (!message) return false;
  return /(画(个|张|一张)?图|流程图|架构图|时序图|图解|mermaid|画出来)/i.test(
    message
  );
}

function isExplicitAnimationRequest(message?: string): boolean {
  if (!message) return false;
  return /(动画|动图|动态演示|演一遍|模拟一下|直观演示|动起来)/i.test(message);
}

function isExplicitQuizRequest(message?: string): boolean {
  if (!message) return false;
  return /(出(一)?道.*(测验|题)|考考我|来道题|做道题|小测验)/i.test(message);
}

export function buildCardDiversityPlan(
  input: CardDiversityInput
): CardDiversityPlan {
  const counts: Record<AnyBlockType, number> = {
    explanation: 0,
    analogy: 0,
    story_card: 0,
    diagram: 0,
    animation: 0,
    chart: 0,
    formula: 0,
    tap_choice: 0,
    socratic_prompt: 0,
    quiz: 0,
    feynman_check: 0,
  };

  const tutorTurns = input.turns
    .filter((t) => t.role === "TUTOR")
    .map((t) => extractBlockTypes(t.blocksJson));

  for (const types of tutorTurns) {
    for (const t of types) {
      counts[t] += 1;
    }
  }

  const lastTurnTypes = tutorTurns.length > 0 ? tutorTurns[tutorTurns.length - 1] : [];
  const last2TurnTypes = tutorTurns.slice(-2).flat();
  const lastInteractive =
    [...lastTurnTypes]
      .reverse()
      .find((t): t is InteractiveBlockType =>
        (ALL_INTERACTIVE_TYPES as string[]).includes(t)
      ) ?? null;

  const explicitDiagramRequested = isExplicitDiagramRequest(input.learnerMessage);
  const explicitAnimationRequested = isExplicitAnimationRequest(
    input.learnerMessage
  );
  const explicitQuizRequested = isExplicitQuizRequest(input.learnerMessage);
  const animationSuitability = assessAnimationSuitability(
    input.nodeTitle,
    input.nodeSummary
  );

  // 1. Compute cooldown / capped cards
  const cooldownSet = new Set<AnyBlockType>();

  // Diagram: strict cap of 2 per lesson & 2-turn cooldown (unless explicitly requested)
  if (
    !explicitDiagramRequested &&
    (counts.diagram >= 2 ||
      last2TurnTypes.includes("diagram") ||
      input.dampStage === "PROVE" ||
      input.dampStage === "COMPLETED")
  ) {
    cooldownSet.add("diagram");
  }

  // Animation: strict cap of 2 per lesson & 2-turn cooldown (unless explicitly requested)
  if (
    !explicitAnimationRequested &&
    (counts.animation >= 2 ||
      last2TurnTypes.includes("animation") ||
      input.dampStage === "PROVE" ||
      input.dampStage === "COMPLETED")
  ) {
    cooldownSet.add("animation");
  }

  // Rich visual / narrative cards: avoid back-to-back repeats & cap at 2 per lesson
  for (const rich of ["analogy", "story_card", "chart", "formula"] as ContentBlockType[]) {
    if (lastTurnTypes.includes(rich) || counts[rich] >= 2) {
      cooldownSet.add(rich);
    }
  }

  // Interactive cards: avoid repeating the exact same interactive type back-to-back
  if (lastInteractive && !(explicitQuizRequested && lastInteractive === "quiz")) {
    cooldownSet.add(lastInteractive);
  }

  // 2. Stage & strategy affinity for content cards
  let stageContentPool: ContentBlockType[];
  switch (input.dampStage) {
    case "DIAGNOSE": {
      const idx = Math.abs(input.lessonOrderIndex ?? 0) % 3;
      stageContentPool =
        idx === 0
          ? ["explanation", "story_card", "analogy"]
          : idx === 1
            ? ["story_card", "explanation", "analogy"]
            : ["analogy", "explanation", "story_card"];
      break;
    }
    case "ANCHOR":
      stageContentPool = ["analogy", "story_card", "diagram", "chart", "explanation"];
      break;
    case "MASTER":
      stageContentPool = input.isFrameworkOverview
        ? ["story_card", "chart", "diagram", "analogy", "formula", "explanation"]
        : ["diagram", "formula", "chart", "story_card", "analogy", "explanation"];
      break;
    case "PROVE":
      stageContentPool = ["explanation", "story_card", "analogy"];
      break;
    case "COMPLETED":
      stageContentPool = ["explanation"];
      break;
  }

  // Strategy nudges
  if (input.activeStrategy === "visual_chart") {
    stageContentPool = ["animation", "chart", "diagram", "formula", ...stageContentPool];
  } else if (input.activeStrategy === "analogy_story") {
    stageContentPool = ["analogy", "story_card", ...stageContentPool];
  } else if (input.activeStrategy === "counterexample_shock") {
    stageContentPool = ["story_card", "analogy", ...stageContentPool];
  } else if (input.activeStrategy === "contrast_boundary") {
    stageContentPool = ["diagram", "chart", "analogy", ...stageContentPool];
  }

  // Concept-driven & struggle-rescue animation promotion (only when not in cooldown)
  const shouldPromoteAnimation =
    explicitAnimationRequested ||
    (!cooldownSet.has("animation") &&
      counts.animation === 0 &&
      (animationSuitability.recommended ||
        ((input.consecutiveErrors ?? 0) >= 1 &&
          (input.dampStage === "ANCHOR" || input.dampStage === "MASTER"))));

  if (shouldPromoteAnimation) {
    stageContentPool = ["animation", ...stageContentPool];
  }

  const uniqueContentPool = Array.from(new Set(stageContentPool)).filter(
    (t) => !cooldownSet.has(t)
  );
  // Sort by least-used first while preserving stage affinity order for ties
  const recommendedContent = [...uniqueContentPool]
    .sort((a, b) => {
      if (explicitAnimationRequested) {
        if (a === "animation") return -1;
        if (b === "animation") return 1;
      }
      // Keep explanation available as helper, prefer underused rich cards first
      const scoreA = a === "explanation" ? counts[a] + 1.5 : counts[a];
      const scoreB = b === "explanation" ? counts[b] + 1.5 : counts[b];
      return scoreA - scoreB;
    })
    .slice(0, 2);

  if (recommendedContent.length === 0) {
    recommendedContent.push("explanation");
  }

  // 3. Stage & strategy affinity for interactive card (at most 1 per turn)
  let recommendedInteractive: InteractiveBlockType | null = null;
  if (input.dampStage !== "COMPLETED") {
    if (explicitQuizRequested) {
      recommendedInteractive = "quiz";
    } else {
      let stageInteractivePool: InteractiveBlockType[];
      switch (input.dampStage) {
        case "DIAGNOSE": {
          const idx = Math.abs(input.lessonOrderIndex ?? 0) % 2;
          stageInteractivePool =
            idx === 0
              ? ["tap_choice", "socratic_prompt"]
              : ["socratic_prompt", "tap_choice"];
          break;
        }
        case "ANCHOR":
          stageInteractivePool = ["socratic_prompt", "tap_choice", "quiz"];
          break;
        case "MASTER":
          stageInteractivePool = ["quiz", "tap_choice", "socratic_prompt", "feynman_check"];
          break;
        case "PROVE":
          stageInteractivePool = ["feynman_check", "quiz", "socratic_prompt"];
          break;
      }

      if (input.activeStrategy === "feynman_teachback" && input.dampStage !== "DIAGNOSE") {
        stageInteractivePool = ["feynman_check", ...stageInteractivePool];
      } else if (input.activeStrategy === "socratic_probe") {
        stageInteractivePool = ["socratic_prompt", ...stageInteractivePool];
      }

      const candidates = Array.from(new Set(stageInteractivePool));
      const notCooled = candidates.filter((t) => !cooldownSet.has(t));
      const pool = notCooled.length > 0 ? notCooled : candidates;

      // Prefer interactive types that have been used least so far in this lesson
      recommendedInteractive =
        [...pool].sort((a, b) => counts[a] - counts[b])[0] ?? "socratic_prompt";
    }
  }

  const cooldownTypes = Array.from(cooldownSet);
  const usedSummary = [...ALL_CONTENT_TYPES, ...ALL_INTERACTIVE_TYPES]
    .filter((t) => counts[t] > 0)
    .map((t) => `${t}×${counts[t]}`)
    .join("、");

  const animationNudge = explicitAnimationRequested
    ? `【学习者明确要求动画演示】本轮必须输出 1 个 animation 卡片（优先 mode:"${animationSuitability.suggestedMode ?? "flow_steps"}"，如涉及权重/注意力/匹配度则用 "weight_arcs"），把核心机制拆成 3~4 步直观可播放的交互演示。`
    : shouldPromoteAnimation && animationSuitability.recommended
      ? `【概念动画推荐】当前知识点${animationSuitability.reason}，本轮强烈建议搭配 1 个 animation（mode:"${animationSuitability.suggestedMode}"）帮助学习者一眼看懂动态机制。`
      : "";

  const lines = [
    "# 本轮教学卡片均衡调度（请结合内容自然选用，拒绝千篇一律）",
    `本课已出现卡片统计：${usedSummary || "开场首轮（尚无历史卡片）"}`,
    cooldownTypes.length > 0
      ? `【本轮冷却/禁止重复】：${cooldownTypes.map((t) => BLOCK_LABELS[t]).join("、")}（避免同一类卡片高频刷屏）`
      : "",
    `【本轮优先展示类卡片（选 1~2 种最契合本节内容的）】：${recommendedContent.map((t) => BLOCK_LABELS[t]).join(" 或 ")}（可搭配简短 explanation 过渡）`,
    animationNudge,
    recommendedInteractive
      ? `【本轮优先互动卡片（每轮严格仅 1 个互动块）】：${BLOCK_LABELS[recommendedInteractive]}`
      : "【本轮已结课】：无需输出互动卡片，仅输出简明总结 explanation。",
    "卡片适配原则：animation 仅用于真正有动态演化、多步状态流转或隐形权重分配的抽象机制（纯定义/历史/清单不要用动画）；story_card 用于真实行业/生活案例或反例故事（character 填自然角色如「案例观察」「一线实践」，emoji 用成熟图标如 📖/🏭/💼，不要幼稚化）；tap_choice 用于低负担直觉二选一/三选一快速判断；chart 仅在主题确实涉及数据趋势/比例/对比时使用（严禁为了凑数编造毫无意义的数字）；formula 仅在存在清晰定量关系时使用。",
  ].filter(Boolean);

  return {
    counts,
    cooldownTypes,
    recommendedContent,
    recommendedInteractive,
    explicitDiagramRequested,
    explicitAnimationRequested,
    explicitQuizRequested,
    animationSuitability,
    promptDirective: lines.join("\n"),
  };
}
