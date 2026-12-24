import type {
  FlashcardDto,
  MistakeRecordDto,
  TeachingBlock,
} from "@studyos/protocol";

export interface DiscussionContextTurn {
  turnIndex: number;
  role: "TUTOR" | "LEARNER" | "SYSTEM";
  rawText: string | null;
  blocks: TeachingBlock[];
  dampStage: string | null;
}

export interface DiscussionContextEvidence {
  dimension: string;
  score: number;
  misconceptionTag: string | null;
}

export interface DiscussionContextInput {
  goal: {
    title: string;
    objective: string;
    targetLevel: string;
    diagnosticContext: string | null;
  };
  node: {
    title: string;
    summary: string;
    masteryScore: number;
    status: string;
    prerequisites: string[];
    nextNodes: string[];
  };
  learner: {
    identity: string | null;
    backgroundBio: string | null;
    interestAnchors: string[];
    pacePreference: string;
    feedbackStyle: string;
  };
  summaryMarkdown: string | null;
  turns: DiscussionContextTurn[];
  evidences: DiscussionContextEvidence[];
  mistakes: MistakeRecordDto[];
  flashcards: FlashcardDto[];
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen)}…`;
}

function summarizeBlock(block: TeachingBlock, compact: boolean): string {
  const limit = compact ? 140 : 420;
  switch (block.type) {
    case "explanation":
      return `[讲解${block.title ? `·${block.title}` : ""}] ${truncateText(block.markdown, limit)}`;
    case "analogy":
      return `[类比·${block.title || block.familiarDomain}] ${truncateText(block.scenario, limit)}`;
    case "formula":
      return `[公式] ${block.latex} — ${truncateText(block.explanation, limit)}`;
    case "diagram":
      return `[图示·${block.title}] ${truncateText(block.caption || "结构示意图", 120)}`;
    case "chart":
      return `[图表·${block.title}]`;
    case "story_card":
      return `[情景·${block.character}] ${truncateText(block.narration, limit)}`;
    case "socratic_prompt":
      return `[课堂追问] ${block.question}`;
    case "feynman_check":
      return `[费曼讲解题(对象:${block.targetAudience})] ${block.prompt}`;
    case "quiz": {
      const opts =
        block.options && block.options.length > 0
          ? ` 选项: ${block.options.map((o) => o.label).join(" / ")}`
          : "";
      return `[课堂测验题] ${block.stem}${opts}`;
    }
    case "tap_choice": {
      const choices = block.choices.map((c) => c.label).join(" / ");
      return `[选择题] ${block.prompt} 选项: ${choices}`;
    }
    default:
      return "";
  }
}

export function buildDiscussionContextPrompt(
  input: DiscussionContextInput
): string {
  const { goal, node, learner, turns, evidences, mistakes, flashcards } = input;

  const lines: string[] = [
    "你是 StudyOS 的课后自由答疑助教。学习者刚刚学完本节微课，可能有些概念学得比较仓促或还有疑问，现在进入「课后讨论」环节自由提问。",
    "",
    "## 你的回答原则",
    "1. 直接、清晰、耐心地解答学习者的问题，不要强行推进新课、不要反客为主布置测验，除非对方主动要求你出题。",
    "2. 紧扣下方提供的「课堂完整记录、题目与学习者的原始作答」：当学习者问到某道题、某个概念或自己之前的回答时，主动引用他当时的原话与课堂讲解进行对比和纠偏。",
    "3. 优先结合学习者的职业背景和兴趣锚点来打比方，把抽象概念讲透，避免空泛套话。",
    "4. 支持使用 Markdown、列表、代码块和 LaTeX 公式（行内 `$...$`，块级 `$$...$$`）清晰排版；回答篇幅适中、重点突出，结尾最多给 1 句轻量的延伸提示。",
    "",
    "## 学习者画像",
    `- 身份/背景：${learner.identity || "未指定"}${learner.backgroundBio ? `（${learner.backgroundBio}）` : ""}`,
    `- 兴趣锚点：${learner.interestAnchors.length > 0 ? learner.interestAnchors.join("、") : "暂无"}`,
    `- 讲解节奏：${learner.pacePreference}；反馈风格：${learner.feedbackStyle}`,
    "",
    "## 课程与本节定位",
    `- 课程主题：${goal.title}`,
    `- 课程目标：${goal.objective}`,
    `- 预期水平：${goal.targetLevel}`,
  ];

  if (goal.diagnosticContext) {
    lines.push(`- 课前摸底背景：${truncateText(goal.diagnosticContext, 300)}`);
  }

  lines.push(
    `- 当前课节：${node.title}（掌握度 ${node.masteryScore}%，状态 ${node.status}）`,
    `- 本节概要：${node.summary}`
  );

  if (node.prerequisites.length > 0) {
    lines.push(`- 前置知识：${node.prerequisites.join("、")}`);
  }
  if (node.nextNodes.length > 0) {
    lines.push(`- 后续课节：${node.nextNodes.join("、")}`);
  }

  if (input.summaryMarkdown) {
    lines.push("", "## 本节结课总结", truncateText(input.summaryMarkdown, 600));
  }

  if (mistakes.length > 0) {
    lines.push("", "## 本节错题与易错点");
    for (const [idx, m] of mistakes.entries()) {
      lines.push(
        `${idx + 1}. 题目：${m.question}`,
        `   - 学习者当时作答：${m.learnerAnswer}`,
        `   - 纠偏提示：${m.correctionHint}${m.misconceptionTag ? `（卡点标签：${m.misconceptionTag}）` : ""}`
      );
    }
  }

  const weakEvidences = evidences.filter(
    (e) => e.score < 75 || Boolean(e.misconceptionTag)
  );
  if (weakEvidences.length > 0) {
    lines.push("", "## 课堂评估薄弱信号");
    for (const ev of weakEvidences.slice(-6)) {
      lines.push(
        `- 维度 ${ev.dimension}：得分 ${ev.score}${ev.misconceptionTag ? `，暴露卡点「${ev.misconceptionTag}」` : ""}`
      );
    }
  }

  if (flashcards.length > 0) {
    lines.push("", "## 本节核心闪卡要点");
    for (const card of flashcards.slice(0, 6)) {
      lines.push(`- Q: ${card.front} | A: ${truncateText(card.back, 160)}`);
    }
  }

  if (turns.length > 0) {
    lines.push("", "## 本节课堂完整对话（含课堂提问与学习者原始回答）");
    const compactThreshold = Math.max(0, turns.length - 12);
    for (const [idx, turn] of turns.entries()) {
      const compact = turns.length > 20 && idx < compactThreshold;
      if (turn.role === "LEARNER") {
        lines.push(
          `[学习者回答 #${turn.turnIndex}]: ${turn.rawText?.trim() || "（无文本）"}`
        );
      } else if (turn.role === "TUTOR") {
        const blockTexts = turn.blocks
          .map((b) => summarizeBlock(b, compact))
          .filter(Boolean);
        const body =
          blockTexts.length > 0
            ? blockTexts.join("\n  ")
            : truncateText(turn.rawText || "", compact ? 140 : 400);
        if (body) {
          lines.push(
            `[AI 导师 #${turn.turnIndex}${turn.dampStage ? `/${turn.dampStage}` : ""}]:\n  ${body}`
          );
        }
      }
    }
  }

  return lines.join("\n");
}
