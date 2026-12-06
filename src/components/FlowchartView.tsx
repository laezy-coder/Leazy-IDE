'use client'

import { useMemo, useState } from 'react'
import type { FlowGraph, FlowNode } from '@/lib/flowchart-types'
import { FLOW_CONSTS, layoutEdge, statusStrokeVar } from '@/lib/flowchart-types'

/** 节点类型配色：全部走 CSS 变量，明暗主题自适应（不写死 hex）。 */
export const NODE_COLORS: Record<FlowNode['type'], { fill: string; stroke: string; text: string }> = {
  start: { fill: 'var(--flow-done)', stroke: 'var(--flow-done)', text: 'var(--on-color)' },
  end: { fill: 'var(--flow-error)', stroke: 'var(--flow-error)', text: 'var(--on-color)' },
  task: { fill: 'var(--bg-elevated)', stroke: 'var(--line)', text: 'var(--fg)' },
  decision: { fill: 'var(--bg-panel)', stroke: 'var(--warn)', text: 'var(--fg)' },
  io: { fill: 'var(--bg-panel)', stroke: 'var(--accent)', text: 'var(--fg)' },
}

interface FlowchartViewProps {
  graph: FlowGraph
  mini?: boolean
  onNodeClick?: (node: FlowNode) => void
  /** 外部高亮的节点 id（如编辑器标签反查）。 */
  highlightId?: string | null
}

export function FlowchartView({ graph, mini = false, onNodeClick, highlightId }: FlowchartViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { minX, minY, width, height } = useMemo(() => {
    if (graph.nodes.length === 0) return { minX: 0, minY: 0, width: 400, height: 300 }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const n of graph.nodes) {
      minX = Math.min(minX, n.x - FLOW_CONSTS.NODE_W / 2)
      minY = Math.min(minY, n.y - FLOW_CONSTS.NODE_H / 2)
      maxX = Math.max(maxX, n.x + FLOW_CONSTS.NODE_W / 2)
      maxY = Math.max(maxY, n.y + FLOW_CONSTS.NODE_H / 2)
    }
    const pad = 40
    return { minX: minX - pad, minY: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 }
  }, [graph])

  const nodeMap = useMemo(() => {
    const m = new Map<string, FlowNode>()
    for (const n of graph.nodes) m.set(n.id, n)
    return m
  }, [graph])

  const fontSize = mini ? 7 : 12
  const nodeW = mini ? FLOW_CONSTS.NODE_W * 0.55 : FLOW_CONSTS.NODE_W
  const nodeH = mini ? FLOW_CONSTS.NODE_H * 0.55 : FLOW_CONSTS.NODE_H

  return (
    <svg
      viewBox={`${minX} ${minY} ${width} ${height}`}
      width="100%"
      height="100%"
      style={{ display: 'block' }}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <marker
          id={mini ? 'arrow-mini' : 'arrow-detail'}
          markerWidth={mini ? 6 : 10}
          markerHeight={mini ? 6 : 10}
          refX={mini ? 6 : 10}
          refY={mini ? 3 : 5}
          orient="auto"
        >
          <path d={mini ? 'M0,0 L6,3 L0,6 Z' : 'M0,0 L10,5 L0,10 Z'} fill="var(--fg-subtle)" />
        </marker>
      </defs>

      {graph.edges.map((edge, i) => {
        const from = nodeMap.get(edge.from)
        const to = nodeMap.get(edge.to)
        if (!from || !to) return null

        const layout = layoutEdge(from, to, { width: nodeW, height: nodeH })

        return (
          <g key={`edge-${i}`}>
            <path
              d={layout.path}
              fill="none"
              stroke="var(--fg-subtle)"
              strokeWidth={mini ? 0.8 : 1.5}
              markerEnd={`url(#${mini ? 'arrow-mini' : 'arrow-detail'})`}
            />
            {edge.label && !mini && (
              <g>
                <rect
                  x={layout.labelX - edge.label.length * 3.5 - 3}
                  y={layout.labelY - 8}
                  width={edge.label.length * 7 + 6}
                  height={16}
                  rx={3}
                  fill="var(--bg-panel)"
                  stroke="var(--line)"
                  strokeWidth={0.5}
                />
                <text
                  x={layout.labelX}
                  y={layout.labelY + 4}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--fg-muted)"
                >
                  {edge.label}
                </text>
              </g>
            )}
          </g>
        )
      })}

      {graph.nodes.map((node) => {
        const colors = NODE_COLORS[node.type]
        const isDecision = node.type === 'decision'
        const isSelected = selectedId === node.id
        const isHighlighted = highlightId === node.id
        const status = node.status
        const active = status === 'active'
        return (
          <g
            key={node.id}
            onClick={() => {
              if (mini) return
              setSelectedId(node.id)
              onNodeClick?.(node)
            }}
            style={{ cursor: mini ? 'default' : 'pointer' }}
          >
            {isDecision ? (
              <polygon
                points={`${node.x},${node.y - nodeH / 2} ${node.x + nodeW / 2},${node.y} ${node.x},${node.y + nodeH / 2} ${node.x - nodeW / 2},${node.y}`}
                fill={colors.fill}
                stroke={isSelected || isHighlighted ? 'var(--accent)' : active ? 'var(--flow-active)' : colors.stroke}
                strokeWidth={isSelected || isHighlighted ? 2.5 : active ? 2 : 1.5}
              />
            ) : (
              <rect
                x={node.x - nodeW / 2}
                y={node.y - nodeH / 2}
                width={nodeW}
                height={nodeH}
                rx={node.type === 'start' || node.type === 'end' ? nodeH / 2 : 6}
                fill={colors.fill}
                stroke={isSelected || isHighlighted ? 'var(--accent)' : active ? 'var(--flow-active)' : colors.stroke}
                strokeWidth={isSelected || isHighlighted ? 2.5 : active ? 2 : 1.5}
              />
            )}
            <text
              x={node.x}
              y={node.y + fontSize * 0.35}
              textAnchor="middle"
              fontSize={fontSize}
              fill={colors.text}
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              {node.label.length > (mini ? 8 : 16) ? node.label.slice(0, (mini ? 8 : 16)) + '…' : node.label}
            </text>
            {status && (
              <circle
                cx={node.x + nodeW / 2 - 5}
                cy={node.y - nodeH / 2 + 5}
                r={mini ? 2.5 : 4}
                fill={statusStrokeVar(status)}
                stroke="var(--bg-base)"
                strokeWidth={1}
                style={{ pointerEvents: 'none' }}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}