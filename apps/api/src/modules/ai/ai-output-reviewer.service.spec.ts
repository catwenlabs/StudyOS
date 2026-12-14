import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConfigService } from "@nestjs/config";
import { AiOutputReviewerService } from "./ai-output-reviewer.service";

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  const defaults: Record<string, string> = {
    AI_REVIEW_LOG_PATH: "",
  };
  const merged = { ...defaults, ...overrides };
  return {
    get: (key: string, defaultVal?: string) =>
      key in merged ? merged[key] : defaultVal,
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

  it("persists JSONL review diffs and rotates files when exceeding max bytes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "studyos-review-log-"));
    const logPath = join(dir, "ai-review.jsonl");
    try {
      const reviewer = new AiOutputReviewerService(
        makeConfig({
          AI_REVIEW_LOG_PATH: logPath,
          AI_REVIEW_LOG_MAX_BYTES: "1024",
          AI_REVIEW_LOG_MAX_FILES: "2",
        })
      );

      for (let i = 0; i < 10; i += 1) {
        await reviewer.review(
          {
            evaluation: { score: 80, isCorrect: true },
            blocks: [
              {
                id: `b_${i}`,
                type: "socratic_prompt",
                question: `你怎么看？${"测试填充内容".repeat(20)}`,
              },
            ],
          },
          { scene: "classroom_turn", contextSummary: `轮次 ${i}` },
          async () => ({
            passed: false,
            issues: [`问题 ${i} 过于模糊`],
            patched: {
              blocks: [
                {
                  id: `b_${i}`,
                  type: "socratic_prompt",
                  question: `请举例说明场景 ${i} 中的核心差异。${"优化后内容".repeat(20)}`,
                },
              ],
            },
          })
        );
      }

      await reviewer.flushLogs();

      const activeContent = await readFile(logPath, "utf8");
      const lines = activeContent.trim().split("\n").map((l) => JSON.parse(l));
      assert.ok(lines.length >= 1);
      assert.ok(lines[0].ts);
      assert.ok(lines[0].before);
      assert.ok(lines[0].after);

      // Rotation must have created .1 and .2, while never creating .3 (maxFiles=2)
      await stat(`${logPath}.1`);
      await stat(`${logPath}.2`);
      await assert.rejects(() => stat(`${logPath}.3`));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
