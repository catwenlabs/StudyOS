"use client";

import { useMemo } from "react";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import dagre from "dagre";
import type { KnowledgeEdgeDto, KnowledgeNodeDto } from "@studyos/protocol";

interface YouthLearningGraphProps {
  nodes: KnowledgeNodeDto[];
  edges: KnowledgeEdgeDto[];
  selectedNodeId: string | null;
  onSelectNode: (node: KnowledgeNodeDto) => void;
  compact?: boolean;
}

const STATUS_STYLE: Record<
  KnowledgeNodeDto["status"],
  { bg: string; border: string; badge: string; text: string }
> = {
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

export function YouthLearningGraph({
  nodes,
  edges,
  selectedNodeId,
  onSelectNode,
  compact = false,
}: YouthLearningGraphProps) {
  const { flowNodes, flowEdges } = useMemo(() => {
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({
      rankdir: compact ? "TB" : "LR",
      nodesep: compact ? 36 : 50,
      ranksep: compact ? 60 : 90,
    });

    const width = compact ? 185 : 210;
    const height = compact ? 68 : 76;

    for (const n of nodes) {
      g.setNode(n.id, { width, height });
    }
    for (const e of edges) {
      if (e.edgeType === "PREREQUISITE") {
        g.setEdge(e.sourceNodeId, e.targetNodeId);
      }
    }

    dagre.layout(g);

    const laidOutNodes: Node[] = nodes.map((n, index) => {
      const pos = g.node(n.id) ?? { x: (index % 3) * 240, y: Math.floor(index / 3) * 110 };
      const st = STATUS_STYLE[n.status];
      const isSelected = n.id === selectedNodeId;
      return {
        id: n.id,
        position: { x: pos.x - width / 2, y: pos.y - height / 2 },
        data: {
          label: (
            <div className="text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-slate-900">
                  {n.title}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px]">
                <span style={{ color: st.text }} className="font-medium">
                  {st.badge}
                </span>
                <span className="text-slate-500">{n.masteryScore}%</span>
              </div>
            </div>
          ),
        },
        style: {
          width,
          background: st.bg,
          border: isSelected ? `2.5px solid #2563eb` : `1.5px solid ${st.border}`,
          borderRadius: 12,
          padding: "10px 12px",
          boxShadow: isSelected
            ? "0 0 0 3px rgba(37, 99, 235, 0.15)"
            : "0 1px 2px rgba(15, 23, 42, 0.06)",
          cursor: "pointer",
        },
      };
    });

    const laidOutEdges: Edge[] = edges.map((e) => {
      const isRelated = e.edgeType === "RELATED";
      return {
        id: e.id,
        source: e.sourceNodeId,
        target: e.targetNodeId,
        label: e.label ?? undefined,
        animated: false,
        style: isRelated
          ? { stroke: "#8b5cf6", strokeDasharray: "5 5", strokeWidth: 1.5 }
          : { stroke: "#64748b", strokeWidth: 1.8 },
        labelStyle: { fontSize: 10, fill: "#64748b" },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isRelated ? "#8b5cf6" : "#64748b",
        },
      };
    });

    return { flowNodes: laidOutNodes, flowEdges: laidOutEdges };
  }, [nodes, edges, selectedNodeId, compact]);

  return (
    <div
      className={`w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 ${
        compact ? "h-[420px]" : "h-[560px]"
      }`}
    >
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        onNodeClick={(_evt, flowNode) => {
          const matched = nodes.find((n) => n.id === flowNode.id);
          if (matched) onSelectNode(matched);
        }}
      >
        <Background gap={18} color="#e2e8f0" />
        <Controls />
        {!compact && <MiniMap zoomable pannable />}
      </ReactFlow>
    </div>
  );
}
