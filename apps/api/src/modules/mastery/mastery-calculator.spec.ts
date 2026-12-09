import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeNextReviewSchedule,
  computeNodeMastery,
} from "./mastery-calculator";

describe("MasteryCalculator", () => {
  it("caps mastery at 60 if learner never passed EXPLAIN or TRANSFER >= 75", () => {
    const res = computeNodeMastery([
      { dimension: "CONCEPT", score: 95, confidence: 0.8 },
      { dimension: "APPLY", score: 90, confidence: 0.8 },
    ]);
    assert.equal(res.masteryScore, 60);
    assert.equal(res.passedPseudoMasteryGate, false);
    assert.notEqual(res.status, "MASTERED");
  });

  it("marks MASTERED when weighted score >= 80, confidence >= 0.7, and explain gate passed", () => {
    const res = computeNodeMastery([
      { dimension: "CONCEPT", score: 85, confidence: 0.8 },
      { dimension: "EXPLAIN", score: 88, confidence: 0.8 },
      { dimension: "TRANSFER", score: 90, confidence: 0.85 },
    ]);
    assert.ok(res.masteryScore >= 85);
    assert.ok(res.confidence >= 0.7);
    assert.equal(res.status, "MASTERED");
  });

  it("advances spaced repetition ladder 1 -> 3 -> 7 -> 14 days and resets on failure", () => {
    const base = new Date("2026-12-09T00:00:00Z");

    const s0 = computeNextReviewSchedule({ currentStage: 0, passed: true, now: base });
    assert.equal(s0.reviewStage, 1);
    assert.equal(s0.nextReviewAt.toISOString(), "2026-12-10T00:00:00.000Z");

    const s1 = computeNextReviewSchedule({ currentStage: 1, passed: true, now: base });
    assert.equal(s1.reviewStage, 2);
    assert.equal(s1.nextReviewAt.toISOString(), "2026-12-12T00:00:00.000Z");

    const s2 = computeNextReviewSchedule({ currentStage: 2, passed: true, now: base });
    assert.equal(s2.reviewStage, 3);
    assert.equal(s2.nextReviewAt.toISOString(), "2026-12-16T00:00:00.000Z");

    const failed = computeNextReviewSchedule({ currentStage: 3, passed: false, now: base });
    assert.equal(failed.reviewStage, 0);
    assert.equal(failed.status, "NEEDS_REVIEW");
  });
});
