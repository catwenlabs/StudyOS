import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assessAnimationSuitability,
  buildCardDiversityPlan,
} from "./card-diversity";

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

  it("auto-detects animation-suitable concepts and picks the matching mode", () => {
    const attn = assessAnimationSuitability(
      "Transformer 自注意力机制",
      "理解 Query、Key、Value 如何动态分配上下文权重"
    );
    assert.equal(attn.recommended, true);
    assert.equal(attn.suggestedMode, "weight_arcs");

    const backprop = assessAnimationSuitability(
      "反向传播与梯度下降",
      "误差如何逐层回传并更新网络参数"
    );
    assert.equal(backprop.recommended, true);
    assert.equal(backprop.suggestedMode, "flow_steps");

    const plainFact = assessAnimationSuitability(
      "合同法的适用范围",
      "了解常见合同分类与基本定义"
    );
    assert.equal(plainFact.recommended, false);
    assert.equal(plainFact.suggestedMode, null);
  });

  it("promotes animation for suitable concepts and allows explicit user override past cooldown", () => {
    const autoPlan = buildCardDiversityPlan({
      turns: [],
      dampStage: "ANCHOR",
      activeStrategy: "direct_explain",
      isFrameworkOverview: true,
      nodeTitle: "Self-Attention 注意力机制",
      nodeSummary: "通过 Q/K/V 计算上下文相关性权重",
    });
    assert.equal(autoPlan.animationSuitability.recommended, true);
    assert.ok(autoPlan.recommendedContent.includes("animation"));

    const cooledPlan = buildCardDiversityPlan({
      turns: [
        { role: "TUTOR", blocksJson: [{ type: "animation" }, { type: "quiz" }] },
      ],
      dampStage: "MASTER",
      activeStrategy: "direct_explain",
      isFrameworkOverview: true,
      nodeTitle: "Self-Attention 注意力机制",
    });
    assert.ok(cooledPlan.cooldownTypes.includes("animation"));

    const overridePlan = buildCardDiversityPlan({
      turns: [
        { role: "TUTOR", blocksJson: [{ type: "animation" }, { type: "quiz" }] },
      ],
      dampStage: "MASTER",
      activeStrategy: "direct_explain",
      isFrameworkOverview: true,
      nodeTitle: "Self-Attention 注意力机制",
      learnerMessage: "这里比较抽象，请用分步交互动画直观演示一下它的运作过程。",
    });
    assert.equal(overridePlan.explicitAnimationRequested, true);
    assert.ok(!overridePlan.cooldownTypes.includes("animation"));
    assert.equal(overridePlan.recommendedContent[0], "animation");
  });
});
