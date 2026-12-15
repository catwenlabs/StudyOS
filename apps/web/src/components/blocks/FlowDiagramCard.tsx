import { useId, useMemo, useState } from "react";
import dagre from "dagre";
import type { DiagramEdge, DiagramNode, DiagramNodeKind } from "@studyos/protocol";
import { useIsDarkMode } from "@/components/theme/ThemeProvider";

interface FlowDiagramCardProps {
  title: string;
  direction?: "TB" | "LR";
  nodes: DiagramNode[];
  edges?: DiagramEdge[];
  caption?: string;
}

interface LayoutNode {
  id: string;
  labelLines: string[];
  sublabelLines: string[];
  kind: DiagramNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LayoutEdge {
  key: string;
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
  path: string;
  labelX: number;
  labelY: number;
  labelWidth: number;
}

function charVisualWeight(ch: string): number {
  return /[\u0000-\u00ff]/.test(ch) ? 0.56 : 1.0;
}

function measureVisualWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += charVisualWeight(ch);
  }
  return w;
}

function wrapText(text: string, maxUnits: number): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const lines: string[] = [];
  let current = "";
  let currentWidth = 0;

  for (const ch of normalized) {
    const cw = charVisualWeight(ch);
    if (current && currentWidth + cw > maxUnits) {
      lines.push(current.trim());
      current = ch === " " ? "" : ch;
      currentWidth = ch === " " ? 0 : cw;
    } else {
      current += ch;
      currentWidth += cw;
    }
  }
  if (current.trim()) {
    lines.push(current.trim());
  }
  return lines;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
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
    if (i === 1) {
      d += ` L ${mx1} ${my1}`;
    }
    d += ` Q ${curr.x} ${curr.y} ${mx2} ${my2}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function getMidpoint(points: Array<{ x: number; y: number }>): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
  }
  const half = totalLen / 2;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= half) {
      const ratio = segLens[i] === 0 ? 0.5 : (half - acc) / segLens[i];
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      };
    }
    acc += segLens[i];
  }
  return points[Math.floor(points.length / 2)];
}

function getNodePalette(kind: DiagramNodeKind, dark: boolean) {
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
    case "highlight":
      return dark
        ? { fill: "#1e1b4b", stroke: "#818cf8", text: "#eef2ff", sub: "#c7d2fe" }
        : { fill: "#eef2ff", stroke: "#6366f1", text: "#312e81", sub: "#4f46e5" };
    default:
      return dark
        ? { fill: "#1e293b", stroke: "#475569", text: "#f1f5f9", sub: "#94a3b8" }
        : { fill: "#ffffff", stroke: "#cbd5e1", text: "#0f172a", sub: "#64748b" };
  }
}

export function FlowDiagramCard({
  title,
  direction = "TB",
  nodes,
  edges = [],
  caption,
}: FlowDiagramCardProps) {
  const dark = useIsDarkMode();
  const markerBaseId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const layout = useMemo(() => {
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    const isHorizontal = direction === "LR";
    g.setGraph({
      rankdir: isHorizontal ? "LR" : "TB",
      nodesep: isHorizontal ? 32 : 36,
      ranksep: isHorizontal ? 54 : 46,
      edgesep: 18,
      marginx: 24,
      marginy: 24,
    });

    const nodeMeta = new Map<
      string,
      {
        labelLines: string[];
        sublabelLines: string[];
        kind: DiagramNodeKind;
        width: number;
        height: number;
      }
    >();

    for (const node of nodes) {
      const labelLines = wrapText(node.label, isHorizontal ? 11 : 14);
      const sublabelLines = node.sublabel
        ? wrapText(node.sublabel, isHorizontal ? 14 : 17)
        : [];

      const maxLabelUnits = Math.max(
        ...labelLines.map(measureVisualWidth),
        4
      );
      const maxSubUnits =
        sublabelLines.length > 0
          ? Math.max(...sublabelLines.map(measureVisualWidth))
          : 0;

      const textPx = Math.max(maxLabelUnits * 14, maxSubUnits * 11.5);
      const width = Math.max(128, Math.min(250, Math.ceil(textPx + 36)));
      const height =
        22 +
        labelLines.length * 20 +
        (sublabelLines.length > 0 ? 6 + sublabelLines.length * 16 : 0);

      const kind: DiagramNodeKind = node.kind ?? "default";
      nodeMeta.set(node.id, {
        labelLines,
        sublabelLines,
        kind,
        width,
        height,
      });
      g.setNode(node.id, { width, height });
    }

    const validEdges = edges.filter(
      (e) => nodeMeta.has(e.from) && nodeMeta.has(e.to)
    );
    for (const edge of validEdges) {
      g.setEdge(edge.from, edge.to, {
        label: edge.label ?? "",
        minlen: 1,
      });
    }

    dagre.layout(g);

    const layoutNodes: LayoutNode[] = [];
    let maxX = 240;
    let maxY = 140;

    for (const node of nodes) {
      const pos = g.node(node.id);
      const meta = nodeMeta.get(node.id);
      if (!pos || !meta) continue;
      layoutNodes.push({
        id: node.id,
        labelLines: meta.labelLines,
        sublabelLines: meta.sublabelLines,
        kind: meta.kind,
        x: pos.x,
        y: pos.y,
        width: meta.width,
        height: meta.height,
      });
      maxX = Math.max(maxX, pos.x + meta.width / 2 + 28);
      maxY = Math.max(maxY, pos.y + meta.height / 2 + 28);
    }

    const layoutEdges: LayoutEdge[] = [];
    validEdges.forEach((edge, idx) => {
      const edgeLayout = g.edge(edge.from, edge.to);
      if (!edgeLayout?.points?.length) return;
      const mid = getMidpoint(edgeLayout.points);
      const labelWidth = edge.label
        ? Math.max(36, Math.ceil(measureVisualWidth(edge.label) * 11.5 + 18))
        : 0;
      if (edge.label) {
        maxX = Math.max(maxX, mid.x + labelWidth / 2 + 16);
        maxY = Math.max(maxY, mid.y + 18);
      }
      layoutEdges.push({
        key: `${edge.from}-${edge.to}-${idx}`,
        from: edge.from,
        to: edge.to,
        label: edge.label,
        dashed: edge.style === "dashed",
        path: buildSmoothPath(edgeLayout.points),
        labelX: mid.x,
        labelY: mid.y,
        labelWidth,
      });
    });

    return {
      width: Math.ceil(maxX),
      height: Math.ceil(maxY),
      nodes: layoutNodes,
      edges: layoutEdges,
    };
  }, [nodes, edges, direction]);

  const connectedNodeIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const set = new Set<string>([hoveredNodeId]);
    for (const edge of layout.edges) {
      if (edge.from === hoveredNodeId) set.add(edge.to);
      if (edge.to === hoveredNodeId) set.add(edge.from);
    }
    return set;
  }, [hoveredNodeId, layout.edges]);

  const edgeStroke = dark ? "#64748b" : "#94a3b8";
  const edgeActiveStroke = dark ? "#60a5fa" : "#2563eb";
  const labelBg = dark ? "#0f172a" : "#f8fafc";
  const labelBorder = dark ? "#334155" : "#cbd5e1";
  const labelText = dark ? "#cbd5e1" : "#475569";

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          {title}
        </p>
        <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
          {nodes.length} 个节点
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg bg-[var(--bg-page)]/60 p-2">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          style={{
            width: "100%",
            maxWidth: `${Math.max(layout.width, 480)}px`,
            height: "auto",
            display: "block",
            margin: "0 auto",
          }}
          role="img"
          aria-label={title}
        >
          <defs>
            <marker
              id={`arrow-${markerBaseId}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={edgeStroke} />
            </marker>
            <marker
              id={`arrow-active-${markerBaseId}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={edgeActiveStroke} />
            </marker>
          </defs>

          {/* Edges */}
          {layout.edges.map((edge) => {
            const isHighlighted =
              hoveredNodeId === edge.from || hoveredNodeId === edge.to;
            const dimmed = Boolean(hoveredNodeId && !isHighlighted);
            return (
              <g
                key={edge.key}
                style={{
                  opacity: dimmed ? 0.28 : 1,
                  transition: "opacity 150ms ease",
                }}
              >
                <path
                  d={edge.path}
                  fill="none"
                  stroke={isHighlighted ? edgeActiveStroke : edgeStroke}
                  strokeWidth={isHighlighted ? 2 : 1.5}
                  strokeDasharray={edge.dashed ? "5 4" : undefined}
                  markerEnd={`url(#${isHighlighted ? `arrow-active-${markerBaseId}` : `arrow-${markerBaseId}`})`}
                />
                {edge.label && (
                  <g transform={`translate(${edge.labelX}, ${edge.labelY})`}>
                    <rect
                      x={-edge.labelWidth / 2}
                      y={-11}
                      width={edge.labelWidth}
                      height={22}
                      rx={11}
                      fill={labelBg}
                      stroke={isHighlighted ? edgeActiveStroke : labelBorder}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={11}
                      fontWeight={500}
                      fill={isHighlighted ? edgeActiveStroke : labelText}
                    >
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {layout.nodes.map((node) => {
            const palette = getNodePalette(node.kind, dark);
            const isPill = node.kind === "start" || node.kind === "end";
            const isDecision = node.kind === "decision";
            const radius = isPill ? Math.min(node.height / 2, 24) : 12;
            const isHovered = hoveredNodeId === node.id;
            const dimmed = Boolean(
              connectedNodeIds && !connectedNodeIds.has(node.id)
            );

            const totalTextHeight =
              node.labelLines.length * 20 +
              (node.sublabelLines.length > 0
                ? 6 + node.sublabelLines.length * 16
                : 0);
            const startY = -totalTextHeight / 2 + 11;

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                style={{
                  cursor: "default",
                  opacity: dimmed ? 0.35 : 1,
                  transition: "opacity 150ms ease",
                }}
              >
                <rect
                  x={-node.width / 2}
                  y={-node.height / 2}
                  width={node.width}
                  height={node.height}
                  rx={radius}
                  ry={radius}
                  fill={palette.fill}
                  stroke={isHovered ? edgeActiveStroke : palette.stroke}
                  strokeWidth={
                    isHovered || node.kind === "highlight" || isDecision
                      ? 2
                      : 1.5
                  }
                />

                {isDecision && (
                  <polygon
                    points="0,-5 5,0 0,5 -5,0"
                    transform={`translate(${-node.width / 2 + 13}, ${-node.height / 2 + 13})`}
                    fill={palette.stroke}
                  />
                )}

                {node.labelLines.map((line, i) => (
                  <text
                    key={`l-${i}`}
                    x={0}
                    y={startY + i * 20}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={13.5}
                    fontWeight={600}
                    fill={palette.text}
                  >
                    {line}
                  </text>
                ))}

                {node.sublabelLines.map((line, i) => (
                  <text
                    key={`s-${i}`}
                    x={0}
                    y={startY + node.labelLines.length * 20 + 4 + i * 16}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={11.5}
                    fontWeight={400}
                    fill={palette.sub}
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {caption && (
        <p className="mt-2.5 text-center text-xs text-[var(--text-secondary)]">
          {caption}
        </p>
      )}
    </div>
  );
}
