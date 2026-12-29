import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { sanitizeMermaidCode, validateMermaidSyntax } from "@studyos/protocol";

export type ReviewScene =
  | "classroom_opening"
  | "classroom_turn"
  | "course_diagnose"
  | "course_syllabus"
  | "node_expand"
  | "habit_distill";

export interface ReviewContext {
  scene: ReviewScene;
  /** Compact summary of the topic, learner stage, or recent turn so the reviewer can judge relevance. */
  contextSummary: string;
  /** Card types already overused / in cooldown for classroom turns. */
  blockedCardTypes?: string[];
  /** Card types preferred for balanced variety in this classroom turn. */
  preferredCardTypes?: string[];
  /** Whether the learner explicitly asked for a diagram or quiz on this turn. */
  explicitDiagramRequested?: boolean;
  /** Whether the learner explicitly asked for an interactive animation on this turn. */
  explicitAnimationRequested?: boolean;
  /** Optional parent node title for node_expand duplicate check. */
  parentTitle?: string;
}

export interface L2ReviewInvoker {
  (input: {
    systemPrompt: string;
    userPrompt: string;
    timeoutMs: number;
  }): Promise<{
    passed?: boolean;
    issues?: string[];
    patched?: Record<string, unknown> | null;
  }>;
}

export interface L1CheckResult<T> {
  data: T;
  flags: string[];
}

const INTERACTIVE_BLOCK_TYPES = new Set([
  "socratic_prompt",
  "feynman_check",
  "quiz",
  "tap_choice",
]);

const VAGUE_QUESTION_PATTERNS = [
  /^(你)?(理解|明白|懂|听懂|清楚)了吗[？?。！!]*$/,
  /^(对这个|关于这个|对此)?你怎么看[？?。！!]*$/,
  /^(有|还有)(什么|哪些)?(问题|疑问|不懂的)(吗)?[？?。！!]*$/,
  /^(能|可以)?(说说|讲讲|谈谈)你的(想法|感受|理解)(吗)?[？?。！!]*$/,
];

const FLUFF_SYLLABUS_TITLE_RE =
  /(发展简?史|历史沿革|起源与发展|前景与?展望|未来趋势|前沿演进|前沿展望|生态与工具|工具盘点|行业概况|概述与背景|背景介绍|总结与反思|综合实战演练|入门导论)/;

const L2_SCENES = new Set<ReviewScene>([
  "classroom_opening",
  "classroom_turn",
  "course_diagnose",
  "course_syllabus",
  "node_expand",
]);

function countQuestionMarks(text: string): number {
  // Ignore question marks inside quoted speech/scenarios so a single real question
  // quoting someone's dialogue (e.g. 「周六你没事吧？」...该问什么？) isn't misflagged.
  const withoutQuotes = text
    .replace(/「[^」]*」/g, "")
    .replace(/“[^”]*”/g, "")
    .replace(/"[^"]*"/g, "");
  return (withoutQuotes.match(/[？?]/g) ?? []).length;
}

function getInteractivePromptText(block: Record<string, unknown>): string {
  const type = String(block.type ?? "");
  if (type === "socratic_prompt") return String(block.question ?? "");
  if (type === "feynman_check") return String(block.prompt ?? "");
  if (type === "quiz") return String(block.stem ?? "");
  if (type === "tap_choice") return String(block.prompt ?? "");
  return "";
}

@Injectable()
export class AiOutputReviewerService {
  private readonly logger = new Logger(AiOutputReviewerService.name);

  constructor(private readonly config: ConfigService) {}

  isEnabled(): boolean {
    const raw = this.config.get<string>("AI_REVIEW_ENABLED", "true");
    return raw.trim().toLowerCase() !== "false";
  }

  getTimeoutMs(): number {
    const raw = Number(this.config.get<string>("AI_REVIEW_TIMEOUT_MS", "5000"));
    if (!Number.isFinite(raw) || raw < 1000) return 5000;
    return Math.min(raw, 15000);
  }

