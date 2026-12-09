import type { AgeBand, DampStage, SessionMode } from "@studyos/database";
import type { TeachingStrategy } from "@studyos/protocol";

export interface DampTurnEvaluation {
  score: number; // 0..100
  isCorrect: boolean;
  isOralClaimOnly?: boolean; // e.g. user only said "懂了" without explanation
  missingPrerequisiteTitle?: string | null;
  passedExplainCheck?: boolean;
}

export interface DampStateInput {
  mode: SessionMode;
  ageBand: AgeBand;
  stage: DampStage;
  activeStrategy: TeachingStrategy;
  turnCount: number;
  consecutiveErrors: number;
  inBacktrack: boolean;
  backtrackTopic: string | null;
  hasPassedExplainGate: boolean;
  preferredStrategies: string[];
}

export interface DampTransitionResult {
  nextStage: DampStage;
  nextStrategy: TeachingStrategy;
  consecutiveErrors: number;
  inBacktrack: boolean;
  backtrackTopic: string | null;
  hasPassedExplainGate: boolean;
  shouldComplete: boolean;
  reason: string;
}

const VALID_STRATEGIES: TeachingStrategy[] = [
  "direct_explain",
  "analogy_story",
  "socratic_probe",
  "feynman_teachback",
  "contrast_boundary",
  "counterexample_shock",
  "visual_chart",
  "prerequisite_backtrack",
];

export function pickPreferredStrategy(
  preferred: string[],
  fallback: TeachingStrategy,
  exclude?: TeachingStrategy
): TeachingStrategy {
  for (const s of preferred) {
    if (
      VALID_STRATEGIES.includes(s as TeachingStrategy) &&
      s !== exclude &&
      s !== "prerequisite_backtrack"
    ) {
      return s as TeachingStrategy;
    }
  }
  if (fallback === exclude) {
    return fallback === "analogy_story" ? "contrast_boundary" : "analogy_story";
  }
  return fallback;
}

export function pickInitialStrategy(
  ageBand: AgeBand,
  mode: SessionMode,
  preferredStrategies: string[]
): { stage: DampStage; strategy: TeachingStrategy } {
  if (mode === "QUICK_REVIEW") {
    return {
      stage: "PROVE",
      strategy:
        ageBand === "CHILD" || ageBand === "EARLY_CHILDHOOD"
          ? "analogy_story"
          : "feynman_teachback",
    };
  }

  const isChild = ageBand === "CHILD" || ageBand === "EARLY_CHILDHOOD";
  const strategy = pickPreferredStrategy(
    preferredStrategies,
    isChild ? "analogy_story" : "socratic_probe"
  );
  return {
    stage: "DIAGNOSE",
    strategy,
  };
}

