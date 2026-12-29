import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import katex from "katex";
import "katex/dist/katex.min.css";
import { sanitizeMermaidCode, type TeachingBlock } from "@studyos/protocol";
import { useIsDarkMode } from "@/components/theme/ThemeProvider";
import { FlowDiagramCard } from "./FlowDiagramCard";
import { AnimationCard } from "./AnimationCard";

const REMARK_PLUGINS = [remarkGfm];

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
  strong: ({ children }) => (
    <strong className="rounded bg-[var(--accent-soft)] px-1 py-0.5 font-bold text-[var(--accent)]">
      {children}
    </strong>
  ),
  ul: ({ children }) => (
    <ul className="list-disc space-y-1 pl-5">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal space-y-1 pl-5">{children}</ol>
  ),
  code: ({ children }) => (
    <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--text-primary)]">
      {children}
    </code>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-[var(--border-strong)] pl-3 text-[var(--text-secondary)]">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-left font-semibold">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-[var(--border-subtle)] px-2.5 py-1.5">{children}</td>
  ),
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function themeAxis(axis: unknown): unknown {
  if (Array.isArray(axis)) return axis.map(themeAxis);
  if (!isPlainObject(axis)) return axis;
  const axisLabel = isPlainObject(axis.axisLabel) ? axis.axisLabel : {};
  const nameTextStyle = isPlainObject(axis.nameTextStyle) ? axis.nameTextStyle : {};
  const axisLine = isPlainObject(axis.axisLine) ? axis.axisLine : {};
  const axisLineStyle = isPlainObject(axisLine.lineStyle) ? axisLine.lineStyle : {};
  const splitLine = isPlainObject(axis.splitLine) ? axis.splitLine : {};
  const splitLineStyle = isPlainObject(splitLine.lineStyle) ? splitLine.lineStyle : {};

  return {
    ...axis,
    axisLabel: { ...axisLabel, color: "#cbd5e1" },
    nameTextStyle: { ...nameTextStyle, color: "#cbd5e1" },
    axisLine: {
      ...axisLine,
      lineStyle: { ...axisLineStyle, color: "#475569" },
    },
    splitLine: {
      ...splitLine,
      lineStyle: { ...splitLineStyle, color: "#263348" },
    },
  };
}

function themeTitleOrLegend(item: unknown, primaryColor: string, subColor?: string): unknown {
  if (Array.isArray(item)) {
    return item.map((entry) => themeTitleOrLegend(entry, primaryColor, subColor));
  }
  if (!isPlainObject(item)) return item;
  const textStyle = isPlainObject(item.textStyle) ? item.textStyle : {};
  const next: Record<string, unknown> = {
    ...item,
    textStyle: { ...textStyle, color: primaryColor },
  };
  if (subColor && isPlainObject(item.subtextStyle)) {
    next.subtextStyle = { ...item.subtextStyle, color: subColor };
  }
  return next;
}

function buildThemedChartOption(
  option: Record<string, unknown>,
  isDark: boolean
): Record<string, unknown> {
  if (!isDark) {
    return { ...option, backgroundColor: "transparent" };
  }

  const next: Record<string, unknown> = {
    ...option,
    backgroundColor: "transparent",
    textStyle: {
      ...(isPlainObject(option.textStyle) ? option.textStyle : {}),
      color: "#e2e8f0",
    },
  };

  if (option.title !== undefined) {
    next.title = themeTitleOrLegend(option.title, "#f1f5f9", "#94a3b8");
  }
  if (option.legend !== undefined) {
    next.legend = themeTitleOrLegend(option.legend, "#cbd5e1");
  }
  if (option.xAxis !== undefined) {
    next.xAxis = themeAxis(option.xAxis);
  }
  if (option.yAxis !== undefined) {
    next.yAxis = themeAxis(option.yAxis);
  }

  const tooltip = isPlainObject(option.tooltip) ? option.tooltip : {};
  const tooltipTextStyle = isPlainObject(tooltip.textStyle) ? tooltip.textStyle : {};
  next.tooltip = {
    ...tooltip,
    backgroundColor: "#0f172a",
    borderColor: "#334155",
    textStyle: { ...tooltipTextStyle, color: "#f1f5f9" },
  };

  return next;
}

interface BlockRendererProps {
  block: TeachingBlock;
  isChildTheme?: boolean;
  disabled?: boolean;
  onQuickAnswer?: (payload: {
    message: string;
    questionId?: string;
    selectedChoiceIds?: string[];
  }) => void;
}

