import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickInitialStrategy, transitionDampState } from "./damp-engine";

describe("D-A-M-P Engine", () => {
  it("starts LEARN directly at ANCHOR (skipping redundant per-lesson DIAGNOSE) and supports QUICK_REVIEW", () => {
    const learnInit = pickInitialStrategy("YOUNG_ADULT", "LEARN", []);
    assert.equal(learnInit.stage, "ANCHOR");
    assert.equal(learnInit.strategy, "direct_explain");

    const reviewInit = pickInitialStrategy("YOUNG_ADULT", "QUICK_REVIEW", []);
    assert.equal(reviewInit.stage, "PROVE");
    assert.equal(reviewInit.strategy, "feynman_teachback");
  });

  it("fast-tracks framework overview lessons from ANCHOR directly to PROVE once core intuition is grasped", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: true,
        stage: "ANCHOR",
        activeStrategy: "direct_explain",
        turnCount: 0,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 80, isCorrect: true, isOralClaimOnly: false }
    );
    assert.equal(res.nextStage, "PROVE");
    assert.equal(res.nextStrategy, "contrast_boundary");
    assert.equal(res.hasPassedExplainGate, true);
    assert.equal(res.shouldComplete, false);
  });

  it("keeps framework overview lessons brisk and advances to PROVE once core role is grasped", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: true,
        stage: "MASTER",
        activeStrategy: "contrast_boundary",
        turnCount: 2,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 78, isCorrect: true, isOralClaimOnly: false }
    );
    assert.equal(res.nextStage, "PROVE");
    assert.equal(res.nextStrategy, "contrast_boundary");
    assert.equal(res.shouldComplete, false);
  });

  it("fast-tracks strong learners from DIAGNOSE directly to PROVE", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        ageBand: "YOUNG_ADULT",
        stage: "DIAGNOSE",
        activeStrategy: "socratic_probe",
        turnCount: 0,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 90, isCorrect: true, isOralClaimOnly: false }
    );
    assert.equal(res.nextStage, "PROVE");
    assert.equal(res.shouldComplete, false);
  });

  it("blocks pseudo-mastery when learner only says '懂了' and triggers Feynman check", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        ageBand: "YOUNG_ADULT",
        stage: "MASTER",
        activeStrategy: "socratic_probe",
        turnCount: 3,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 50, isCorrect: false, isOralClaimOnly: true }
    );
    assert.equal(res.nextStage, "MASTER");
    assert.equal(res.nextStrategy, "feynman_teachback");
    assert.equal(res.shouldComplete, false);
  });

  it("forces strategy downgrade after 2 consecutive errors without missing prerequisite", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        ageBand: "YOUNG_ADULT",
        stage: "MASTER",
        activeStrategy: "direct_explain",
        turnCount: 2,
        consecutiveErrors: 1,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 30, isCorrect: false }
    );
    assert.equal(res.nextStage, "MASTER");
    assert.equal(res.nextStrategy, "analogy_story");
    assert.equal(res.inBacktrack, false);
  });

  it("triggers in-classroom prerequisite backtrack and seamlessly resumes after recovery", () => {
    const backtrack = transitionDampState(
      {
        mode: "LEARN",
        ageBand: "YOUNG_ADULT",
        stage: "MASTER",
        activeStrategy: "direct_explain",
        turnCount: 2,
        consecutiveErrors: 1,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      {
        score: 25,
        isCorrect: false,
        missingPrerequisiteTitle: "折现现金流",
      }
    );
    assert.equal(backtrack.inBacktrack, true);
    assert.equal(backtrack.nextStrategy, "prerequisite_backtrack");
    assert.equal(backtrack.backtrackTopic, "折现现金流");

    const recovered = transitionDampState(
      {
        mode: "LEARN",
        ageBand: "YOUNG_ADULT",
        stage: "MASTER",
        activeStrategy: "prerequisite_backtrack",
        turnCount: 3,
        consecutiveErrors: 2,
        inBacktrack: true,
        backtrackTopic: "折现现金流",
        hasPassedExplainGate: false,
        preferredStrategies: ["visual_chart"],
      },
      { score: 85, isCorrect: true }
    );
    assert.equal(recovered.inBacktrack, false);
    assert.equal(recovered.backtrackTopic, null);
    assert.equal(recovered.nextStage, "MASTER");
    assert.equal(recovered.nextStrategy, "visual_chart");
  });

  it("does not complete PROVE stage on meta control requests like '出题考考我'", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: true,
        stage: "PROVE",
        activeStrategy: "contrast_boundary",
        turnCount: 1,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      {
        score: 75,
        isCorrect: true,
        isMetaControlRequest: true,
        passedExplainCheck: false,
      }
    );
    assert.equal(res.nextStage, "PROVE");
    assert.equal(res.shouldComplete, false);
  });

  it("completes session when PROVE transfer passes", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        ageBand: "YOUNG_ADULT",
        stage: "PROVE",
        activeStrategy: "counterexample_shock",
        turnCount: 5,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: true,
        preferredStrategies: [],
      },
      { score: 88, isCorrect: true, passedExplainCheck: true }
    );
    assert.equal(res.nextStage, "COMPLETED");
    assert.equal(res.shouldComplete, true);
  });

  it("switches immediately into Feynman 2.0 on user-initiated trigger", () => {
    const res = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: true,
        stage: "ANCHOR",
        activeStrategy: "direct_explain",
        turnCount: 1,
        consecutiveErrors: 0,
        feynmanProbeCount: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 70, isCorrect: true, isFeynmanTriggerRequest: true }
    );
    assert.equal(res.nextStage, "MASTER");
    assert.equal(res.nextStrategy, "feynman_teachback");
    assert.equal(res.feynmanProbeCount, 0);
    assert.equal(res.shouldComplete, false);
  });

  it("runs a 2-turn curious-child Feynman probe before advancing to PROVE", () => {
    const turn1 = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: false,
        stage: "MASTER",
        activeStrategy: "feynman_teachback",
        turnCount: 3,
        consecutiveErrors: 0,
        feynmanProbeCount: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 82, isCorrect: true, passedExplainCheck: true }
    );
    assert.equal(turn1.nextStage, "MASTER");
    assert.equal(turn1.nextStrategy, "feynman_teachback");
    assert.equal(turn1.feynmanProbeCount, 1);
    assert.equal(turn1.hasPassedExplainGate, false);
    assert.equal(turn1.shouldComplete, false);

    const turn2 = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: false,
        stage: "MASTER",
        activeStrategy: "feynman_teachback",
        turnCount: 4,
        consecutiveErrors: 0,
        feynmanProbeCount: 1,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 86, isCorrect: true, passedExplainCheck: true }
    );
    assert.equal(turn2.nextStage, "PROVE");
    assert.equal(turn2.feynmanProbeCount, 2);
    assert.equal(turn2.hasPassedExplainGate, true);
    assert.equal(turn2.shouldComplete, false);
  });

  it("blocks Solo Test completion when learner peeked at masked notes in PROVE or QUICK_REVIEW", () => {
    const provePeek = transitionDampState(
      {
        mode: "LEARN",
        isFrameworkOverview: false,
        stage: "PROVE",
        activeStrategy: "counterexample_shock",
        turnCount: 5,
        consecutiveErrors: 0,
        feynmanProbeCount: 2,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: true,
        preferredStrategies: [],
      },
      { score: 68, isCorrect: true, usedPeek: true }
    );
    assert.equal(provePeek.nextStage, "PROVE");
    assert.equal(provePeek.shouldComplete, false);

    const reviewPeek = transitionDampState(
      {
        mode: "QUICK_REVIEW",
        stage: "PROVE",
        activeStrategy: "feynman_teachback",
        turnCount: 0,
        consecutiveErrors: 0,
        inBacktrack: false,
        backtrackTopic: null,
        hasPassedExplainGate: false,
        preferredStrategies: [],
      },
      { score: 68, isCorrect: true, usedPeek: true }
    );
    assert.equal(reviewPeek.nextStage, "PROVE");
    assert.equal(reviewPeek.shouldComplete, false);
  });
});
