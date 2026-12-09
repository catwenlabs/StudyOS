import type { EvidenceDimension, NodeStatus } from "@studyos/database";

export interface EvidenceSample {
  dimension: EvidenceDimension;
  score: number; // 0..100
  confidence: number; // 0..1
}

export interface MasteryComputation {
  masteryScore: number;
  confidence: number;
  status: NodeStatus;
  passedPseudoMasteryGate: boolean;
}

const DIMENSION_WEIGHTS: Record<EvidenceDimension, number> = {
  CONCEPT: 0.25,
  EXPLAIN: 0.3,
  APPLY: 0.25,
  TRANSFER: 0.2,
};

const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14] as const;

export function computeNodeMastery(
  evidences: EvidenceSample[],
  previousStatus: NodeStatus = "NOT_STARTED"
): MasteryComputation {
  if (previousStatus === "SKIPPED") {
    return {
      masteryScore: 85,
      confidence: 0.7,
      status: "SKIPPED",
      passedPseudoMasteryGate: true,
    };
  }

  if (evidences.length === 0) {
    return {
      masteryScore: 0,
      confidence: 0,
      status: previousStatus === "NOT_STARTED" ? "NOT_STARTED" : "IN_PROGRESS",
      passedPseudoMasteryGate: false,
    };
  }

  // Latest average per dimension
  const byDim = new Map<EvidenceDimension, number[]>();
  for (const ev of evidences) {
    const arr = byDim.get(ev.dimension) ?? [];
    arr.push(Math.max(0, Math.min(100, ev.score)));
    byDim.set(ev.dimension, arr);
  }

  let weightedSum = 0;
  let activeWeight = 0;
  for (const [dim, scores] of byDim.entries()) {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const w = DIMENSION_WEIGHTS[dim];
    weightedSum += avg * w;
    activeWeight += w;
  }

  let rawScore = activeWeight > 0 ? Math.round(weightedSum / activeWeight) : 0;

  // Anti-pseudo-mastery gate: requires EXPLAIN >= 75 or TRANSFER >= 75
  const explainScores = byDim.get("EXPLAIN") ?? [];
  const transferScores = byDim.get("TRANSFER") ?? [];
  const maxExplain = explainScores.length ? Math.max(...explainScores) : 0;
  const maxTransfer = transferScores.length ? Math.max(...transferScores) : 0;
  const passedPseudoMasteryGate = maxExplain >= 75 || maxTransfer >= 75;

  if (!passedPseudoMasteryGate && rawScore > 60) {
    rawScore = 60;
  }

  // Confidence curve by evidence count and depth
  let confidence = 0.35;
  if (evidences.length === 1) {
    confidence = 0.45;
  } else if (evidences.length === 2) {
    confidence = passedPseudoMasteryGate ? 0.72 : 0.58;
  } else {
    const base = Math.min(0.95, 0.65 + evidences.length * 0.06);
    confidence = passedPseudoMasteryGate ? base : Math.min(0.65, base);
  }
  confidence = Math.round(confidence * 100) / 100;

  let status: NodeStatus = "IN_PROGRESS";
  if (rawScore >= 80 && confidence >= 0.7 && passedPseudoMasteryGate) {
    status = "MASTERED";
  } else if (rawScore < 55 && evidences.length >= 2) {
    status = "NEEDS_REVIEW";
  }

  return {
    masteryScore: rawScore,
    confidence,
    status,
    passedPseudoMasteryGate,
  };
}

export function computeNextReviewSchedule(input: {
  currentStage: number;
  passed: boolean;
  now?: Date;
}): { reviewStage: number; nextReviewAt: Date; status: NodeStatus } {
  const now = input.now ?? new Date();
  if (!input.passed) {
    const nextReviewAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    return {
      reviewStage: 0,
      nextReviewAt,
      status: "NEEDS_REVIEW",
    };
  }

  const clampedIndex = Math.max(
    0,
    Math.min(REVIEW_INTERVAL_DAYS.length - 1, input.currentStage)
  );
  const days = REVIEW_INTERVAL_DAYS[clampedIndex];
  const nextReviewAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  const nextStage = Math.min(
    REVIEW_INTERVAL_DAYS.length - 1,
    input.currentStage + 1
  );

  return {
    reviewStage: nextStage,
    nextReviewAt,
    status: "MASTERED",
  };
}
