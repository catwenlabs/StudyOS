import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDiscussionContextPrompt } from "./discussion-context";

describe("buildDiscussionContextPrompt", () => {
  it("includes course metadata, classroom questions, verbatim learner answers, and mistakes", () => {
    const prompt = buildDiscussionContextPrompt({
      goal: {
        title: "宏观经济学入门",
        objective: "理解货币政策与通胀传导机制",
        targetLevel: "能读懂央行利率决议",
        diagnosticContext: "软件工程师，对金融新闻感兴趣",
      },
      node: {
        title: "货币乘数与存款创造",
        summary: "准备金率如何决定银行体系的信用扩张倍数",
        masteryScore: 76,
        status: "MASTERED",
        prerequisites: ["基础货币"],
        nextNodes: ["公开市场操作"],
      },
      learner: {
        identity: "软件工程师",
        backgroundBio: "做后端开发",
        interestAnchors: ["分布式系统", "咖啡店"],
        pacePreference: "BALANCED",
        feedbackStyle: "DIRECT",
      },
      summaryMarkdown: "本节掌握了存款准备金率与货币乘数的倒数关系。",
      turns: [
        {
          turnIndex: 1,
          role: "TUTOR",
          rawText: null,
          dampStage: "ANCHOR",
          blocks: [
            {
              id: "b1",
              type: "quiz",
              questionId: "q1",
              questionType: "single",
              stem: "若法定准备金率从 10% 提高到 20%，理论货币乘数变为多少？",
              options: [
                { id: "a", label: "5" },
                { id: "b", label: "10" },
              ],
            },
          ],
        },
        {
          turnIndex: 2,
          role: "LEARNER",
          rawText: "我猜是 10，因为准备金翻倍了",
          dampStage: "ANCHOR",
          blocks: [],
        },
      ],
      evidences: [
        {
          dimension: "APPLY",
          score: 55,
          misconceptionTag: "把乘数与准备金率当成正比",
        },
      ],
      mistakes: [
        {
          id: "m1",
          question: "准备金率提高到 20% 后乘数是多少？",
          learnerAnswer: "我猜是 10，因为准备金翻倍了",
          misconceptionTag: "把乘数与准备金率当成正比",
          correctionHint: "货币乘数约等于 1 / 准备金率，两者呈反比。",
          createdAt: "2026-12-24T00:00:00.000Z",
        },
      ],
      flashcards: [
        {
          id: "f1",
          front: "货币乘数公式是什么？",
          back: "理论货币乘数 = 1 / 法定存款准备金率",
          difficulty: "medium",
        },
      ],
    });

    assert.match(prompt, /宏观经济学入门/);
    assert.match(prompt, /货币乘数与存款创造/);
    assert.match(prompt, /若法定准备金率从 10% 提高到 20%/);
    assert.match(prompt, /我猜是 10，因为准备金翻倍了/);
    assert.match(prompt, /把乘数与准备金率当成正比/);
    assert.match(prompt, /软件工程师/);
    assert.match(prompt, /分布式系统/);
  });
});