  /**
   * Level 1 (zero-latency deterministic checks): cleans structural issues
   * and produces concrete review flags for Level 2.
   */
  runL1Checks<T>(draft: T, ctx: ReviewContext): L1CheckResult<T> {
    if (!draft || typeof draft !== "object") {
      return { data: draft, flags: [] };
    }

    const flags: string[] = [];

    if (ctx.scene === "classroom_opening" || ctx.scene === "classroom_turn") {
      const copy = { ...(draft as Record<string, unknown>) };
      const rawBlocks = Array.isArray(copy.blocks) ? copy.blocks : [];
      const cleanedBlocks: Record<string, unknown>[] = [];
      let interactiveSeen = false;
      const blockedSet = new Set(ctx.blockedCardTypes ?? []);

      for (const item of rawBlocks) {
        if (!item || typeof item !== "object") continue;
        const blk = { ...(item as Record<string, unknown>) };
        const type = String(blk.type ?? "");

        // Enforce single interactive block per turn
        if (INTERACTIVE_BLOCK_TYPES.has(type)) {
          if (interactiveSeen) {
            flags.push(`本轮包含多个互动卡片，已裁剪多余的 ${type}`);
            continue;
          }
          interactiveSeen = true;

          const promptText = getInteractivePromptText(blk).trim();
          if (
            !promptText ||
            VAGUE_QUESTION_PATTERNS.some((re) => re.test(promptText))
          ) {
            flags.push(
              `互动卡片(${type})提问过于空泛（"${promptText.slice(0, 30)}"），需改为具体、有情境的明确问题`
            );
          } else if (countQuestionMarks(promptText) >= 2 && promptText.length > 45) {
            flags.push(
              `互动卡片(${type})疑似打包了多个问题（含 ${countQuestionMarks(promptText)} 个问号），请聚焦为 1 个核心问题`
            );
          }

          if (type === "quiz") {
            const opts = Array.isArray(blk.options) ? blk.options : [];
            if (blk.questionType !== "short_answer" && opts.length < 2) {
              flags.push("quiz 选择题选项少于 2 个，需补全互斥选项");
            }
          } else if (type === "tap_choice") {
            const choices = Array.isArray(blk.choices) ? blk.choices : [];
            if (choices.length < 2) {
              flags.push("tap_choice 选项少于 2 个，需补全 2-4 个清晰选项");
            }
          }
        }

        // Enforce diagram cooldown / over-frequency guard unless explicitly requested
        if (
          type === "diagram" &&
          !ctx.explicitDiagramRequested &&
          blockedSet.has("diagram")
        ) {
          flags.push("diagram 处于冷却期/频次过高，已自动移除冗余流程图");
          continue;
        }

        if (type === "diagram") {
          if (Array.isArray(blk.nodes) && blk.nodes.length > 0) {
            const seenIds = new Set<string>();
            const cleanedNodes: Record<string, unknown>[] = [];
            for (const rawNode of blk.nodes) {
              if (!rawNode || typeof rawNode !== "object") continue;
              const n = rawNode as Record<string, unknown>;
              const id = String(n.id ?? "").trim();
              const label = String(n.label ?? n.title ?? n.text ?? "").trim();
              if (!id || !label || seenIds.has(id)) continue;
              seenIds.add(id);
              cleanedNodes.push({ ...n, id, label });
            }
            const rawEdges = Array.isArray(blk.edges) ? blk.edges : [];
            const cleanedEdges: Record<string, unknown>[] = [];
            let droppedEdges = 0;
            for (const rawEdge of rawEdges) {
              if (!rawEdge || typeof rawEdge !== "object") continue;
              const e = rawEdge as Record<string, unknown>;
              const from = String(e.from ?? e.source ?? "").trim();
              const to = String(e.to ?? e.target ?? "").trim();
              if (!from || !to || !seenIds.has(from) || !seenIds.has(to)) {
                droppedEdges += 1;
                continue;
              }
              cleanedEdges.push({ ...e, from, to });
            }
            if (cleanedNodes.length !== blk.nodes.length || droppedEdges > 0) {
              blk.nodes = cleanedNodes;
              blk.edges = cleanedEdges;
              flags.push("diagram 已自动清理重复节点或无效悬空连线");
            }
            if (cleanedNodes.length < 2) {
              flags.push("diagram 结构化节点少于 2 个，缺乏图解信息量");
            }
          } else {
            const rawCode = String(blk.mermaid ?? "").trim();
            const sanitized = sanitizeMermaidCode(rawCode);
            if (sanitized !== rawCode) {
              blk.mermaid = sanitized;
              flags.push("diagram 的 mermaid 语法已自动修复（引号/箭头格式）");
            }
            const validation = validateMermaidSyntax(sanitized);
            if (!validation.valid) {
              for (const err of validation.errors) {
                flags.push(`diagram 语法校验失败：${err}`);
              }
            }
          }
        }

        // Enforce animation cooldown / over-frequency guard unless explicitly requested
        if (
          type === "animation" &&
          !ctx.explicitAnimationRequested &&
          blockedSet.has("animation")
        ) {
          flags.push("animation 处于冷却期/频次过高，已自动移除冗余动画卡片");
          continue;
        }

        if (type === "animation") {
          const mode = String(blk.mode ?? "");
          if (mode === "weight_arcs") {
            const items = Array.isArray(blk.items) ? blk.items : [];
            const scenarios = Array.isArray(blk.scenarios) ? blk.scenarios : [];
            if (items.length < 2 || scenarios.length < 1) {
              flags.push("animation(weight_arcs) 缺少有效的 items 或 scenarios");
            }
          } else if (mode === "flow_steps") {
            const nodes = Array.isArray(blk.nodes) ? blk.nodes : [];
            const steps = Array.isArray(blk.steps) ? blk.steps : [];
            if (nodes.length < 2 || steps.length < 2) {
              flags.push("animation(flow_steps) 至少需要 2 个节点与 2 个演化步骤");
            }
          } else {
            flags.push("animation 缺少合法的 mode（仅支持 weight_arcs 或 flow_steps）");
          }
        }

        if (type === "analogy") {
          const mappings = Array.isArray(blk.mappings) ? blk.mappings : [];
          if (mappings.length === 0) {
            flags.push("analogy 卡片缺少 mappings 对应关系");
          }
        }

        if (type === "chart") {
          if (!blk.option || typeof blk.option !== "object" || Array.isArray(blk.option)) {
            flags.push("chart 卡片缺少合法的 ECharts option 对象");
          }
        }

        cleanedBlocks.push(blk);
      }

      if (cleanedBlocks.length > 0) {
        copy.blocks = cleanedBlocks;
      }
      return { data: copy as T, flags };
    }

    if (ctx.scene === "course_diagnose") {
      const copy = { ...(draft as Record<string, unknown>) };
      if (Array.isArray(copy.quickChoices)) {
        const deduped = Array.from(
          new Set(
            copy.quickChoices
              .map((c) => String(c ?? "").trim())
              .filter(Boolean)
          )
        ).slice(0, 4);
        copy.quickChoices = deduped;
        if (!copy.readyToDesign && deduped.length < 2) {
          flags.push("课前摸底快捷选项不足 2 个");
        }
      }
      return { data: copy as T, flags };
    }

    if (ctx.scene === "course_syllabus") {
      const copy = { ...(draft as Record<string, unknown>) };
      if (Array.isArray(copy.lessons)) {
        const seenTitles = new Set<string>();
        const dedupedLessons = [];
        for (const l of copy.lessons) {
          if (!l || typeof l !== "object") continue;
          const rec = l as Record<string, unknown>;
          const title = String(rec.title ?? "").trim();
          const summary = String(rec.summary ?? "").trim();
          if (!title || seenTitles.has(title)) {
            flags.push(`课程大纲存在重复或空标题：${title || "(空)"}`);
            continue;
          }
          if (FLUFF_SYLLABUS_TITLE_RE.test(title)) {
            flags.push(
              `章节「${title}」疑似空洞/模板凑数课，请替换为该主题真正不可替代的核心概念课或直接精简`
            );
          }
          if (summary.length < 25) {
            flags.push(`章节「${title}」简介过短空泛，需写清具体核心概念与解决的问题`);
          }
          seenTitles.add(title);
          dedupedLessons.push(l);
        }
        copy.lessons = dedupedLessons;

        // Clean any dangling overviewLinks referencing removed keys
        if (Array.isArray(copy.overviewLinks)) {
          const validKeys = new Set(
            dedupedLessons
              .map((l) => String((l as Record<string, unknown>).key ?? "").trim())
              .filter(Boolean)
          );
          if (validKeys.size > 0) {
            copy.overviewLinks = (copy.overviewLinks as Record<string, unknown>[]).filter(
              (link) => {
                if (!link || typeof link !== "object") return false;
                const from = String(link.from ?? "").trim();
                const to = String(link.to ?? "").trim();
                return validKeys.has(from) && validKeys.has(to) && from !== to;
              }
            );
          }
        }
      }
      return { data: copy as T, flags };
    }

    if (ctx.scene === "node_expand") {
      const copy = { ...(draft as Record<string, unknown>) };
      if (Array.isArray(copy.nodes)) {
        const parentNorm = (ctx.parentTitle ?? "").trim().toLowerCase();
        const seen = new Set<string>();
        copy.nodes = copy.nodes.filter((n) => {
          if (!n || typeof n !== "object") return false;
          const title = String((n as Record<string, unknown>).title ?? "").trim();
          const norm = title.toLowerCase();
          if (!title || seen.has(norm)) return false;
          if (parentNorm && norm === parentNorm) {
            flags.push(`细化子章节与父章节同名：${title}`);
            return false;
          }
          seen.add(norm);
          return true;
        });
      }
      return { data: copy as T, flags };
    }

    if (ctx.scene === "habit_distill") {
      const copy = { ...(draft as Record<string, unknown>) };
      for (const field of ["effectiveStrategies", "discoveredInterests", "pitfalls"]) {
        if (Array.isArray(copy[field])) {
          copy[field] = Array.from(
            new Set(
              (copy[field] as unknown[])
                .map((x) => String(x ?? "").trim())
                .filter(Boolean)
            )
          ).slice(0, 8);
        }
      }
      return { data: copy as T, flags };
    }

    return { data: draft, flags };
  }

