import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge,
  type FitViewOptions,
  type Node,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dagre from "dagre";
import type { KnowledgeEdgeDto, KnowledgeNodeDto } from "@studyos/protocol";
import { useIsDarkMode } from "@/components/theme/ThemeProvider";

interface YouthLearningGraphProps {
  nodes: KnowledgeNodeDto[];
  edges: KnowledgeEdgeDto[];
  selectedNodeId: string | null;
  onSelectNode: (node: KnowledgeNodeDto) => void;
  onClearSelection?: () => void;
  compact?: boolean;
  overlay?: ReactNode;
  overlayAriaLabel?: string;
  fullscreen?: boolean;
  onFullscreenChange?: (fullscreen: boolean) => void;
}

type StatusStyleMap = Record<
  KnowledgeNodeDto["status"],
  { bg: string; border: string; badge: string; text: string }
>;

const LIGHT_STATUS_STYLE: StatusStyleMap = {
  NOT_STARTED: {
    bg: "#ffffff",
    border: "#cbd5e1",
    badge: "未开始",
    text: "#475569",
  },
  IN_PROGRESS: {
    bg: "#eff6ff",
    border: "#3b82f6",
    badge: "学习中",
    text: "#1d4ed8",
  },
  NEEDS_REVIEW: {
    bg: "#fffbeb",
    border: "#f59e0b",
    badge: "需巩固",
    text: "#b45309",
  },
  MASTERED: {
    bg: "#ecfdf5",
    border: "#10b981",
    badge: "已掌握",
    text: "#047857",
  },
  SKIPPED: {
    bg: "#f1f5f9",
    border: "#94a3b8",
    badge: "已跳过",
    text: "#64748b",
  },
};

const DARK_STATUS_STYLE: StatusStyleMap = {
  NOT_STARTED: {
    bg: "#141d2e",
    border: "#475569",
    badge: "未开始",
    text: "#cbd5e1",
  },
  IN_PROGRESS: {
    bg: "#172554",
    border: "#60a5fa",
    badge: "学习中",
    text: "#93c5fd",
  },
  NEEDS_REVIEW: {
    bg: "#451a03",
    border: "#f59e0b",
    badge: "需巩固",
    text: "#fcd34d",
  },
  MASTERED: {
    bg: "#064e3b",
    border: "#34d399",
    badge: "已掌握",
    text: "#6ee7b7",
  },
  SKIPPED: {
    bg: "#1e293b",
    border: "#64748b",
    badge: "已跳过",
    text: "#94a3b8",
  },
};

