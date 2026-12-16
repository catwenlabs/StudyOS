import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CURATED_HOT_TOPICS,
  filterAndMergeRecommendations,
  isTopicInHistory,
  isTopicOverlapping,
} from "./topic-recommendations";

describe("topic-recommendations", () => {
  it("excludes exact and case-insensitive matches from learning history", () => {
    const history = ["宏观经济学", "AI Agent"];
    assert.equal(isTopicInHistory("宏观经济学", history), true);
    assert.equal(isTopicInHistory("ai agent", history), true);
    assert.equal(isTopicInHistory("量子计算基础", history), false);
  });

  it("excludes suffix/substring overlapping topics from learning history", () => {
    const history = ["宏观经济学", "债券定价", "芯片制造"];
    assert.equal(isTopicInHistory("宏观经济学核心框架", history), true);
    assert.equal(isTopicInHistory("债券定价与收益率曲线", history), true);
    assert.equal(isTopicOverlapping("宏观经济分析", "宏观经济学"), true);
    assert.equal(isTopicInHistory("固态电池技术路线", history), false);
  });

  it("filters out history items from AI topics, deduplicates, and tops up from curated pool", () => {
    const history = ["宏观经济学", "AI Agent 架构与工作流", "债券定价"];
    const result = filterAndMergeRecommendations({
      aiTopics: [
        { topic: "宏观经济学", category: "经济" }, // in history -> drop
        { topic: "AI Agent 架构", category: "AI" }, // overlaps history -> drop
        { topic: "低空经济与无人机", category: "前沿科技" },
        { topic: "低空经济产业链", category: "前沿科技" }, // overlaps previous -> drop
        { topic: "可控核聚变原理", category: "硬科技" },
      ],
      historyTitles: history,
      targetCount: 8,
      seed: "2026-12-16:profile-1",
    });

    assert.equal(result.length, 8);
    assert.equal(result[0]?.topic, "低空经济与无人机");
    assert.equal(result[1]?.topic, "可控核聚变原理");
    for (const item of result) {
      assert.equal(
        isTopicInHistory(item.topic, history),
        false,
        `expected ${item.topic} not to overlap with history`
      );
    }
  });

  it("returns curated hot topics when AI returns empty list", () => {
    const history = CURATED_HOT_TOPICS.slice(0, 5).map((t) => t.topic);
    const result = filterAndMergeRecommendations({
      aiTopics: [],
      historyTitles: history,
      targetCount: 6,
      seed: "2026-12-16:profile-2",
    });

    assert.equal(result.length, 6);
    for (const item of result) {
      assert.equal(isTopicInHistory(item.topic, history), false);
    }
  });
});
