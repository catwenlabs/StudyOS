import { useEffect, useId, useMemo, useState } from "react";
import dagre from "dagre";
import type {
  AnimationBlock,
  AnimationFlowEdgeRef,
  AnimationWeightPhase,
  AnimationWeightStep,
  DiagramNodeKind,
} from "@studyos/protocol";
import { useIsDarkMode } from "@/components/theme/ThemeProvider";

const DEFAULT_WEIGHT_STEPS: AnimationWeightStep[] = [
  {
    title: "发出提问",
    badge: "Step 1 · Query",
    description: "主角先带着问题出发，去全局寻找与自己最相关的线索。",
    phase: "query",
  },
  {
    title: "逐一匹配",
    badge: "Step 2 · Match",
    description: "拿当前问题去和每个候选元素比对特征，相关性越高打分越高。",
    phase: "match",
  },
  {
    title: "分配权重",
    badge: "Step 3 · Weight",
    description: "把匹配分数归一化为加起来等于 100% 的权重，连线越粗代表越关注。",
    phase: "normalize",
  },
  {
    title: "加权汇总",
    badge: "Step 4 · Aggregate",
    description: "按照刚才算出的百分比，把各个元素的信息按比例混合成新的表示。",
    phase: "aggregate",
  },
];

const MIX_PALETTE = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
];