export function transitionDampState(
  state: DampStateInput,
  evalResult: DampTurnEvaluation
): DampTransitionResult {
  const isChild =
    state.ageBand === "CHILD" || state.ageBand === "EARLY_CHILDHOOD";
  const nextTurnCount = state.turnCount + 1;
  const consecutiveErrors = evalResult.isCorrect
    ? 0
    : state.consecutiveErrors + 1;

  const hasPassedExplainGate =
    state.hasPassedExplainGate ||
    (!evalResult.isOralClaimOnly &&
      Boolean(evalResult.passedExplainCheck) &&
      evalResult.score >= 75);

  // Quick review mode: 1-3 turns fast check
  if (state.mode === "QUICK_REVIEW") {
    if (
      (evalResult.isCorrect && evalResult.score >= 75 && !evalResult.isOralClaimOnly) ||
      nextTurnCount >= 3
    ) {
      return {
        nextStage: "COMPLETED",
        nextStrategy: state.activeStrategy,
        consecutiveErrors,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate,
        shouldComplete: true,
        reason: "3 分钟快测完成并结算",
      };
    }
    return {
      nextStage: "PROVE",
      nextStrategy: isChild ? "analogy_story" : "feynman_teachback",
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "快测追问确认回忆深度",
    };
  }

  // Handle active in-classroom prerequisite backtrack
  if (state.inBacktrack) {
    if (evalResult.isCorrect || nextTurnCount >= 8) {
      return {
        nextStage: "MASTER",
        nextStrategy: pickPreferredStrategy(
          state.preferredStrategies,
          "analogy_story",
          "prerequisite_backtrack"
        ),
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate,
        shouldComplete: false,
        reason: "堂内前置补课完成，无缝回到原知识点精进",
      };
    }
    return {
      nextStage: "MASTER",
      nextStrategy: "prerequisite_backtrack",
      consecutiveErrors,
      inBacktrack: true,
      backtrackTopic: state.backtrackTopic,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "继续堂内前置概念巩固",
    };
  }

  // Hard cap to keep micro-lesson focused (max 15 turns)
  if (nextTurnCount >= 15) {
    return {
      nextStage: "COMPLETED",
      nextStrategy: state.activeStrategy,
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: true,
      reason: "达到微课堂最大轮次，自动结算并沉淀掌握度",
    };
  }

  // Consecutive errors >= 2: mandatory strategy downgrade or prerequisite backtrack
  if (consecutiveErrors >= 2) {
    if (evalResult.missingPrerequisiteTitle) {
      return {
        nextStage: "MASTER",
        nextStrategy: "prerequisite_backtrack",
        consecutiveErrors,
        inBacktrack: true,
        backtrackTopic: evalResult.missingPrerequisiteTitle,
        hasPassedExplainGate,
        shouldComplete: false,
        reason: `连续 2 次出错且定位到前置缺口「${evalResult.missingPrerequisiteTitle}」，触发堂内无缝插补`,
      };
    }

    const downgraded: TeachingStrategy =
      state.activeStrategy === "analogy_story"
        ? "contrast_boundary"
        : "analogy_story";
    return {
      nextStage: "MASTER",
      nextStrategy: downgraded,
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: `连续 2 次出错，强制降维切换策略为 ${downgraded}（禁止重复同类说教）`,
    };
  }

  // Stage-specific transitions
  if (state.stage === "DIAGNOSE") {
    if (evalResult.score >= 85 && !evalResult.isOralClaimOnly) {
      return {
        nextStage: "PROVE",
        nextStrategy: isChild ? "analogy_story" : "feynman_teachback",
        consecutiveErrors,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate,
        shouldComplete: false,
        reason: "诊断显示已有较好基础，直接跳级进入迁移验证",
      };
    }
    return {
      nextStage: "ANCHOR",
      nextStrategy: pickPreferredStrategy(
        state.preferredStrategies,
        "analogy_story"
      ),
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "进入认知锚定阶段，建立生活/兴趣类比桥梁",
    };
  }

  if (state.stage === "ANCHOR") {
    return {
      nextStage: "MASTER",
      nextStrategy: isChild
        ? "analogy_story"
        : pickPreferredStrategy(
            state.preferredStrategies,
            "socratic_probe",
            state.activeStrategy
          ),
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "锚定完成，进入精进互动阶段",
    };
  }

  if (state.stage === "MASTER") {
    // Anti-pseudo-mastery: oral claim immediately checks what was just taught;
    // otherwise wait until turn 5 so the tutor finishes covering the lesson points first.
    if (evalResult.isOralClaimOnly || (!hasPassedExplainGate && nextTurnCount >= 5)) {
      return {
        nextStage: "MASTER",
        nextStrategy: "feynman_teachback",
        consecutiveErrors,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate,
        shouldComplete: false,
        reason: "触发费曼复述检验：确认已讲过的内容真正内化",
      };
    }

    if (hasPassedExplainGate && evalResult.score >= 75 && nextTurnCount >= 3) {
      return {
        nextStage: "PROVE",
        nextStrategy: isChild ? "analogy_story" : "counterexample_shock",
        consecutiveErrors,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate,
        shouldComplete: false,
        reason: "通过防伪懂检验，进入陌生情境迁移验证（PROVE）",
      };
    }

    return {
      nextStage: "MASTER",
      nextStrategy: pickPreferredStrategy(
        state.preferredStrategies,
        isChild ? "analogy_story" : "socratic_probe",
        state.activeStrategy
      ),
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "继续精进互动并动态切换策略",
    };
  }

  if (state.stage === "PROVE") {
    if (evalResult.isCorrect && evalResult.score >= 75 && !evalResult.isOralClaimOnly) {
      return {
        nextStage: "COMPLETED",
        nextStrategy: state.activeStrategy,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: true,
        shouldComplete: true,
        reason: "迁移验证通过，微课堂圆满结算",
      };
    }

    return {
      nextStage: "MASTER",
      nextStrategy: isChild ? "analogy_story" : "counterexample_shock",
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "迁移验证未达标，回到精进阶段针对性纠偏",
    };
  }

  return {
    nextStage: "COMPLETED",
    nextStrategy: state.activeStrategy,
    consecutiveErrors,
    inBacktrack: false,
    backtrackTopic: null,
    hasPassedExplainGate,
    shouldComplete: true,
    reason: "会话已结束",
  };
}
