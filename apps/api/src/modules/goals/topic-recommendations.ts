import type { TopicRecommendationDto } from "@studyos/protocol";

export const CURATED_HOT_TOPICS: ReadonlyArray<TopicRecommendationDto> = [
  // AI & 前沿科技
  { topic: "AI Agent 架构与工作流", category: "前沿科技" },
  { topic: "大模型推理与 KV Cache", category: "前沿科技" },
  { topic: "MCP 协议与工具调用", category: "前沿科技" },
  { topic: "具身智能与人形机器人", category: "前沿科技" },
  { topic: "RAG 检索增强生成", category: "前沿科技" },
  { topic: "多模态大模型原理", category: "前沿科技" },
  { topic: "量子计算基础", category: "前沿科技" },
  { topic: "低空经济与 eVTOL", category: "前沿科技" },

  // 芯片、能源与硬科技
  { topic: "先进制程与光刻机原理", category: "硬科技" },
  { topic: "GPU 算力与 HBM 显存", category: "硬科技" },
  { topic: "固态电池技术路线", category: "硬科技" },
  { topic: "可控核聚变原理", category: "硬科技" },
  { topic: "脑机接口与神经解码", category: "硬科技" },
  { topic: "卫星互联网与低轨通信", category: "硬科技" },

  // 经济与金融
  { topic: "美联储政策与资产定价", category: "经济金融" },
  { topic: "稳定币与跨境支付", category: "经济金融" },
  { topic: "债券定价与收益率曲线", category: "经济金融" },
  { topic: "地缘政治与全球供应链", category: "经济金融" },
  { topic: "量化交易策略基础", category: "经济金融" },
  { topic: "宏观经济学核心框架", category: "经济金融" },
  { topic: "自由现金流与企业估值", category: "经济金融" },

  // 商业、心理与系统思维
  { topic: "博弈论与激励设计", category: "思维模型" },
  { topic: "双边平台与网络效应", category: "商业策略" },
  { topic: "行为经济学与认知偏差", category: "思维模型" },
  { topic: "系统动力学与反馈回路", category: "思维模型" },
  { topic: "复杂性与涌现现象", category: "思维模型" },

  // 生命科学与健康
  { topic: "GLP-1 与代谢调控机制", category: "生命科学" },
  { topic: "睡眠科学与昼夜节律", category: "生命科学" },
  { topic: "衰老生物学与细胞自噬", category: "生命科学" },
  { topic: "表观遗传学基础", category: "生命科学" },

  // 计算机与工程
  { topic: "分布式一致性与 Raft", category: "计算机" },
  { topic: "现代密码学与零知识证明", category: "计算机" },
  { topic: "数据库存储引擎与索引", category: "计算机" },
];

const GENERIC_TOPIC_SUFFIXES =
  /(基础|入门|原理|核心|框架|指南|实战|课程|学习|概论|详解|科普|机制|架构|技术|系统|方法|策略|分析|模型|概念|综述|与|和|及|的|之)/g;

export function normalizeTopicKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s\-_/·•—:：,，.。、()（）[\]【】《》"'`!?！？]+/g, "")
    .trim();
}

export function stripGenericTopicWords(normalized: string): string {
  const stripped = normalized.replace(GENERIC_TOPIC_SUFFIXES, "");
  return stripped.length >= 2 ? stripped : normalized;
}

function buildBigrams(text: string): Set<string> {
  const grams = new Set<string>();
  if (text.length < 2) {
    if (text.length === 1) grams.add(text);
    return grams;
  }
  for (let i = 0; i < text.length - 1; i += 1) {
    grams.add(text.slice(i, i + 2));
  }
  return grams;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const gramsA = buildBigrams(a);
  const gramsB = buildBigrams(b);
  let overlap = 0;
  for (const gram of gramsA) {
    if (gramsB.has(gram)) overlap += 1;
  }
  return (2 * overlap) / (gramsA.size + gramsB.size);
}

function longestCommonSubstringLength(a: string, b: string): number {
  if (!a || !b) return 0;
  let maxLen = 0;
  const prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = 0;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j]!;
      if (a[i - 1] === b[j - 1]) {
        const next = diag + 1;
        prev[j] = next;
        if (next > maxLen) maxLen = next;
      } else {
        prev[j] = 0;
      }
      diag = temp;
    }
  }
  return maxLen;
}

export function isTopicOverlapping(candidate: string, existing: string): boolean {
  const normA = normalizeTopicKey(candidate);
  const normB = normalizeTopicKey(existing);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const coreA = stripGenericTopicWords(normA);
  const coreB = stripGenericTopicWords(normB);
  if (coreA === coreB) return true;

  const minLen = Math.min(coreA.length, coreB.length);
  if (minLen >= 2 && (coreA.includes(coreB) || coreB.includes(coreA))) {
    return true;
  }

  if (coreA.length >= 4 && coreB.length >= 4) {
    if (
      longestCommonSubstringLength(coreA, coreB) >= 4 ||
      diceSimilarity(coreA, coreB) >= 0.6
    ) {
      return true;
    }
  }

  return false;
}

export function isTopicInHistory(
  candidate: string,
  historyTitles: readonly string[]
): boolean {
  return historyTitles.some((title) => isTopicOverlapping(candidate, title));
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffleWithSeed<T>(items: readonly T[], seed: string): T[] {
  const result = [...items];
  let state = hashSeed(seed) || 1;
  for (let i = result.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return result;
}

export function sanitizeTopicLabel(raw: string): string | null {
  const cleaned = raw
    .replace(/^[\d一二三四五六七八九十]+[.、)\s-]+/, "")
    .replace(/^["'「」『』《》【】]+|["'「」『』《》【】]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 2 || cleaned.length > 26) {
    return null;
  }
  return cleaned;
}

export function filterAndMergeRecommendations(input: {
  aiTopics: ReadonlyArray<TopicRecommendationDto>;
  historyTitles: readonly string[];
  targetCount?: number;
  seed?: string;
}): TopicRecommendationDto[] {
  const targetCount = input.targetCount ?? 8;
  const accepted: TopicRecommendationDto[] = [];

  const tryAdd = (item: TopicRecommendationDto) => {
    if (accepted.length >= targetCount) return;
    const topic = sanitizeTopicLabel(item.topic);
    if (!topic) return;
    if (isTopicInHistory(topic, input.historyTitles)) return;
    if (accepted.some((existing) => isTopicOverlapping(topic, existing.topic))) {
      return;
    }
    accepted.push({
      topic,
      ...(item.category?.trim() ? { category: item.category.trim().slice(0, 16) } : {}),
      ...(item.reason?.trim() ? { reason: item.reason.trim().slice(0, 48) } : {}),
    });
  };

  for (const item of input.aiTopics) {
    tryAdd(item);
  }

  if (accepted.length < targetCount) {
    const seed = input.seed ?? new Date().toISOString().slice(0, 10);
    const shuffledCurated = shuffleWithSeed(CURATED_HOT_TOPICS, seed);
    for (const item of shuffledCurated) {
      tryAdd(item);
      if (accepted.length >= targetCount) break;
    }
  }

  return accepted;
}