export function YouthLearningGraph({
  nodes,
  edges,
  selectedNodeId,
  onSelectNode,
  onClearSelection,
  compact = false,
  overlay,
  overlayAriaLabel = "节点详情",
  fullscreen,
  onFullscreenChange,
}: YouthLearningGraphProps) {
  const isDark = useIsDarkMode();
  const [uncontrolledFullscreen, setUncontrolledFullscreen] = useState(false);
  const isControlledFullscreen = fullscreen !== undefined;
  const fullscreenActive = isControlledFullscreen
    ? fullscreen
    : uncontrolledFullscreen;
  const useCompactLayout = compact && !fullscreenActive;
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const prevFullscreenRef = useRef(fullscreenActive);
  const onFullscreenChangeRef = useRef(onFullscreenChange);
  onFullscreenChangeRef.current = onFullscreenChange;

  const setFullscreen = useCallback(
    (next: boolean) => {
      if (!isControlledFullscreen) {
        setUncontrolledFullscreen(next);
      }
      onFullscreenChangeRef.current?.(next);
    },
    [isControlledFullscreen]
  );

  const fitViewOptions = useMemo<FitViewOptions>(
    () => ({
      padding: 0.2,
      minZoom: useCompactLayout ? 0.55 : 0.75,
      maxZoom: 0.95,
    }),
    [useCompactLayout]
  );

  const controlsFitViewOptions = useMemo<FitViewOptions>(
    () => ({
      padding: 0.2,
      maxZoom: 0.95,
    }),
    []
  );

  useEffect(() => {
    if (!fullscreenActive) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [fullscreenActive, setFullscreen]);

  useEffect(() => {
    if (prevFullscreenRef.current === fullscreenActive) return;
    prevFullscreenRef.current = fullscreenActive;

    const instance = rfInstanceRef.current;
    if (!instance) return;

    let innerRafId: number | null = null;
    const outerRafId = window.requestAnimationFrame(() => {
      innerRafId = window.requestAnimationFrame(() => {
        void instance.fitView({
          ...fitViewOptions,
          duration: 200,
        });
      });
    });
    return () => {
      window.cancelAnimationFrame(outerRafId);
      if (innerRafId !== null) {
        window.cancelAnimationFrame(innerRafId);
      }
    };
  }, [fullscreenActive, fitViewOptions]);

  const { flowNodes, flowEdges } = useMemo(() => {
    const statusPalette = isDark ? DARK_STATUS_STYLE : LIGHT_STATUS_STYLE;
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({
      rankdir: useCompactLayout ? "TB" : "LR",
      nodesep: useCompactLayout ? 36 : 50,
      ranksep: useCompactLayout ? 60 : 90,
    });

    const width = useCompactLayout ? 185 : 210;
    const height = useCompactLayout ? 68 : 76;

    for (const n of nodes) {
      g.setNode(n.id, { width, height });
    }
    for (const e of edges) {
      if (e.edgeType === "PREREQUISITE") {
        g.setEdge(e.sourceNodeId, e.targetNodeId);
      }
    }

    dagre.layout(g);

    const selectedBorder = isDark ? "#60a5fa" : "#2563eb";
    const selectedShadow = isDark
      ? "0 0 0 3px rgba(96, 165, 250, 0.28)"
      : "0 0 0 3px rgba(37, 99, 235, 0.15)";
    const baseShadow = isDark
      ? "0 2px 6px rgba(0, 0, 0, 0.35)"
      : "0 1px 2px rgba(15, 23, 42, 0.06)";

    const laidOutNodes: Node[] = nodes.map((n, index) => {
      const pos = g.node(n.id) ?? {
        x: (index % 3) * 240,
        y: Math.floor(index / 3) * 110,
      };
      const st = statusPalette[n.status];
      const isSelected = n.id === selectedNodeId;
      return {
        id: n.id,
        position: { x: pos.x - width / 2, y: pos.y - height / 2 },
        data: {
          label: (
            <div className="text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {n.title}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px]">
                <span style={{ color: st.text }} className="font-medium">
                  {st.badge}
                </span>
                <span className="text-[var(--text-secondary)]">
                  {n.masteryScore}%
                </span>
              </div>
            </div>
          ),
        },
        style: {
          width,
          background: st.bg,
          border: isSelected
            ? `2.5px solid ${selectedBorder}`
            : `1.5px solid ${st.border}`,
          borderRadius: 12,
          padding: "10px 12px",
          boxShadow: isSelected ? selectedShadow : baseShadow,
          cursor: "pointer",
        },
      };
    });

    const relatedStroke = isDark ? "#a78bfa" : "#8b5cf6";
    const prereqStroke = isDark ? "#94a3b8" : "#64748b";
    const labelColor = isDark ? "#cbd5e1" : "#64748b";
    const labelBg = isDark ? "#0b1220" : "#f8fafc";

    const laidOutEdges: Edge[] = edges.map((e) => {
      const isRelated = e.edgeType === "RELATED";
      return {
        id: e.id,
        source: e.sourceNodeId,
        target: e.targetNodeId,
        label: e.label ?? undefined,
        animated: false,
        style: isRelated
          ? { stroke: relatedStroke, strokeDasharray: "5 5", strokeWidth: 1.5 }
          : { stroke: prereqStroke, strokeWidth: 1.8 },
        labelStyle: { fontSize: 10, fill: labelColor },
        labelBgStyle: { fill: labelBg, fillOpacity: 0.85 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isRelated ? relatedStroke : prereqStroke,
        },
      };
    });

    return { flowNodes: laidOutNodes, flowEdges: laidOutEdges };
  }, [nodes, edges, selectedNodeId, useCompactLayout, isDark]);

  const overlayElement =
    !compact && overlay ? (
      <aside
        aria-label={overlayAriaLabel}
        className={
          fullscreenActive
            ? "absolute right-0 bottom-0 left-0 z-10 max-h-[min(70vh,calc(100%-3.75rem))] overflow-y-auto rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xl md:top-14 md:right-3 md:bottom-auto md:left-auto md:w-[400px] md:max-h-[calc(100%-4.5rem)] md:rounded-2xl md:border"
            : "fixed right-0 bottom-0 left-0 z-10 max-h-[70vh] overflow-y-auto rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xl md:top-20 md:right-6 md:bottom-auto md:left-auto md:w-[400px] md:max-h-[calc(100vh-6rem)] md:rounded-2xl md:border"
        }
      >
        {overlay}
      </aside>
    ) : null;

  return (
    <>
      {fullscreenActive && (
        <div
          className={
            compact ? "h-[420px] w-full" : "h-[70vh] min-h-[560px] w-full"
          }
          aria-hidden="true"
        />
      )}
      {fullscreenActive && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs dark:bg-black/70"
          onClick={() => setFullscreen(false)}
          aria-hidden="true"
        />
      )}
      <div
        role={fullscreenActive ? "dialog" : undefined}
        aria-modal={fullscreenActive || undefined}
        aria-label={fullscreenActive ? "全屏学习图谱" : undefined}
        className={
          fullscreenActive
            ? "fixed inset-4 z-50 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)] shadow-2xl"
            : `w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)] ${
                compact ? "h-[420px]" : "h-[70vh] min-h-[560px]"
              }`
        }
      >
        <div className="relative h-full w-full">
          <button
            type="button"
            onClick={() => setFullscreen(!fullscreenActive)}
            title={fullscreenActive ? "退出全屏 (Esc)" : "全屏查看图谱"}
            aria-label={fullscreenActive ? "退出全屏" : "全屏查看图谱"}
            className="absolute top-3 right-3 z-20 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-xs backdrop-blur-xs hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {fullscreenActive ? (
              <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {fullscreenActive ? "退出全屏" : "全屏"}
            </span>
          </button>
          <ReactFlow
            colorMode={isDark ? "dark" : "light"}
            nodes={flowNodes}
            edges={flowEdges}
            minZoom={0.25}
            maxZoom={2}
            fitView
            fitViewOptions={fitViewOptions}
            onInit={(instance) => {
              rfInstanceRef.current = instance;
            }}
            onNodeClick={(_evt, flowNode) => {
              const matched = nodes.find((n) => n.id === flowNode.id);
              if (matched) onSelectNode(matched);
            }}
            onPaneClick={() => {
              onClearSelection?.();
            }}
          >
            <Background gap={18} color={isDark ? "#263348" : "#e2e8f0"} />
            <Controls fitViewOptions={controlsFitViewOptions} />
            {!useCompactLayout && (
              <MiniMap
                zoomable
                pannable
                maskColor={isDark ? "rgba(11, 18, 32, 0.72)" : undefined}
                nodeColor={isDark ? "#334155" : "#cbd5e1"}
              />
            )}
          </ReactFlow>
          {fullscreenActive && overlayElement}
        </div>
      </div>
      {!fullscreenActive && overlayElement}
    </>
  );
}