  /**
   * Unified L1 + L2 review-and-patch pipeline.
   * Never throws: on any L2 error or timeout, safely returns the L1-cleaned draft.
   */
  async review<T>(
    draft: T,
    ctx: ReviewContext,
    invokeL2?: L2ReviewInvoker
  ): Promise<{ data: T; reviewed: boolean; patched: boolean; issues: string[] }> {
    const l1 = this.runL1Checks(draft, ctx);
    const l1Modified = this.hasSnapshotChanged(draft, l1.data, ctx.scene);

    if (!this.isEnabled() || !invokeL2 || !L2_SCENES.has(ctx.scene)) {
      if (l1Modified) {
        this.logReviewDiff({
          scene: ctx.scene,
          context: ctx.contextSummary,
          stage: "L1",
          latencyMs: 0,
          issues: l1.flags.length > 0 ? l1.flags : ["L1 规则自动规范化"],
          before: draft,
          after: l1.data,
        });
      }
      return {
        data: l1.data,
        reviewed: false,
        patched: l1Modified,
        issues: l1.flags,
      };
    }

    const start = Date.now();
    // Syllabus runs only once per course and may rewrite multiple lessons, so allow a slightly higher timeout budget
    const baseTimeout = this.getTimeoutMs();
    const timeoutMs =
      ctx.scene === "course_syllabus"
        ? Math.max(baseTimeout, 10000)
        : baseTimeout;

    try {
      const { systemPrompt, userPrompt } = this.buildL2Prompt(
        l1.data,
        ctx,
        l1.flags
      );
      const verdict = await invokeL2({
        systemPrompt,
        userPrompt,
        timeoutMs,
      });

      const latencyMs = Date.now() - start;
      const issues = Array.isArray(verdict?.issues)
        ? verdict.issues.map((s) => String(s)).filter(Boolean)
        : [];

      if (verdict?.passed !== false || !verdict.patched || typeof verdict.patched !== "object") {
        if (l1Modified) {
          this.logReviewDiff({
            scene: ctx.scene,
            context: ctx.contextSummary,
            stage: "L1",
            latencyMs,
            issues: l1.flags.length > 0 ? l1.flags : ["L1 规则自动规范化"],
            before: draft,
            after: l1.data,
          });
        } else {
          this.logger.log(
            `[AI-Review] scene=${ctx.scene} passed=true patched=false latencyMs=${latencyMs}${
              l1.flags.length > 0 ? ` l1Warnings=${l1.flags.length}` : ""
            }`
          );
        }
        return {
          data: l1.data,
          reviewed: true,
          patched: l1Modified,
          issues: [...l1.flags, ...issues],
        };
      }

      const merged = this.mergePatchedOutput(l1.data, verdict.patched, ctx);
      const postL1 = this.runL1Checks(merged, ctx);
      const finalChanged = this.hasSnapshotChanged(draft, postL1.data, ctx.scene);
      const allIssues = [...l1.flags, ...issues];

      if (finalChanged) {
        this.logReviewDiff({
          scene: ctx.scene,
          context: ctx.contextSummary,
          stage: l1Modified ? "L1+L2" : "L2",
          latencyMs,
          issues: allIssues,
          before: draft,
          after: postL1.data,
        });
      } else {
        this.logger.log(
          `[AI-Review] scene=${ctx.scene} passed=true patched=false latencyMs=${latencyMs} note=l2_noop`
        );
      }

      return {
        data: postL1.data,
        reviewed: true,
        patched: finalChanged,
        issues: allIssues,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      this.logger.warn(
        `[AI-Review] scene=${ctx.scene} fallback_to_draft latencyMs=${latencyMs} reason=${
          err instanceof Error ? err.message : String(err)
        }`
      );
      if (l1Modified) {
        this.logReviewDiff({
          scene: ctx.scene,
          context: ctx.contextSummary,
          stage: "L1",
          latencyMs,
          issues: l1.flags.length > 0 ? l1.flags : ["L1 规则自动规范化"],
          before: draft,
          after: l1.data,
        });
      }
      return {
        data: l1.data,
        reviewed: false,
        patched: l1Modified,
        issues: l1.flags,
      };
    }
  }

  private extractReviewSnapshot(data: unknown, scene: ReviewScene): unknown {
    if (!data || typeof data !== "object") return data;
    const obj = data as Record<string, unknown>;
    if (scene === "classroom_turn" || scene === "classroom_opening") {
      return { blocks: obj.blocks ?? [] };
    }
    if (scene === "course_diagnose") {
      return {
        readyToDesign: obj.readyToDesign,
        tutorMessage: obj.tutorMessage,
        quickChoices: obj.quickChoices,
      };
    }
    if (scene === "course_syllabus") {
      return {
        objective: obj.objective,
        targetLevel: obj.targetLevel,
        lessons: obj.lessons,
      };
    }
    if (scene === "node_expand") {
      return { nodes: obj.nodes ?? [] };
    }
    return data;
  }

  private hasSnapshotChanged(
    before: unknown,
    after: unknown,
    scene: ReviewScene
  ): boolean {
    try {
      return (
        JSON.stringify(this.extractReviewSnapshot(before, scene)) !==
        JSON.stringify(this.extractReviewSnapshot(after, scene))
      );
    } catch {
      return before !== after;
    }
  }

  private safeSerialize(value: unknown, maxChars = 6000): string {
    try {
      const text = JSON.stringify(value);
      if (text.length <= maxChars) return text;
      return `${text.slice(0, maxChars)}...(truncated ${text.length - maxChars} chars)`;
    } catch {
      return String(value);
    }
  }

  private logReviewDiff(entry: {
    scene: ReviewScene;
    context: string;
    stage: "L1" | "L2" | "L1+L2";
    latencyMs: number;
    issues: string[];
    before: unknown;
    after: unknown;
  }): void {
    const beforeSnap = this.extractReviewSnapshot(entry.before, entry.scene);
    const afterSnap = this.extractReviewSnapshot(entry.after, entry.scene);
    const payload = {
      ts: new Date().toISOString(),
      scene: entry.scene,
      stage: entry.stage,
      passed: false,
      patched: true,
      latencyMs: entry.latencyMs,
      context: entry.context.slice(0, 200),
      issues: entry.issues,
      before: beforeSnap,
      after: afterSnap,
    };
    this.logger.log(`[AI-Review-Diff] ${this.safeSerialize(payload, 10000)}`);
  }

  private mergePatchedOutput<T>(
    original: T,
    patched: Record<string, unknown>,
    ctx: ReviewContext
  ): T {
    if (!original || typeof original !== "object") return original;
    const origObj = original as Record<string, unknown>;

    // Safety rail: on classroom turns, ONLY allow patching blocks (never mutate evaluation / summaryMarkdown)
    if (ctx.scene === "classroom_turn" || ctx.scene === "classroom_opening") {
      if (Array.isArray(patched.blocks) && patched.blocks.length > 0) {
        const origBlocks = Array.isArray(origObj.blocks)
          ? (origObj.blocks as Record<string, unknown>[])
          : [];
        const patchedBlocks = patched.blocks.filter(
          (b): b is Record<string, unknown> => Boolean(b && typeof b === "object")
        );

        // If L2 returned only a subset of blocks (partial patch by id/type), merge in-place
        // so untouched explanation / story_card / analogy blocks are never accidentally dropped!
        if (origBlocks.length > patchedBlocks.length && patchedBlocks.length > 0) {
          const byId = new Map<string, Record<string, unknown>>();
          for (const pb of patchedBlocks) {
            if (typeof pb.id === "string" && pb.id.trim()) {
              byId.set(pb.id.trim(), pb);
            }
          }

          let matchedCount = 0;
          const mergedBlocks = origBlocks.map((ob) => {
            const oid = typeof ob.id === "string" ? ob.id.trim() : "";
            if (oid && byId.has(oid)) {
              matchedCount += 1;
              return byId.get(oid)!;
            }
            return ob;
          });

          if (matchedCount === patchedBlocks.length) {
            return { ...origObj, blocks: mergedBlocks } as T;
          }

          // Fallback partial match by unique block type (e.g. L2 omitted id on socratic_prompt)
          const origInteractiveCount = origBlocks.filter((b) =>
            INTERACTIVE_BLOCK_TYPES.has(String(b.type ?? ""))
          ).length;
          const patchedOnlyInteractive = patchedBlocks.every((b) =>
            INTERACTIVE_BLOCK_TYPES.has(String(b.type ?? ""))
          );
          if (patchedOnlyInteractive && patchedBlocks.length === 1 && origInteractiveCount === 1) {
            const replaced = origBlocks.map((ob) =>
              INTERACTIVE_BLOCK_TYPES.has(String(ob.type ?? ""))
                ? patchedBlocks[0]
                : ob
            );
            return { ...origObj, blocks: replaced } as T;
          }
        }

        return {
          ...origObj,
          blocks: patchedBlocks,
        } as T;
      }
      return original;
    }

    if (ctx.scene === "course_diagnose") {
      return {
        ...origObj,
        ...(typeof patched.tutorMessage === "string" && patched.tutorMessage.trim()
          ? { tutorMessage: patched.tutorMessage.trim() }
          : {}),
        ...(Array.isArray(patched.quickChoices) && patched.quickChoices.length > 0
          ? { quickChoices: patched.quickChoices }
          : {}),
      } as T;
    }

    if (ctx.scene === "course_syllabus") {
      return {
        ...origObj,
        ...(typeof patched.objective === "string" && patched.objective.trim()
          ? { objective: patched.objective.trim() }
          : {}),
        ...(typeof patched.targetLevel === "string" && patched.targetLevel.trim()
          ? { targetLevel: patched.targetLevel.trim() }
          : {}),
        ...(Array.isArray(patched.lessons) && patched.lessons.length >= 4
          ? { lessons: patched.lessons }
          : {}),
        ...(Array.isArray(patched.overviewLinks)
          ? { overviewLinks: patched.overviewLinks }
          : {}),
      } as T;
    }

    if (ctx.scene === "node_expand") {
      if (Array.isArray(patched.nodes) && patched.nodes.length > 0) {
        return {
          ...origObj,
          nodes: patched.nodes,
        } as T;
      }
      return original;
    }

    return original;
  }

  private buildL2Prompt(
    draft: unknown,
    ctx: ReviewContext,
    l1Flags: string[]
  ): { systemPrompt: string; userPrompt: string } {
    const sceneRules: Record<ReviewScene, string[]> = {
      classroom_opening: [
        "1. 提问清晰度：开场提问必须具体、自然、无歧义、读一遍就能懂，禁止空泛提问（如“你理解了吗”“你怎么看”）和一轮塞多个问题。",
        "2. 例子与类比恰当性：如果举了生活例子/故事/类比，必须贴合现实常识且与当前知识点核心机制严丝合缝，严禁牵强、逻辑断裂或误导性比喻。",
        "3. 卡片结构合法：保持原有 TeachingBlock JSON 字段格式不变，每轮最多 1 个互动块。",
        "4. 只修正 blocks 字段，且 patched.blocks 必须保留原本没有问题的 explanation / story_card / analogy 等内容块（返回完整的 blocks 数组，严禁把未改动的块漏掉）；如果没有明显问题，直接返回 {\"passed\": true}。",
      ],
      classroom_turn: [
        "1. 提问清晰度（最高优先级）：检查 socratic_prompt / feynman_check / quiz / tap_choice——只问 1 个核心问题；前提清晰自洽，对比或二选一情境必须分清“情况一/情况二”，严禁自相矛盾或主语模糊；禁止“你懂了吗/你怎么看”类空泛追问。",
        "2. 例子恰当性（最高优先级）：检查 explanation / analogy / story_card 中的案例与比喻——必须贴合现实逻辑、与知识点本质准确对应，删除或重写生搬硬套、容易引起误解的牵强例子。",
        "3. 题目与图表严谨性：quiz/tap_choice 选项必须互斥、无歧义；chart 仅展示合理有意义的数据；diagram 必须使用结构化 nodes + edges（4~8 个简洁节点，edges 的 from/to 严格匹配 nodes 中的 id，严禁输出 mermaid 文本），若存在悬空连线或空节点请直接原地修好。",
        "4. 严格约束：你【只能】在 patched 中返回 {\"blocks\": [...]}，必须保留原本没有问题的 explanation / story_card / analogy 等内容块（返回完整的 blocks 数组，严禁删掉正常内容块），且绝对不要修改 evaluation 或 summaryMarkdown。",
        "5. 克制微调：若原稿已经清晰恰当，直接返回 {\"passed\": true}，不要为了改而改。",
      ],
      course_diagnose: [
        "1. tutorMessage 必须自然、具体、直击要害，避免空泛套话或模糊提问。",
        "2. quickChoices 必须彼此互斥、覆盖常见基础层次，且与 tutorMessage 所问内容严格匹配。",
        "3. 如需修正，仅在 patched 中返回 {\"tutorMessage\": \"...\", \"quickChoices\": [...]}；无明显问题直接返回 {\"passed\": true}。",
      ],
      course_syllabus: [
        "1. 【核心概念覆盖审查（最高优先级）】判断整份大纲是否抓住了该主题真正硬核、不可替代的支柱概念与核心机制；如果遗漏了该领域最核心的关键概念，必须补入或用它替换掉次要/边缘章节。",
        "2. 【坚决砍掉空洞水课】凡是套用万能模板、放到任何学科都成立的空泛凑数课（如“发展简史/历史沿革”“行业概况/背景介绍”“主流工具与生态盘点”“未来趋势与前沿展望”“总结与反思”），或纯堆砌“框架/模块/全景”元话术的标题，必须直接删除或改写为聚焦具体概念与机制的硬核课。",
        "3. 【章节精悍与简介扎实】保持 4~6 节高密度核心框架课（宁缺毋滥，聚焦该领域核心支柱概念与要点，不凑数）；每节 summary（45-90字）必须明确写出具体核心概念名称和解决的真实问题。",
        "4. 【依赖顺序合理】检查前置依赖（PREREQUISITE）是否明显倒置，并确保 overviewLinks 中的 from/to 全部对应保留下来的 lesson key。",
        "5. 如需修正，在 patched 中返回修正后的完整 lessons（以及同步更新后的 overviewLinks/objective/targetLevel）；若大纲已经紧扣核心概念且无水课，直接返回 {\"passed\": true}。",
      ],
      node_expand: [
        "1. 检查拆出的子章节是否真正落到具体原理、关键机制或实战细节，而不是换个说法重复父章节标题。",
        "2. 各子章节之间应由浅入深、互不重叠。",
        "3. 如需修正，在 patched 中返回 {\"nodes\": [{\"title\": \"...\", \"summary\": \"...\"}]}；无明显问题直接返回 {\"passed\": true}。",
      ],
      habit_distill: [],
    };

    const systemPrompt = [
      "你是 StudyOS 的教学内容质量初审官（审改合一模式）。",
      "你的职责是在内容返回给学习者前做一次快速、精准的质量把关：",
      ...sceneRules[ctx.scene],
      "严格返回 JSON：",
      '- 审核通过（无明显问题）：{"passed": true}',
      '- 发现问题并原地修正：{"passed": false, "issues": ["简短问题1"], "patched": { ...仅包含需替换的字段... }}',
    ].join("\n");

    // For classroom_turn, strip evaluation before sending to reviewer to save tokens and guarantee immutability
    let payloadForReview: unknown = draft;
    if (
      (ctx.scene === "classroom_turn" || ctx.scene === "classroom_opening") &&
      draft &&
      typeof draft === "object"
    ) {
      payloadForReview = {
        blocks: (draft as Record<string, unknown>).blocks ?? [],
      };
    }

    const userPrompt = [
      `【审核场景】${ctx.scene}`,
      `【业务上下文】${ctx.contextSummary}`,
      ctx.blockedCardTypes?.length
        ? `【本轮应避免重复的卡片类型】${ctx.blockedCardTypes.join("、")}`
        : "",
      ctx.preferredCardTypes?.length
        ? `【本轮优先考虑的卡片类型】${ctx.preferredCardTypes.join("、")}`
        : "",
      l1Flags.length > 0
        ? `【规则初筛已发现的问题（请重点修复）】\n- ${l1Flags.join("\n- ")}`
        : "",
      `【待审核 AI 输出草稿】\n${JSON.stringify(payloadForReview)}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    return { systemPrompt, userPrompt };
  }
}
