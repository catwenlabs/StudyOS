import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCardDiversityPlan } from "./card-diversity";

describe("Teaching Card Diversity Scheduler", () => {
  it("puts diagram into cooldown for 2 turns after it appears and promotes underused rich cards", () => {
    const plan = buildCardDiversityPlan({
      turns: [
        {
          role: "TUTOR",
          blocksJson: [
            { type: "explanation" },
            { type: "diagram" },
            { type: "socratic_prompt" },
          ],
        },
      ],
      dampStage: "MASTER",
      activeStrategy: "direct_explain",
      isFrameworkOverview: true,
    });

    assert.ok(plan.cooldownTypes.includes("diagram"));
    assert.ok(plan.cooldownTypes.includes("socratic_prompt"));
    assert.notEqual(plan.recommendedInteractive, "socratic_prompt");
    assert.ok(!plan.recommendedContent.includes("diagram"));
    assert.ok(
      plan.recommendedContent.includes("story_card") ||
        plan.recommendedContent.includes("chart") ||
        plan.recommendedContent.includes("analogy")
    );
  });

  it("allows diagram override when the learner explicitly asks for a diagram", () => {
    const plan = buildCardDiversityPlan({
      turns: [
        { role: "TUTOR", blocksJson: [{ type: "diagram" }, { type: "quiz" }] },
        { role: "TUTOR", blocksJson: [{ type: "diagram" }, { type: "tap_choice" }] },
      ],
      dampStage: "MASTER",
      activeStrategy: "visual_chart",
      isFrameworkOverview: false,
      learnerMessage: "能不能画张流程图帮我理一下步骤？",
    });

    assert.equal(plan.explicitDiagramRequested, true);
    assert.ok(!plan.cooldownTypes.includes("diagram"));
  });

  it("rotates interactive cards evenly across lesson turns instead of repeating one type", () => {
    const turn1 = buildCardDiversityPlan({
      turns: [],
      dampStage: "DIAGNOSE",
      activeStrategy: "direct_explain",
      isFrameworkOverview: true,
      lessonOrderIndex: 0,
    });
    assert.equal(turn1.recommendedInteractive, "tap_choice");

    const turn2 = buildCardDiversityPlan({
      turns: [{ role: "TUTOR", blocksJson: [{ type: "explanation" }, { type: "tap_choice" }] }],
      dampStage: "ANCHOR",
      activeStrategy: "analogy_story",
      isFrameworkOverview: true,
    });
    assert.equal(turn2.recommendedInteractive, "socratic_prompt");

    const turn3 = buildCardDiversityPlan({
      turns: [
        { role: "TUTOR", blocksJson: [{ type: "explanation" }, { type: "tap_choice" }] },
        { role: "TUTOR", blocksJson: [{ type: "analogy" }, { type: "socratic_prompt" }] },
      ],
      dampStage: "MASTER",
      activeStrategy: "direct_explain",
      isFrameworkOverview: true,
    });
    assert.equal(turn3.recommendedInteractive, "quiz");

    const turn4 = buildCardDiversityPlan({
      turns: [
        { role: "TUTOR", blocksJson: [{ type: "explanation" }, { type: "tap_choice" }] },
        { role: "TUTOR", blocksJson: [{ type: "analogy" }, { type: "socratic_prompt" }] },
        { role: "TUTOR", blocksJson: [{ type: "story_card" }, { type: "quiz" }] },
      ],
      dampStage: "PROVE",
      activeStrategy: "feynman_teachback",
      isFrameworkOverview: true,
    });
    assert.equal(turn4.recommendedInteractive, "feynman_check");
  });
});