const MdText = memo(function MdText({
  content,
  className = "",
}: {
  content: string;
  className?: string;
}) {
  return (
    <div className={`space-y-2 leading-relaxed ${className}`}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

const FormulaView = memo(function FormulaView({
  title,
  latex,
  explanation,
}: {
  title?: string;
  latex: string;
  explanation: string;
}) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        throwOnError: false,
        displayMode: true,
      });
    } catch {
      return `<code>${latex}</code>`;
    }
  }, [latex]);

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-800/70 dark:bg-indigo-950/35">
      {title && (
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
          {title}
        </p>
      )}
      <div
        className="overflow-x-auto py-2 text-center text-[var(--text-primary)]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <MdText content={explanation} className="mt-2 text-sm text-[var(--text-secondary)]" />
    </div>
  );
});

function ChartView({
  title,
  option,
  caption,
}: {
  title: string;
  option: Record<string, unknown>;
  caption?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDark = useIsDarkMode();

  useEffect(() => {
    let cancelled = false;
    let instance: {
      setOption: (opt: Record<string, unknown>) => void;
      resize: () => void;
      dispose: () => void;
    } | null = null;
    const onResize = () => instance?.resize();

    async function renderChart() {
      const echarts = await import("echarts");
      if (cancelled || !containerRef.current) return;
      instance = echarts.init(
        containerRef.current,
        isDark ? "dark" : undefined
      );
      try {
        instance.setOption(buildThemedChartOption(option, isDark));
      } catch {
        // ignore malformed chart option safely
      }
      window.addEventListener("resize", onResize);
    }

    void renderChart();
    return () => {
      cancelled = true;
      window.removeEventListener("resize", onResize);
      instance?.dispose();
    };
  }, [option, isDark]);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
      <p className="mb-2 text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      <div ref={containerRef} className="h-64 w-full" />
      {caption && <p className="mt-2 text-xs text-[var(--text-secondary)]">{caption}</p>}
    </div>
  );
}

let lastMermaidTheme: "neutral" | "dark" | null = null;
let mermaidRenderSeq = 0;
let mermaidRenderQueue: Promise<unknown> = Promise.resolve();

function enqueueMermaidRender<T>(task: () => Promise<T>): Promise<T> {
  const next = mermaidRenderQueue.then(task, task);
  mermaidRenderQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function DiagramView({
  title,
  code,
  caption,
}: {
  title: string;
  code: string;
  caption?: string;
}) {
  const reactId = useId();
  const isDark = useIsDarkMode();
  const [svg, setSvg] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function renderDiagram() {
      try {
        const cleaned = sanitizeMermaidCode(code);
        if (!cleaned) {
          throw new Error("图表内容为空");
        }
        const renderedSvg = await enqueueMermaidRender(async () => {
          const mermaid = (await import("mermaid")).default;
          const desiredTheme: "neutral" | "dark" = isDark ? "dark" : "neutral";
          if (lastMermaidTheme !== desiredTheme) {
            mermaid.initialize({
              startOnLoad: false,
              theme: desiredTheme,
              securityLevel: "strict",
              suppressErrorRendering: true,
              flowchart: { useMaxWidth: true, htmlLabels: true },
            });
            lastMermaidTheme = desiredTheme;
          }
          const safeId = `mmd_${reactId.replace(/[^a-zA-Z0-9]/g, "")}_${++mermaidRenderSeq}`;
          const { svg: outSvg } = await mermaid.render(safeId, cleaned);
          return outSvg;
        });
        if (!cancelled) {
          setSvg(renderedSvg);
          setRenderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvg(null);
          setRenderError(
            err instanceof Error ? err.message : "图表语法解析失败"
          );
        }
      }
    }
    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, reactId, isDark]);

  return (
    <div className="rounded-xl border border-indigo-200 bg-[var(--bg-card)] p-4 shadow-xs dark:border-indigo-800/70">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--text-primary)]">🗺️ {title}</p>
        <button
          type="button"
          onClick={() => setShowSource((v) => !v)}
          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          {showSource ? "隐藏源码" : "源码"}
        </button>
      </div>

      {svg ? (
        <div
          className="overflow-x-auto rounded-lg bg-[var(--bg-page)] p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : renderError ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-medium">图解渲染失败，已展示结构文本：</p>
          <p className="mt-1 break-all font-mono text-[11px] text-amber-800/90 dark:text-amber-300/90">
            原因：{renderError.split("\n")[0]}
          </p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-[var(--text-primary)]">
            {code}
          </pre>
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg bg-[var(--bg-page)] text-xs text-[var(--text-muted)]">
          正在生成概念图解...
        </div>
      )}

      {showSource && (
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100 dark:border dark:border-[var(--border-subtle)] dark:bg-[#080e1a]">
          {code}
        </pre>
      )}

      {caption && (
        <p className="mt-2.5 text-xs text-[var(--text-secondary)]">{caption}</p>
      )}
    </div>
  );
}

