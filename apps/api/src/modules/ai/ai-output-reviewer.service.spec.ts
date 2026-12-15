import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ConfigService } from "@nestjs/config";
import { sanitizeMermaidCode, validateMermaidSyntax } from "@studyos/protocol";
import { AiOutputReviewerService } from "./ai-output-reviewer.service";

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string, defaultVal?: string) => overrides[key] ?? defaultVal,
  } as unknown as ConfigService;
}

describe("AiOutputReviewerService", () => {
  it("L1 removes duplicate interactive blocks and cooled-down diagrams while flagging vague prompts", () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    const draft = {
      evaluation: { score: 80, isCorrect: true },
      blocks: [
        { id: "b1", type: "diagram", title: "冗余图", mermaid: "flowchart LR\nA-->B" },
        { id: "b2", type: "socratic_prompt", question: "你理解了吗？" },
        { id: "b3", type: "quiz", questionId: "q1", questionType: "single", stem: "第二题", options: [] },
      ],
    };

    const res = reviewer.runL1Checks(draft, {
      scene: "classroom_turn",
      contextSummary: "测试课时",
      blockedCardTypes: ["diagram"],
    });

    assert.equal(res.data.blocks.length, 1);
    assert.equal((res.data.blocks[0] as { type: string }).type, "socratic_prompt");
    assert.ok(res.flags.some((f) => f.includes("diagram")));
    assert.ok(res.flags.some((f) => f.includes("空泛")));
    assert.ok(res.flags.some((f) => f.includes("多个互动卡片")));
  });

  it("L2 patches blocks on classroom_turn while strictly preserving evaluation", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    const draft = {
      evaluation: { score: 85, isCorrect: true, passedExplainCheck: true },
      blocks: [
        { id: "b1", type: "socratic_prompt", question: "你怎么看？" },
      ],
      summaryMarkdown: null,
    };

    const result = await reviewer.review(
      draft,
      { scene: "classroom_turn", contextSummary: "货币乘数" },
      async () => ({
        passed: false,
        issues: ["提问过于空泛"],
        patched: {
          evaluation: { score: 10, isCorrect: false }, // malicious/accidental mutation must be ignored!
          blocks: [
            {
              id: "b1",
              type: "socratic_prompt",
              question: "如果央行把法定准备金率从 10% 提高到 20%，银行每吸收 100 元存款最多能贷出多少？",
            },
          ],
        },
      })
    );

    assert.equal(result.reviewed, true);
    assert.equal(result.patched, true);
    assert.deepEqual(result.data.evaluation, draft.evaluation);
    assert.match(
      (result.data.blocks[0] as { question: string }).question,
      /法定准备金率/
    );
  });

  it("gracefully falls back to L1 draft when L2 times out or throws", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    const draft = {
      tutorMessage: "你之前接触过经济学吗？",
      quickChoices: ["完全零基础", "完全零基础", "读过科普书"],
    };

    const result = await reviewer.review(
      draft,
      { scene: "course_diagnose", contextSummary: "宏观经济学" },
      async () => {
        throw new Error("Request timed out");
      }
    );

    assert.equal(result.reviewed, false);
    assert.deepEqual(result.data.quickChoices, ["完全零基础", "读过科普书"]);
  });

  it("habit_distill runs L1 deduplication only and skips L2", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    let l2Called = false;

    const result = await reviewer.review(
      {
        discoveredInterests: ["篮球", "篮球", "咖啡"],
        pitfalls: ["混淆名义与实际利率"],
      },
      { scene: "habit_distill", contextSummary: "利率" },
      async () => {
        l2Called = true;
        return { passed: true };
      }
    );

    assert.equal(l2Called, false);
    assert.deepEqual(result.data.discoveredInterests, ["篮球", "咖啡"]);
  });

  it("merges partial L2 blocks in-place by id without dropping untouched content blocks", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    const draft = {
      blocks: [
        { id: "intro_1", type: "explanation", title: "引言", markdown: "这是一段完整的开场讲解。" },
        { id: "story_1", type: "story_card", character: "案例观察", narration: "一个真实案例。" },
        { id: "q_1", type: "socratic_prompt", question: "你觉得对吗？为什么？" },
      ],
    };

    const result = await reviewer.review(
      draft,
      { scene: "classroom_opening", contextSummary: "博弈论" },
      async () => ({
        passed: false,
        issues: ["打包了两个问题"],
        // L2 only returned the single patched block instead of all 3 blocks
        patched: {
          blocks: [
            { id: "q_1", type: "socratic_prompt", question: "凭直觉答：只算经济账就能预测对方行动吗？" },
          ],
        },
      })
    );

    assert.equal(result.patched, true);
    assert.equal(result.data.blocks.length, 3);
    assert.equal((result.data.blocks[0] as { id: string }).id, "intro_1");
    assert.equal((result.data.blocks[1] as { id: string }).id, "story_1");
    assert.match(
      (result.data.blocks[2] as { question: string }).question,
      /只算经济账就能预测对方行动吗/
    );
  });

  it("flags fluff syllabus titles in L1 and strips dangling overviewLinks after L2 trims fluff lessons", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    const draft = {
      objective: "理解博弈论核心决策机制",
      targetLevel: "能分析现实中的激励与博弈结构",
      lessons: [
        { key: "l1", title: "博弈论的发展简史与背景介绍", summary: "介绍一下历史。", difficulty: 1 },
        { key: "l2", title: "占优策略与囚徒困境", summary: "拆解为什么个体理性会导致集体最差结果，理解占优策略的识别方法。", difficulty: 2 },
        { key: "l3", title: "纳什均衡：谁都不愿单方面变招", summary: "通过价格战与选址博弈建立纳什均衡直觉，看懂稳定点如何形成。", difficulty: 2 },
        { key: "l4", title: "动态博弈与逆向归纳法", summary: "学会从终局倒推当下最优决策，识别可信承诺与空头威胁。", difficulty: 3 },
        { key: "l5", title: "信息不对称与信号传递", summary: "理解逆向选择、道德风险以及学历/质保等可信信号的作用机制。", difficulty: 3 },
        { key: "l6", title: "博弈论的未来趋势与前沿展望", summary: "聊聊未来的趋势。", difficulty: 2 },
      ],
      overviewLinks: [
        { from: "l1", to: "l2", type: "PREREQUISITE", label: "引入" },
        { from: "l2", to: "l3", type: "PREREQUISITE", label: "递进" },
        { from: "l3", to: "l4", type: "PREREQUISITE", label: "扩展" },
        { from: "l4", to: "l5", type: "RELATED", label: "结合" },
        { from: "l5", to: "l6", type: "RELATED", label: "延伸" },
      ],
    };

    const result = await reviewer.review(
      draft,
      { scene: "course_syllabus", contextSummary: "博弈论" },
      async () => ({
        passed: false,
        issues: ["砍掉空洞历史与展望水课，保留核心概念"],
        patched: {
          lessons: draft.lessons.slice(1, 5),
        },
      })
    );

    assert.equal(result.patched, true);
    assert.ok(result.issues.some((i) => i.includes("发展简史")));
    assert.ok(result.issues.some((i) => i.includes("未来趋势")));
    assert.equal(result.data.lessons.length, 4);
    // Dangling links referencing removed l1 and l6 must be automatically stripped by post-L1
    assert.equal(result.data.overviewLinks.length, 3);
    assert.ok(
      result.data.overviewLinks.every(
        (e) => e.from !== "l1" && e.to !== "l6"
      )
    );
  });

  it("L1 auto-sanitizes nested double quotes and hybrid dotted arrows in Mermaid diagrams", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());
    const brokenNestedQuotes = [
      "flowchart TD",
      '    A["同事开口求你"] --> B{"先掂量关系好不好?"}',
      '    B -- "只看事情本身方不方便" --> F["不方便就直接说""今天不行"""]',
    ].join("\n");
    const brokenDottedArrow = [
      "flowchart TD",
      '    C["内心不内耗<br/>关系反而更清楚"]',
      '    G["被讨厌、失去信任"]',
      '    C -.->|"两回事".- G',
    ].join("\n");

    assert.equal(validateMermaidSyntax(brokenNestedQuotes).valid, false);
    assert.equal(validateMermaidSyntax(brokenDottedArrow).valid, false);

    const fixedQuotes = sanitizeMermaidCode(brokenNestedQuotes);
    const fixedArrow = sanitizeMermaidCode(brokenDottedArrow);
    assert.match(fixedQuotes, /F\["不方便就直接说「今天不行」"\]/);
    assert.match(fixedArrow, /C -.->\|"两回事"\| G/);
    assert.equal(validateMermaidSyntax(fixedQuotes).valid, true);
    assert.equal(validateMermaidSyntax(fixedArrow).valid, true);

    const result = await reviewer.review(
      {
        blocks: [
          {
            id: "diag_1",
            type: "diagram",
            title: "决策路线",
            mermaid: brokenNestedQuotes,
          },
        ],
      },
      { scene: "classroom_turn", contextSummary: "拒绝话术" },
      async () => ({ passed: true })
    );

    assert.equal(result.patched, true);
    assert.match(
      (result.data.blocks[0] as { mermaid: string }).mermaid,
      /F\["不方便就直接说「今天不行」"\]/
    );
  });

  it("does not report patched=true when L1 only raises an advisory warning and ignores quoted dialogue question marks", async () => {
    const reviewer = new AiOutputReviewerService(makeConfig());

    // Quoted dialogue question mark inside 「...」 should not be miscounted as 2 questions
    const quotedCheck = reviewer.runL1Checks(
      {
        blocks: [
          {
            id: "q_quoted",
            type: "quiz",
            questionId: "q1",
            questionType: "single",
            stem: "周五下班前，关系不错的同事小赵说：「周六你没事吧？帮我到城东取个材料，就一趟！」你周六确实约了家人。按「新尺子」，开口回话前你脑子里该过的问题是？",
            options: [
              { id: "a", label: "选项A" },
              { id: "b", label: "选项B" },
            ],
          },
        ],
      },
      { scene: "classroom_turn", contextSummary: "拒绝话术" }
    );
    assert.equal(quotedCheck.flags.length, 0);

    // Real advisory L1 flag (vague prompt) where L2 returns passed=true must NOT set patched=true
    const unchangedResult = await reviewer.review(
      {
        blocks: [
          { id: "b1", type: "socratic_prompt", question: "你怎么看？" },
        ],
      },
      { scene: "classroom_turn", contextSummary: "测试" },
      async () => ({ passed: true })
    );
    assert.equal(unchangedResult.reviewed, true);
    assert.equal(unchangedResult.patched, false);
    assert.ok(unchangedResult.issues.some((i) => i.includes("空泛")));
  });
});