function WeightArcsAnimation({ block }: { block: AnimationBlock }) {
  const dark = useIsDarkMode();
  const items = block.items ?? [];
  const scenarios = block.scenarios ?? [];
  const steps =
    block.weightSteps && block.weightSteps.length > 0
      ? block.weightSteps
      : DEFAULT_WEIGHT_STEPS;

  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(Math.min(2, steps.length - 1));
  const [scanIdx, setScanIdx] = useState(-1);
  const [playing, setPlaying] = useState(false);

  const scenario = scenarios[scenarioIdx] ?? scenarios[0];
  const currentStep = steps[stepIdx] ?? steps[0];
  const phase: AnimationWeightPhase = currentStep?.phase ?? "normalize";

  const focusIndex = useMemo(() => {
    if (!scenario) return 0;
    const idx = items.findIndex((it) => it.id === scenario.focusId);
    return idx >= 0 ? idx : 0;
  }, [items, scenario]);

  const normalizedWeights = useMemo(() => {
    if (!scenario) return items.map(() => 0);
    const rawMap = new Map<string, number>();
    for (const entry of scenario.weights) {
      rawMap.set(entry.targetId, Math.max(0, entry.weight));
    }
    const rawVals = items.map((it) => rawMap.get(it.id) ?? 0);
    const sum = rawVals.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
      return items.map(() => (items.length > 0 ? 1 / items.length : 0));
    }
    return rawVals.map((v) => v / sum);
  }, [items, scenario]);

  const rawScores = useMemo(() => {
    if (!scenario) return items.map(() => 0);
    const scoreMap = new Map<string, number>();
    for (const entry of scenario.weights) {
      scoreMap.set(entry.targetId, entry.score ?? entry.weight);
    }
    return items.map((it) => scoreMap.get(it.id) ?? 0);
  }, [items, scenario]);

  useEffect(() => {
    if (!playing) return;

    if (phase === "match") {
      if (scanIdx < items.length - 1) {
        const t = window.setTimeout(() => setScanIdx((s) => s + 1), 240);
        return () => window.clearTimeout(t);
      }
      const t = window.setTimeout(() => {
        setScanIdx(-1);
        if (stepIdx < steps.length - 1) {
          setStepIdx((s) => s + 1);
        } else {
          setPlaying(false);
        }
      }, 550);
      return () => window.clearTimeout(t);
    }

    const delay = stepIdx === steps.length - 1 ? 2000 : 1500;
    const t = window.setTimeout(() => {
      if (stepIdx < steps.length - 1) {
        const nextStep = steps[stepIdx + 1];
        setStepIdx(stepIdx + 1);
        setScanIdx(nextStep?.phase === "match" ? 0 : -1);
      } else {
        setPlaying(false);
      }
    }, delay);
    return () => window.clearTimeout(t);
  }, [playing, phase, scanIdx, stepIdx, steps, items.length]);

  if (!scenario || items.length < 2) return null;

  const maxWeight = Math.max(...normalizedWeights, 0.01);
  const maxScore = Math.max(...rawScores, 1);
  const svgW = Math.max(520, items.length * 76);
  const colW = svgW / items.length;
  const xPos = (i: number) => colW * i + colW / 2;
  const sx = xPos(focusIndex);
  const baseY = 112;

  const ranked = items
    .map((item, i) => ({
      item,
      index: i,
      weight: normalizedWeights[i],
      score: rawScores[i],
    }))
    .sort((a, b) => b.weight - a.weight);

  const focusItem = items[focusIndex];

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      setScanIdx(-1);
      return;
    }
    setStepIdx(0);
    setScanIdx(steps[0]?.phase === "match" ? 0 : -1);
    setPlaying(true);
  }

  return (
    <div className="rounded-xl border border-indigo-200/80 bg-[var(--bg-card)] p-4 shadow-xs dark:border-indigo-800/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-100 text-xs dark:bg-indigo-950/80">
            🎬
          </span>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {block.title}
          </p>
        </div>

        <button
          type="button"
          onClick={togglePlay}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            playing
              ? "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              : "bg-[var(--accent)] text-white hover:opacity-90"
          }`}
        >
          <span>{playing ? "⏸" : "▶"}</span>
          <span>{playing ? "暂停动画" : "播放动画"}</span>
        </button>
      </div>

      {/* Scenarios & Step controls */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {scenarios.length > 1 ? (
          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] p-1">
            {scenarios.map((sc, idx) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setScanIdx(-1);
                  setScenarioIdx(idx);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  idx === scenarioIdx
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">
            当前聚焦：{focusItem?.label}
          </span>
        )}

        <div className="flex flex-wrap gap-1.5">
          {steps.map((st, idx) => (
            <button
              key={`${st.phase}-${idx}`}
              type="button"
              onClick={() => {
                setPlaying(false);
                setScanIdx(-1);
                setStepIdx(idx);
              }}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                idx === stepIdx
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--accent)]"
              }`}
            >
              {idx + 1}. {st.title}
            </button>
          ))}
        </div>
      </div>

      {/* Arcs & Token Bars */}
      <div className="overflow-x-auto rounded-lg bg-[var(--bg-page)]/70 px-3 py-3">
        <div style={{ minWidth: `${Math.min(svgW, 560)}px` }}>
          <svg
            viewBox={`0 0 ${svgW} 118`}
            className="block h-28 w-full overflow-visible"
            preserveAspectRatio="none"
            role="img"
            aria-label={block.title}
          >
            {items.map((item, i) => {
              const tx = xPos(i);
              const w = normalizedWeights[i];
              const dist = Math.abs(i - focusIndex);
              const archH = i === focusIndex ? 34 : 26 + dist * 11;
              const d =
                i === focusIndex
                  ? `M ${sx - 10} ${baseY} C ${sx - 18} ${baseY - archH}, ${sx + 18} ${baseY - archH}, ${sx + 10} ${baseY}`
                  : `M ${sx} ${baseY} Q ${(sx + tx) / 2} ${baseY - archH} ${tx} ${baseY}`;

              if (phase === "query") {
                if (i !== focusIndex) return null;
                return (
                  <g key={item.id}>
                    <circle
                      cx={sx}
                      cy={baseY - 14}
                      r={6}
                      fill={dark ? "#818cf8" : "#4f46e5"}
                      className="animate-pulse"
                    />
                    <text
                      x={sx}
                      y={baseY - 28}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={700}
                      fill={dark ? "#a5b4fc" : "#4338ca"}
                    >
                      Query?
                    </text>
                  </g>
                );
              }

              if (phase === "match") {
                const revealed = scanIdx === -1 || i <= scanIdx;
                const isScanning = i === scanIdx;
                const opacity = isScanning
                  ? 0.95
                  : revealed
                    ? Math.max(0.18, rawScores[i] / maxScore)
                    : 0.06;
                return (
                  <path
                    key={item.id}
                    d={d}
                    fill="none"
                    stroke={
                      isScanning
                        ? "#f59e0b"
                        : dark
                          ? "#94a3b8"
                          : "#64748b"
                    }
                    strokeWidth={isScanning ? 3 : Math.max(1.2, (rawScores[i] / maxScore) * 3.5)}
                    strokeOpacity={opacity}
                    strokeDasharray={isScanning ? "5 3" : undefined}
                  />
                );
              }

              const strokeW = Math.max(1, w * 11);
              const opacity = Math.max(0.08, Math.min(0.95, w * 1.5));
              const isTop = w >= maxWeight * 0.65 && i !== focusIndex;
              const strokeColor = isTop
                ? dark
                  ? "#60a5fa"
                  : "#2563eb"
                : dark
                  ? "#34d399"
                  : "#10b981";
              const midX = i === focusIndex ? sx : (sx + tx) / 2;
              const midY =
                i === focusIndex ? baseY - archH + 4 : baseY - archH * 0.55;

              return (
                <g key={item.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={opacity}
                    strokeLinecap="round"
                  />
                  {w >= 0.14 && (
                    <g>
                      <rect
                        x={midX - 18}
                        y={midY - 10}
                        width={36}
                        height={16}
                        rx={8}
                        fill={dark ? "#0f172a" : "#ffffff"}
                        stroke={strokeColor}
                        strokeWidth={1}
                      />
                      <text
                        x={midX}
                        y={midY + 2}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={700}
                        fill={dark ? "#f1f5f9" : "#0f172a"}
                      >
                        {Math.round(w * 100)}%
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
            }}
          >
            {items.map((item, i) => {
              const isFocus = i === focusIndex;
              const isScanning = phase === "match" && i === scanIdx;
              const w = normalizedWeights[i];
              const pct = Math.round(w * 100);
              const isHigh =
                (phase === "normalize" || phase === "aggregate") &&
                !isFocus &&
                w >= maxWeight * 0.65;

              const barHeight =
                phase === "query"
                  ? isFocus
                    ? 100
                    : 8
                  : phase === "match"
                    ? scanIdx === -1 || i <= scanIdx
                      ? Math.max(8, Math.round((rawScores[i] / maxScore) * 100))
                      : 5
                    : Math.max(5, pct);

              const barColor =
                phase === "query"
                  ? isFocus
                    ? "#6366f1"
                    : "#94a3b8"
                  : phase === "match"
                    ? "#f59e0b"
                    : isHigh
                      ? "#3b82f6"
                      : "#10b981";

              return (
                <div key={item.id} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-full rounded-lg border px-1.5 py-2 text-center text-xs font-semibold transition ${
                      isFocus
                        ? "border-indigo-500 bg-indigo-600 text-white shadow-xs"
                        : isScanning
                          ? "border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-100"
                          : isHigh
                            ? "border-blue-400 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-100"
                            : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]"
                    }`}
                  >
                    {item.label}
                  </div>
                  <span className="min-h-[16px] text-center font-mono text-[10px] text-[var(--text-muted)]">
                    {phase === "query"
                      ? isFocus
                        ? "Q 主角"
                        : item.tag ?? ""
                      : phase === "match"
                        ? scanIdx === -1 || i <= scanIdx
                          ? `分 ${rawScores[i].toFixed(1)}`
                          : "..."
                        : `${pct}%`}
                  </span>
                  <div className="flex h-11 w-full items-end overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5">
                    <div
                      className="w-full rounded-xs transition-all duration-500"
                      style={{
                        height: `${barHeight}%`,
                        backgroundColor: barColor,
                        opacity: phase === "query" && !isFocus ? 0.3 : 0.9,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Step Explanation */}
      <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)]/80 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {currentStep.badge && (
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">
              {currentStep.badge}
            </span>
          )}
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {currentStep.title}
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {phase === "query" && scenario.question
            ? `${currentStep.description} 👉 「${focusItem?.label}」：${scenario.question}`
            : phase === "normalize" && scenario.summary
              ? scenario.summary
              : currentStep.description}
        </p>

        {phase === "aggregate" && (
          <div className="mt-2.5 flex h-6 w-full overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)]">
            {ranked.slice(0, 4).map((entry, idx) => {
              const pct = Math.round(entry.weight * 100);
              if (pct <= 0) return null;
              return (
                <div
                  key={entry.item.id}
                  className="flex h-full items-center justify-center overflow-hidden whitespace-nowrap text-[10.5px] font-semibold text-white transition-all duration-500"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: MIX_PALETTE[idx % MIX_PALETTE.length],
                  }}
                >
                  {pct >= 12 ? `${entry.item.label} ${pct}%` : ""}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {block.caption && (
        <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
          {block.caption}
        </p>
      )}
    </div>
  );
}

function getFlowNodePalette(kind: DiagramNodeKind, dark: boolean, active: boolean) {
  if (active) {
    return dark
      ? { fill: "#1e1b4b", stroke: "#818cf8", text: "#eef2ff", sub: "#c7d2fe" }
      : { fill: "#eef2ff", stroke: "#4f46e5", text: "#1e1b4b", sub: "#4338ca" };
  }
  switch (kind) {
    case "start":
      return dark
        ? { fill: "#172554", stroke: "#60a5fa", text: "#eff6ff", sub: "#93c5fd" }
        : { fill: "#eff6ff", stroke: "#3b82f6", text: "#1e3a8a", sub: "#2563eb" };
    case "end":
      return dark
        ? { fill: "#052e16", stroke: "#34d399", text: "#ecfdf5", sub: "#6ee7b7" }
        : { fill: "#ecfdf5", stroke: "#10b981", text: "#065f46", sub: "#059669" };
    case "decision":
      return dark
        ? { fill: "#451a03", stroke: "#fbbf24", text: "#fef3c7", sub: "#fcd34d" }
        : { fill: "#fffbeb", stroke: "#f59e0b", text: "#78350f", sub: "#b45309" };
    default:
      return dark
        ? { fill: "#1e293b", stroke: "#475569", text: "#f1f5f9", sub: "#94a3b8" }
        : { fill: "#ffffff", stroke: "#cbd5e1", text: "#0f172a", sub: "#64748b" };
  }
}

function buildSmoothEdgePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const mx1 = (prev.x + curr.x) / 2;
    const my1 = (prev.y + curr.y) / 2;
    const mx2 = (curr.x + next.x) / 2;
    const my2 = (curr.y + next.y) / 2;
    if (i === 1) d += ` L ${mx1} ${my1}`;
    d += ` Q ${curr.x} ${curr.y} ${mx2} ${my2}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function FlowStepsAnimation({ block }: { block: AnimationBlock }) {
  const dark = useIsDarkMode();
  const markerId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const nodes = block.nodes ?? [];
  const edges = block.edges ?? [];
  const steps = block.steps ?? [];
  const direction = block.direction ?? "LR";

  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing || steps.length < 2) return;
    const t = window.setTimeout(() => {
      if (stepIdx < steps.length - 1) {
        setStepIdx((s) => s + 1);
      } else {
        setPlaying(false);
      }
    }, 1800);
    return () => window.clearTimeout(t);
  }, [playing, stepIdx, steps.length]);

  const layout = useMemo(() => {
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    const isLR = direction === "LR";
    g.setGraph({
      rankdir: isLR ? "LR" : "TB",
      nodesep: isLR ? 34 : 36,
      ranksep: isLR ? 58 : 48,
      marginx: 24,
      marginy: 28,
    });

    const nodeDims = new Map<string, { width: number; height: number }>();
    for (const n of nodes) {
      const len = Math.max(n.label.length, (n.sublabel?.length ?? 0) * 0.75);
      const width = Math.max(118, Math.min(200, Math.ceil(len * 14 + 34)));
      const height = n.sublabel ? 60 : 46;
      nodeDims.set(n.id, { width, height });
      g.setNode(n.id, { width, height });
    }

    const validEdges = edges.filter(
      (e) => nodeDims.has(e.from) && nodeDims.has(e.to)
    );
    for (const e of validEdges) {
      g.setEdge(e.from, e.to, { label: e.label ?? "", minlen: 1 });
    }

    dagre.layout(g);

    let maxX = 280;
    let maxY = 140;
    const positionedNodes = nodes
      .map((n) => {
        const pos = g.node(n.id);
        const dim = nodeDims.get(n.id);
        if (!pos || !dim) return null;
        maxX = Math.max(maxX, pos.x + dim.width / 2 + 28);
        maxY = Math.max(maxY, pos.y + dim.height / 2 + 34);
        return { ...n, x: pos.x, y: pos.y, width: dim.width, height: dim.height };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const positionedEdges = validEdges
      .map((e, idx) => {
        const el = g.edge(e.from, e.to);
        if (!el?.points?.length) return null;
        const mid = el.points[Math.floor(el.points.length / 2)];
        return {
          key: `${e.from}-${e.to}-${idx}`,
          ...e,
          path: buildSmoothEdgePath(el.points),
          midX: mid.x,
          midY: mid.y,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return {
      width: Math.ceil(maxX),
      height: Math.ceil(maxY),
      nodes: positionedNodes,
      edges: positionedEdges,
    };
  }, [nodes, edges, direction]);

  if (nodes.length < 2 || steps.length < 2) return null;

  const currentStep = steps[stepIdx] ?? steps[0];
  const activeNodeSet = new Set(currentStep.activeNodeIds);
  const activeEdgeSet = new Set(
    (currentStep.activeEdges ?? []).map((e: AnimationFlowEdgeRef) => `${e.from}->${e.to}`)
  );
  const badges = currentStep.nodeBadges ?? {};

  const idleEdgeColor = dark ? "#475569" : "#cbd5e1";
  const activeEdgeColor = dark ? "#818cf8" : "#4f46e5";

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (stepIdx >= steps.length - 1) {
      setStepIdx(0);
    }
    setPlaying(true);
  }

  return (
    <div className="rounded-xl border border-indigo-200/80 bg-[var(--bg-card)] p-4 shadow-xs dark:border-indigo-800/70">
      <style>{`
        @keyframes studyosFlowDash {
          from { stroke-dashoffset: 24; }
          to { stroke-dashoffset: 0; }
        }
      `}</style>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-100 text-xs dark:bg-indigo-950/80">
            🎬
          </span>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {block.title}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.max(0, s - 1));
            }}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            上一步
          </button>
          <button
            type="button"
            onClick={togglePlay}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium transition ${
              playing
                ? "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                : "bg-[var(--accent)] text-white hover:opacity-90"
            }`}
          >
            <span>{playing ? "⏸" : "▶"}</span>
            <span>{playing ? "暂停" : "播放"}</span>
          </button>
          <button
            type="button"
            disabled={stepIdx >= steps.length - 1}
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.min(steps.length - 1, s + 1));
            }}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            下一步
          </button>
        </div>
      </div>

      {/* Step selector pills */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {steps.map((st, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx(idx);
            }}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
              idx === stepIdx
                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                : "border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--accent)]"
            }`}
          >
            {idx + 1}. {st.title}
          </button>
        ))}
      </div>

      {/* Animated SVG Canvas */}
      <div className="overflow-x-auto rounded-lg bg-[var(--bg-page)]/70 p-2">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          style={{
            width: "100%",
            maxWidth: `${Math.max(layout.width, 520)}px`,
            height: "auto",
            display: "block",
            margin: "0 auto",
          }}
          role="img"
          aria-label={block.title}
        >
          <defs>
            <marker
              id={`anim-arrow-${markerId}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={idleEdgeColor} />
            </marker>
            <marker
              id={`anim-arrow-active-${markerId}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={activeEdgeColor} />
            </marker>
          </defs>

          {layout.edges.map((edge) => {
            const isActive =
              activeEdgeSet.has(`${edge.from}->${edge.to}`) ||
              (activeEdgeSet.size === 0 &&
                activeNodeSet.has(edge.from) &&
                activeNodeSet.has(edge.to));
            return (
              <g key={edge.key} style={{ opacity: isActive ? 1 : 0.45 }}>
                <path
                  d={edge.path}
                  fill="none"
                  stroke={isActive ? activeEdgeColor : idleEdgeColor}
                  strokeWidth={isActive ? 2.6 : 1.5}
                  strokeDasharray={isActive ? "7 5" : edge.style === "dashed" ? "4 4" : undefined}
                  style={
                    isActive
                      ? { animation: "studyosFlowDash 0.85s linear infinite" }
                      : undefined
                  }
                  markerEnd={`url(#${isActive ? `anim-arrow-active-${markerId}` : `anim-arrow-${markerId}`})`}
                />
                {edge.label && (
                  <g transform={`translate(${edge.midX}, ${edge.midY})`}>
                    <rect
                      x={-Math.max(22, edge.label.length * 6 + 10)}
                      y={-10}
                      width={Math.max(44, edge.label.length * 12 + 20)}
                      height={20}
                      rx={10}
                      fill={dark ? "#0f172a" : "#ffffff"}
                      stroke={isActive ? activeEdgeColor : idleEdgeColor}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10.5}
                      fontWeight={600}
                      fill={isActive ? activeEdgeColor : dark ? "#94a3b8" : "#64748b"}
                    >
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {layout.nodes.map((node) => {
            const isActive = activeNodeSet.has(node.id);
            const palette = getFlowNodePalette(
              node.kind ?? "default",
              dark,
              isActive
            );
            const badge = badges[node.id];

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                style={{
                  opacity: activeNodeSet.size > 0 && !isActive ? 0.55 : 1,
                  transition: "opacity 220ms ease",
                }}
              >
                {isActive && (
                  <rect
                    x={-node.width / 2 - 4}
                    y={-node.height / 2 - 4}
                    width={node.width + 8}
                    height={node.height + 8}
                    rx={14}
                    fill="none"
                    stroke={activeEdgeColor}
                    strokeWidth={2}
                    strokeOpacity={0.45}
                  />
                )}
                <rect
                  x={-node.width / 2}
                  y={-node.height / 2}
                  width={node.width}
                  height={node.height}
                  rx={11}
                  fill={palette.fill}
                  stroke={palette.stroke}
                  strokeWidth={isActive ? 2.2 : 1.4}
                />
                <text
                  x={0}
                  y={node.sublabel ? -7 : 0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={13}
                  fontWeight={600}
                  fill={palette.text}
                >
                  {node.label}
                </text>
                {node.sublabel && (
                  <text
                    x={0}
                    y={11}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={10.5}
                    fill={palette.sub}
                  >
                    {node.sublabel}
                  </text>
                )}
                {badge && (
                  <g transform={`translate(0, ${node.height / 2 + 12})`}>
                    <rect
                      x={-Math.max(28, badge.length * 5.5 + 10)}
                      y={-9}
                      width={Math.max(56, badge.length * 11 + 20)}
                      height={18}
                      rx={9}
                      fill={isActive ? activeEdgeColor : dark ? "#334155" : "#e2e8f0"}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10}
                      fontWeight={600}
                      fill={isActive ? "#ffffff" : dark ? "#e2e8f0" : "#334155"}
                    >
                      {badge}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Step Explanation */}
      <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)]/80 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            第 {stepIdx + 1} 步：{currentStep.title}
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {stepIdx + 1} / {steps.length}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          {currentStep.description}
        </p>
      </div>

      {block.caption && (
        <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
          {block.caption}
        </p>
      )}
    </div>
  );
}

export function AnimationCard({ block }: { block: AnimationBlock }) {
  if (block.mode === "weight_arcs") {
    return <WeightArcsAnimation block={block} />;
  }
  return <FlowStepsAnimation block={block} />;
}