export const TeachingBlockRenderer = memo(function TeachingBlockRenderer({
  block,
  isChildTheme = false,
  disabled = false,
  onQuickAnswer,
}: BlockRendererProps) {
  const [showHint, setShowHint] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  switch (block.type) {
    case "explanation":
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-xs">
          {block.title && (
            <h3 className="mb-2 text-base font-semibold text-[var(--text-primary)]">
              {block.title}
            </h3>
          )}
          <MdText
            content={block.markdown}
            className="text-sm text-[var(--text-primary)]"
          />
        </div>
      );

    case "analogy":
      return (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-800/70 dark:bg-emerald-950/35">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-100">
              💡 {block.title}
            </h3>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200">
              锚点：{block.familiarDomain}
            </span>
          </div>
          <MdText
            content={block.scenario}
            className="mt-2 text-sm text-emerald-900 dark:text-emerald-200"
          />
          {block.mappings.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {block.mappings.map((m, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg bg-white/80 px-3 py-2 text-xs dark:bg-[var(--bg-card)]/90"
                >
                  <span className="font-medium text-emerald-800 dark:text-emerald-300">
                    {m.familiar}
                  </span>
                  <span className="mx-2 text-[var(--text-muted)]">→</span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {m.target}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );

    case "formula":
      return (
        <FormulaView
          title={block.title}
          latex={block.latex}
          explanation={block.explanation}
        />
      );

    case "chart":
      return (
        <ChartView
          title={block.title}
          option={block.option}
          caption={block.caption}
        />
      );

    case "diagram":
      if (block.nodes && block.nodes.length > 0) {
        return (
          <FlowDiagramCard
            title={block.title}
            direction={block.direction}
            nodes={block.nodes}
            edges={block.edges}
            caption={block.caption}
          />
        );
      }
      return (
        <DiagramView
          title={block.title}
          code={block.mermaid ?? ""}
          caption={block.caption}
        />
      );

    case "animation":
      return <AnimationCard block={block} />;

    case "socratic_prompt":
      return (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-5 dark:border-blue-800/70 dark:bg-blue-950/35">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
            苏格拉底追问
          </p>
          <MdText
            content={block.question}
            className="mt-1.5 text-base font-normal text-[var(--text-primary)]"
          />
          {block.hint && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                {showHint ? "收起提示" : "需要一点提示？"}
              </button>
              {showHint && (
                <MdText
                  content={block.hint}
                  className="mt-1.5 rounded-lg bg-white/80 px-3 py-2 text-xs text-[var(--text-secondary)] dark:bg-[var(--bg-card)]/90"
                />
              )}
            </div>
          )}
        </div>
      );

    case "feynman_check": {
      const isFollowup = block.round === "followup";
      return (
        <div
          className={`rounded-xl border p-5 ${
            isFollowup
              ? "border-fuchsia-300 bg-fuchsia-50/60 dark:border-fuchsia-800/70 dark:bg-fuchsia-950/35"
              : "border-purple-200 bg-purple-50/60 dark:border-purple-800/70 dark:bg-purple-950/35"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className={`text-xs font-semibold uppercase tracking-wide ${
                isFollowup
                  ? "text-fuchsia-700 dark:text-fuchsia-300"
                  : "text-purple-700 dark:text-purple-300"
              }`}
            >
              {isFollowup
                ? "🎭 费曼听众追问 · 打磨大白话"
                : "🗣️ 费曼检验 · 讲明白才算真懂"}
            </p>
            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-medium text-purple-800 dark:bg-purple-900/70 dark:text-purple-200">
              听众：{block.targetAudience}
            </span>
          </div>

          {block.jargonSpotted && block.jargonSpotted.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-fuchsia-700 dark:text-fuchsia-300">
                听众卡壳点：
              </span>
              {block.jargonSpotted.map((term, idx) => (
                <span
                  key={idx}
                  className="rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-medium text-fuchsia-800 ring-1 ring-fuchsia-200 dark:bg-fuchsia-950/70 dark:text-fuchsia-200 dark:ring-fuchsia-800"
                >
                  {term}
                </span>
              ))}
            </div>
          )}

          <MdText
            content={block.prompt}
            className="mt-2.5 text-base font-normal text-[var(--text-primary)]"
          />

          {block.clarityTip && (
            <p className="mt-2.5 rounded-lg bg-white/75 px-3 py-2 text-xs text-purple-900 dark:bg-[var(--bg-card)]/85 dark:text-purple-200">
              💡 简化小贴士：{block.clarityTip}
            </p>
          )}

          <p className="mt-2 text-xs text-purple-700 dark:text-purple-300">
            {isFollowup
              ? "顺着听众的疑惑，换个更直白的说法再补讲 1~2 句即可过关。"
              : "请在下方输入框用你自己的话讲出来（少用黑话，单说“懂了”无法通关哦）。"}
          </p>
        </div>
      );
    }

    case "quiz": {
      const toggleChoice = (id: string) => {
        if (block.questionType === "single") {
          setSelectedIds([id]);
        } else {
          setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          );
        }
      };

      const submitQuiz = () => {
        if (!onQuickAnswer || selectedIds.length === 0) return;
        const labels = (block.options ?? [])
          .filter((o) => selectedIds.includes(o.id))
          .map((o) => o.label);
        onQuickAnswer({
          message: `我的选择：${labels.join("、")}`,
          questionId: block.questionId,
          selectedChoiceIds: selectedIds,
        });
      };

      return (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 dark:border-amber-800/70 dark:bg-amber-950/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            随堂测验（
            {block.questionType === "single"
              ? "单选"
              : block.questionType === "multi"
                ? "多选"
                : "简答"}
            ）
          </p>
          <MdText
            content={block.stem}
            className="mt-1.5 text-base font-normal text-[var(--text-primary)]"
          />
          {block.options && block.options.length > 0 && (
            <div className="mt-3 space-y-2">
              {block.options.map((opt) => {
                const active = selectedIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleChoice(opt.id)}
                    className={`flex w-full items-center gap-3 rounded-lg border px-4 py-2.5 text-left text-sm transition ${
                      active
                        ? "border-amber-500 bg-amber-100/80 font-medium text-amber-950 dark:border-amber-400 dark:bg-amber-900/50 dark:text-amber-100"
                        : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-amber-300 dark:hover:border-amber-600"
                    }`}
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-current text-xs">
                      {active ? "✓" : ""}
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                disabled={disabled || selectedIds.length === 0}
                onClick={submitQuiz}
                className="mt-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-40 dark:hover:bg-amber-500"
              >
                提交答案
              </button>
            </div>
          )}
        </div>
      );
    }

    case "story_card":
      return (
        <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-5 shadow-xs dark:border-orange-800/70 dark:bg-orange-950/30">
          <div className="flex items-center gap-3">
            <span className="text-2xl">{block.emoji || "📖"}</span>
            <div>
              <p className="text-xs font-semibold text-orange-700 dark:text-orange-300">
                {block.character}
              </p>
              {block.title && (
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {block.title}
                </h3>
              )}
            </div>
          </div>
          <MdText
            content={block.narration}
            className="mt-3 text-sm text-[var(--text-primary)]"
          />
        </div>
      );

    case "tap_choice":
      return (
        <div
          className={`rounded-2xl border-2 p-5 ${
            isChildTheme
              ? "border-orange-300 bg-[var(--bg-card)] dark:border-orange-800/70"
              : "border-blue-200 bg-[var(--bg-card)] dark:border-blue-800/70"
          }`}
        >
          <MdText
            content={block.prompt}
            className="text-base font-bold text-[var(--text-primary)]"
          />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {block.choices.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={disabled}
                onClick={() =>
                  onQuickAnswer?.({
                    message: c.label,
                    questionId: block.questionId,
                    selectedChoiceIds: [c.id],
                  })
                }
                className="flex items-center gap-3 rounded-xl border-2 border-orange-200 bg-orange-50/50 px-4 py-3.5 text-left text-base font-medium text-[var(--text-primary)] transition hover:border-orange-400 hover:bg-orange-100/70 active:scale-[0.99] disabled:opacity-50 dark:border-orange-800/70 dark:bg-orange-950/35 dark:hover:border-orange-500 dark:hover:bg-orange-900/40"
              >
                <span className="text-2xl">{c.emoji || "✨"}</span>
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        </div>
      );
  }
});
