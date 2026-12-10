import type { AgeBand, DampStage, SessionMode } from "@studyos/database";
import type { TeachingStrategy } from "@studyos/protocol";

export interface DampTurnEvaluation {
  score: number; // 0..100
  isCorrect: boolean;
  isOralClaimOnly?: boolean; // e.g. user only said "懂了" without explanation
  isMetaControlRequest?: boolean; // e.g. "出题考考我" / "换种讲法" / "继续下一步"
  missingPrerequisiteTitle?: string | null;
  passedExplainCheck?: boolean;
}

export interface DampStateInput {
  mode: SessionMode;
  ageBand?: AgeBand;
  isFrameworkOverview?: boolean;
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
  _ageBand: AgeBand,
  mode: SessionMode,
  preferredStrategies: string[]
): { stage: DampStage; strategy: TeachingStrategy } {
  if (mode === "QUICK_REVIEW") {
    return {
      stage: "PROVE",
      strategy: "feynman_teachback",
    };
  }

  const strategy = pickPreferredStrategy(preferredStrategies, "socratic_probe");
  return {
    stage: "DIAGNOSE",
    strategy,
  };
}

export function transitionDampState(
  state: DampStateInput,
  evalResult: DampTurnEvaluation
): DampTransitionResult {
  const isFramework = Boolean(state.isFrameworkOverview);
  const nextTurnCount = state.turnCount + 1;
  const consecutiveErrors = evalResult.isCorrect
    ? 0
    : state.consecutiveErrors + 1;

  const hasPassedExplainGate =
    state.hasPassedExplainGate ||
    (!evalResult.isOralClaimOnly &&
      !evalResult.isMetaControlRequest &&
      Boolean(evalResult.passedExplainCheck) &&
      evalResult.score >= 75);

  // Meta control requests ("出题考考我", "换种讲法", "继续下一步") never complete or penalize
  if (evalResult.isMetaControlRequest) {
    return {
      nextStage: state.stage,
      nextStrategy: state.activeStrategy,
      consecutiveErrors: state.consecutiveErrors,
      inBacktrack: state.inBacktrack,
      backtrackTopic: state.backtrackTopic,
      hasPassedExplainGate: state.hasPassedExplainGate,
      shouldComplete: false,
      reason: "收到课堂控制指令，保持当前阶段并按要求出题或调整讲法",
    };
  }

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
      nextStrategy: "feynman_teachback",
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

  // Hard cap to keep micro-lesson focused (8 turns for framework overview, 15 for deep drill-down)
  const maxTurns = isFramework ? 8 : 15;
  if (nextTurnCount >= maxTurns) {
    return {
      nextStage: "COMPLETED",
      nextStrategy: state.activeStrategy,
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: true,
      reason: isFramework
        ? "完成框架概览核心轮次，自动结算（如需深挖细节可在图谱细化章节）"
        : "达到微课堂最大轮次，自动结算并沉淀掌握度",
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
        nextStrategy: isFramework ? "contrast_boundary" : "feynman_teachback",
        consecutiveErrors,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate,
        shouldComplete: false,
        reason: "诊断显示已有较好基础，直接跳级进入边界/迁移验证",
      };
    }
    return {
      nextStage: "ANCHOR",
      nextStrategy: pickPreferredStrategy(
        state.preferredStrategies,
        isFramework ? "direct_explain" : "analogy_story"
      ),
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: isFramework
        ? "进入框架锚定阶段，建立模块全局定位与直观理解"
        : "进入认知锚定阶段，建立生活/兴趣类比桥梁",
    };
  }

  if (state.stage === "ANCHOR") {
    return {
      nextStage: "MASTER",
      nextStrategy: pickPreferredStrategy(
        state.preferredStrategies,
        isFramework ? "contrast_boundary" : "socratic_probe",
        state.activeStrategy
      ),
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: isFramework
        ? "锚定完成，进入模块关系与边界梳理"
        : "锚定完成，进入精进互动阶段",
    };
  }

  if (state.stage === "MASTER") {
    // Framework overview mode: stay brisk (3-5 turns) once learner grasps role & boundaries
    if (isFramework) {
      if (evalResult.isOralClaimOnly) {
        return {
          nextStage: "MASTER",
          nextStrategy: "feynman_teachback",
          consecutiveErrors,
          inBacktrack: false,
          backtrackTopic: null,
          hasPassedExplainGate,
          shouldComplete: false,
          reason: "请用一句话复述该模块在框架中的定位，确认真正建立心智模型",
        };
      }
      if (evalResult.isCorrect && evalResult.score >= 70 && nextTurnCount >= 2) {
        return {
          nextStage: "PROVE",
          nextStrategy: "contrast_boundary",
          consecutiveErrors,
          inBacktrack: false,
          backtrackTopic: null,
          hasPassedExplainGate: true,
          shouldComplete: false,
          reason: "已建立框架主干认知，进入最后一步全景边界确认",
        };
      }
    }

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
        nextStrategy: "counterexample_shock",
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
        "socratic_probe",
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
    if (
      evalResult.isCorrect &&
      evalResult.score >= 75 &&
      !evalResult.isOralClaimOnly &&
      hasPassedExplainGate
    ) {
      return {
        nextStage: "COMPLETED",
        nextStrategy: state.activeStrategy,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: true,
        shouldComplete: true,
        reason: isFramework
          ? "框架模块认知已建立，本节完成（可在图谱按需细化深挖细节）"
          : "迁移验证通过，微课堂圆满结算",
      };
    }

    return {
      nextStage: "MASTER",
      nextStrategy: isFramework ? "contrast_boundary" : "counterexample_shock",
      consecutiveErrors,
      inBacktrack: false,
      backtrackTopic: null,
      hasPassedExplainGate,
      shouldComplete: false,
      reason: "验证未达标，回到精进阶段针对性纠偏",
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
