import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TeachingBlockSchema } from "@studyos/protocol";
import { mergeDistilledHabit } from "./habit-merger";

describe("HabitMerger & TeachingBlock protocol", () => {
  it("merges distilled habits incrementally while strictly respecting user overrides", () => {
    const merged = mergeDistilledHabit(
      {
        preferredStrategies: ["socratic_probe"],
        interestAnchors: ["篮球"],
        pacePreference: "BALANCED",
        feedbackStyle: "ENCOURAGING",
        commonPitfalls: ["忽略边界条件"],
        summaryForUser: "旧总结",
      },
      {
        effectiveStrategies: ["analogy_story", "visual_chart"],
        discoveredInterests: ["游戏", "篮球"],
        pacePreference: "DETAILED",
        feedbackStyle: "DIRECT",
        pitfalls: ["概念混淆"],
        summaryForUser: "新总结",
      },
      {
        interestAnchors: ["乐高", "太空"],
        pacePreference: "CONCISE",
      }
    );

    assert.deepEqual(merged.interestAnchors, ["乐高", "太空"]);
    assert.equal(merged.pacePreference, "CONCISE");
    assert.equal(merged.feedbackStyle, "DIRECT");
    assert.deepEqual(merged.preferredStrategies, [
      "analogy_story",
      "visual_chart",
      "socratic_probe",
    ]);
    assert.deepEqual(merged.commonPitfalls, ["概念混淆", "忽略边界条件"]);
    assert.equal(merged.summaryForUser, "新总结");
  });

  it("validates all 9 TeachingBlock variants via Zod", () => {
    const samples = [
      { id: "1", type: "explanation", markdown: "核心概念" },
      {
        id: "2",
        type: "analogy",
        title: "类比",
        familiarDomain: "乐高",
        scenario: "拼积木",
        mappings: [{ familiar: "积木", target: "模块" }],
      },
      { id: "3", type: "formula", latex: "E = mc^2", explanation: "质能方程" },
      { id: "4", type: "chart", title: "趋势", chartType: "line", option: {} },
      {
        id: "4b",
        type: "diagram",
        title: "复式记账流向",
        mermaid: 'flowchart LR\n  A["钱包 -3000"] --> B["手机资产 +3000"]',
        caption: "一笔交易两边同时记录",
      },
      { id: "5", type: "socratic_prompt", question: "为什么？" },
      { id: "6", type: "feynman_check", prompt: "讲给我听", targetAudience: "小朋友" },
      {
        id: "6b",
        type: "feynman_check",
        prompt: "等等，你刚才说的『贴现』具体是指什么呀？",
        targetAudience: "充满好奇心的 12 岁初学者",
        round: "followup",
        jargonSpotted: ["贴现"],
        clarityTip: "试试用“明年的 100 块折算成今天值多少钱”来打比方。",
      },
      {
        id: "7",
        type: "quiz",
        questionId: "q1",
        questionType: "single",
        stem: "选哪项？",
        options: [{ id: "a", label: "选项 A" }],
      },
      { id: "8", type: "story_card", character: "小助手", narration: "从前..." },
      {
        id: "9",
        type: "tap_choice",
        questionId: "q2",
        prompt: "点一点",
        choices: [{ id: "c1", label: "选我", emoji: "🌟" }],
      },
    ];

    for (const s of samples) {
      const parsed = TeachingBlockSchema.safeParse(s);
      assert.equal(parsed.success, true, `Failed on block ${s.type}`);
    }
  });
});
