"use client";

import { useEffect, useId, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import katex from "katex";
import * as echarts from "echarts";
import type { TeachingBlock } from "@studyos/protocol";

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

function MdText({
  content,
  className = "",
}: {
  content: string;
  className?: string;
}) {
  return (
    <div className={`space-y-2 leading-relaxed ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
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
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800">
              {children}
            </code>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-slate-300 pl-3 text-slate-600">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border border-slate-200 px-2.5 py-1.5">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

function FormulaView({
  title,
  latex,
  explanation,
}: {
  title?: string;
  latex: string;
  explanation: string;
}) {
  let html = "";
  try {
    html = katex.renderToString(latex, {
      throwOnError: false,
      displayMode: true,
    });
  } catch {
    html = `<code>${latex}</code>`;
  }

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
      {title && (
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">
          {title}
        </p>
      )}
      <div
        className="overflow-x-auto py-2 text-center"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <MdText content={explanation} className="mt-2 text-sm text-slate-700" />
    </div>
  );
}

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

  useEffect(() => {
    if (!containerRef.current) return;
    const instance = echarts.init(containerRef.current);
    try {
      instance.setOption(option);
    } catch {
      // ignore malformed chart option safely
    }
    const onResize = () => instance.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      instance.dispose();
    };
  }, [option]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-2 text-sm font-semibold text-slate-900">{title}</p>
      <div ref={containerRef} className="h-64 w-full" />
      {caption && <p className="mt-2 text-xs text-slate-500">{caption}</p>}
    </div>
  );
}

let mermaidInitialized = false;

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
  const [svg, setSvg] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function renderDiagram() {
      try {
        const mermaid = (await import("mermaid")).default;
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            theme: "neutral",
            securityLevel: "strict",
            suppressErrorRendering: true,
            flowchart: { useMaxWidth: true, htmlLabels: true },
          });
          mermaidInitialized = true;
        }
        const safeId = `mmd_${reactId.replace(/[^a-zA-Z0-9]/g, "")}_${Date.now()}`;
        const cleaned = code
          .trim()
          .replace(/^```(?:mermaid)?\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();
        const { svg: renderedSvg } = await mermaid.render(safeId, cleaned);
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
  }, [code, reactId]);

  return (
    <div className="rounded-xl border border-indigo-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">🗺️ {title}</p>
        <button
          type="button"
          onClick={() => setShowSource((v) => !v)}
          className="text-[11px] text-slate-400 hover:text-slate-700"
        >
          {showSource ? "隐藏源码" : "源码"}
        </button>
      </div>

      {svg ? (
        <div
          className="overflow-x-auto rounded-lg bg-slate-50/70 p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : renderError ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
          <p className="font-medium">图解渲染失败，已展示结构文本：</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-slate-700">
            {code}
          </pre>
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-400">
          正在生成概念图解...
        </div>
      )}

      {showSource && (
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
          {code}
        </pre>
      )}

      {caption && (
        <p className="mt-2.5 text-xs text-slate-500">{caption}</p>
      )}
    </div>
  );
}

export function TeachingBlockRenderer({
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
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-emerald-950">
              💡 {block.title}
            </h3>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              锚点：{block.familiarDomain}
            </span>
          </div>
          <MdText
            content={block.scenario}
            className="mt-2 text-sm text-emerald-900"
          />
          {block.mappings.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {block.mappings.map((m, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg bg-white/80 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-emerald-800">
                    {m.familiar}
                  </span>
                  <span className="mx-2 text-slate-400">→</span>
                  <span className="font-semibold text-slate-800">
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
      return (
        <DiagramView
          title={block.title}
          code={block.mermaid}
          caption={block.caption}
        />
      );

    case "socratic_prompt":
      return (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            苏格拉底追问
          </p>
          <MdText
            content={block.question}
            className="mt-1.5 text-base font-normal text-slate-800"
          />
          {block.hint && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                {showHint ? "收起提示" : "需要一点提示？"}
              </button>
              {showHint && (
                <MdText
                  content={block.hint}
                  className="mt-1.5 rounded-lg bg-white/80 px-3 py-2 text-xs text-slate-600"
                />
              )}
            </div>
          )}
        </div>
      );

    case "feynman_check":
      return (
        <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-purple-700">
              费曼检验 · 防伪懂关卡
            </p>
            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-medium text-purple-800">
              讲给：{block.targetAudience}
            </span>
          </div>
          <MdText
            content={block.prompt}
            className="mt-2 text-base font-normal text-slate-800"
          />
          <p className="mt-1 text-xs text-purple-700">
            请在下方输入框用你自己的话解释（单说“懂了”无法通关哦）。
          </p>
        </div>
      );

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
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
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
            className="mt-1.5 text-base font-normal text-slate-800"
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
                        ? "border-amber-500 bg-amber-100/80 font-medium text-amber-950"
                        : "border-slate-200 bg-white hover:border-amber-300"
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
                className="mt-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-40"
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
        <div className="rounded-2xl border-2 border-orange-200 bg-gradient-to-br from-amber-50 to-orange-50 p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{block.emoji || "🦊"}</span>
            <div>
              <p className="text-xs font-semibold text-orange-600">
                {block.character}
              </p>
              {block.title && (
                <h3 className="text-lg font-bold text-stone-900">
                  {block.title}
                </h3>
              )}
            </div>
          </div>
          <MdText
            content={block.narration}
            className="mt-3 text-base text-stone-800"
          />
        </div>
      );

    case "tap_choice":
      return (
        <div
          className={`rounded-2xl border-2 p-5 ${
            isChildTheme
              ? "border-orange-300 bg-white"
              : "border-blue-200 bg-white"
          }`}
        >
          <MdText
            content={block.prompt}
            className="text-base font-bold text-stone-900"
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
                className="flex items-center gap-3 rounded-xl border-2 border-orange-200 bg-orange-50/50 px-4 py-3.5 text-left text-base font-medium text-stone-900 transition hover:border-orange-400 hover:bg-orange-100/70 active:scale-[0.99] disabled:opacity-50"
              >
                <span className="text-2xl">{c.emoji || "✨"}</span>
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        </div>
      );
  }
}
