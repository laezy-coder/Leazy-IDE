'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  FlowAnchorDirection,
  FlowGraph,
  FlowNode,
  FlowNodeType,
  FlowSelection,
} from '@/lib/flowchart-types'
import {
  ANCHOR_DIRECTIONS,
  buildAnchorPath,
  computeActiveHighlight,
  FLOW_CONSTS,
  getAnchorPoint,
  hitTestNode,
  isValidNodeType,
  layoutEdge,
  nearestAnchor,
  statusStrokeVar,
} from '@/lib/flowchart-types'
import { NODE_COLORS } from './FlowchartView'
import { FLOW_DRAG_MIME } from './FlowNodePalette'

const ORIGIN_PAD = 240
const MIN_CANVAS_W = 640
const MIN_CANVAS_H = 480

interface FlowLinkState {
  fromId: string
  fromDirection: FlowAnchorDirection
  start: { x: number; y: number }
  end: { x: number; y: number }
  endDirection: FlowAnchorDirection
  targetNodeId: string | null
}

interface FlowCanvasProps {
  graph: FlowGraph
  selection: FlowSelection
  onSelect: (selection: FlowSelection) => void
  onMoveNode: (id: string, x: number, y: number) => void
  onMoveEnd: () => void
  onConnect: (from: string, to: string) => void
  onAddAt: (type: FlowNodeType, x: number, y: number) => void
  /** 双击节点时执行绑定动作。 */
  onNodeActivate?: (node: FlowNode) => void
  /** 外部高亮的节点 id（如编辑器标签反查）。 */
  highlightNodeId?: string | null
}

/** 未吸附到目标锚点时，按鼠标相对位置推断连线进入方向。 */
function inferEndDirection(
  from: { x: number; y: number },
  to: { x: number; y: number },
): FlowAnchorDirection {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'left' : 'right'
  return dy >= 0 ? 'top' : 'bottom'
}

export function FlowCanvas({
  graph,
  selection,
  onSelect,
  onMoveNode,
  onMoveEnd,
  onConnect,
  onAddAt,
  onNodeActivate,
  highlightNodeId,
}: FlowCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number; moved: boolean } | null>(null)
  const linkingRef = useRef<{ fromId: string; fromDirection: FlowAnchorDirection } | null>(null)
  const [linkState, setLinkState] = useState<FlowLinkState | null>(null)
  const [hoverAnchor, setHoverAnchor] = useState<{
    nodeId: string
    direction: FlowAnchorDirection
  } | null>(null)

  const graphRef = useRef(graph)
  useEffect(() => {
    graphRef.current = graph
  }, [graph])

  const originRef = useRef<{ x: number; y: number } | null>(null)
  if (originRef.current === null) {
    let minX = Infinity
    let minY = Infinity
    for (const n of graph.nodes) {
      minX = Math.min(minX, n.x - FLOW_CONSTS.NODE_W / 2)
      minY = Math.min(minY, n.y - FLOW_CONSTS.NODE_H / 2)
    }
    originRef.current = {
      x: (minX === Infinity ? 0 : minX) - ORIGIN_PAD,
      y: (minY === Infinity ? 0 : minY) - ORIGIN_PAD,
    }
  }
  const origin = originRef.current

  const canvas = useMemo(() => {
    let maxX = origin.x + MIN_CANVAS_W
    let maxY = origin.y + MIN_CANVAS_H
    for (const n of graph.nodes) {
      maxX = Math.max(maxX, n.x + FLOW_CONSTS.NODE_W / 2 + ORIGIN_PAD)
      maxY = Math.max(maxY, n.y + FLOW_CONSTS.NODE_H / 2 + ORIGIN_PAD)
    }
    return { width: maxX - origin.x, height: maxY - origin.y }
  }, [graph.nodes, origin])

  const nodeMap = useMemo(() => {
    const m = new Map<string, FlowNode>()
    for (const n of graph.nodes) m.set(n.id, n)
    return m
  }, [graph.nodes])

  /** active 沿入边高亮集合（与外部高亮合并）。 */
  const activeHighlight = useMemo(() => computeActiveHighlight(graph), [graph])

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect) return { x: 0, y: 0 }
      return { x: clientX - rect.left + origin.x, y: clientY - rect.top + origin.y }
    },
    [origin],
  )

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const link = linkingRef.current
      if (link) {
        const w = toWorld(e.clientX, e.clientY)
        const fromNode = graphRef.current.nodes.find((n) => n.id === link.fromId)
        const start = fromNode ? getAnchorPoint(fromNode, link.fromDirection) : w
        const targetNode = hitTestNode(graphRef.current.nodes, w.x, w.y, link.fromId)
        if (targetNode) {
          const near = nearestAnchor(targetNode, w)
          setLinkState({
            fromId: link.fromId,
            fromDirection: link.fromDirection,
            start,
            end: near.point,
            endDirection: near.direction,
            targetNodeId: targetNode.id,
          })
          setHoverAnchor({ nodeId: targetNode.id, direction: near.direction })
        } else {
          setLinkState({
            fromId: link.fromId,
            fromDirection: link.fromDirection,
            start,
            end: w,
            endDirection: inferEndDirection(start, w),
            targetNodeId: null,
          })
          setHoverAnchor(null)
        }
        return
      }
      const drag = dragRef.current
      if (!drag) return
      drag.moved = true
      const w = toWorld(e.clientX, e.clientY)
      onMoveNode(drag.id, Math.round(w.x - drag.offsetX), Math.round(w.y - drag.offsetY))
    }
    const onUp = (e: PointerEvent) => {
      const link = linkingRef.current
      if (link) {
        const w = toWorld(e.clientX, e.clientY)
        const targetNode = hitTestNode(graphRef.current.nodes, w.x, w.y, link.fromId)
        if (targetNode) onConnect(link.fromId, targetNode.id)
        linkingRef.current = null
        setLinkState(null)
        setHoverAnchor(null)
        return
      }
      const drag = dragRef.current
      if (drag?.moved) onMoveEnd()
      dragRef.current = null
    }
    const onBlur = () => {
      if (dragRef.current?.moved) onMoveEnd()
      dragRef.current = null
      linkingRef.current = null
      setLinkState(null)
      setHoverAnchor(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [toWorld, onMoveNode, onMoveEnd, onConnect])

  const handleNodePointerDown = (e: React.PointerEvent<SVGGElement>, node: FlowNode) => {
    if (e.button !== 0) return
    e.stopPropagation()
    onSelect({ kind: 'node', id: node.id })
    const w = toWorld(e.clientX, e.clientY)
    dragRef.current = {
      id: node.id,
      offsetX: w.x - node.x,
      offsetY: w.y - node.y,
      moved: false,
    }
  }

  const handleAnchorPointerDown = (
    e: React.PointerEvent<SVGCircleElement>,
    node: FlowNode,
    direction: FlowAnchorDirection,
  ) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    onSelect({ kind: 'node', id: node.id })
    linkingRef.current = { fromId: node.id, fromDirection: direction }
    const point = getAnchorPoint(node, direction)
    setLinkState({
      fromId: node.id,
      fromDirection: direction,
      start: point,
      end: point,
      endDirection: direction === 'left' ? 'right' : direction === 'right' ? 'left' : direction === 'top' ? 'bottom' : 'top',
      targetNodeId: null,
    })
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const type = e.dataTransfer.getData(FLOW_DRAG_MIME)
    if (!isValidNodeType(type)) return
    const w = toWorld(e.clientX, e.clientY)
    onAddAt(type, w.x, w.y)
  }

  return (
    <div
      className="h-full min-h-0 w-full overflow-auto bg-bg-base"
      onClick={(e) => {
        if (e.target === e.currentTarget) onSelect(null)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={handleDrop}
    >
      <svg
        ref={svgRef}
        width={canvas.width}
        height={canvas.height}
        style={{ display: 'block' }}
        onClick={() => onSelect(null)}
      >
        <defs>
          <pattern id="flow-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--line-subtle)" strokeWidth="1" />
          </pattern>
          <marker id="flow-arrow" markerWidth="10" markerHeight="10" refX="10" refY="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 Z" fill="var(--fg-subtle)" />
          </marker>
          <marker id="flow-arrow-active" markerWidth="10" markerHeight="10" refX="10" refY="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 Z" fill="var(--accent)" />
          </marker>
        </defs>

        <rect
          x={0}
          y={0}
          width={canvas.width}
          height={canvas.height}
          fill="url(#flow-grid)"
          onClick={(e) => {
            e.stopPropagation()
            onSelect(null)
          }}
        />

        <g transform={`translate(${-origin.x}, ${-origin.y})`}>
          {graph.edges.map((edge) => {
            const from = nodeMap.get(edge.from)
            const to = nodeMap.get(edge.to)
            if (!from || !to) return null
            const layout = layoutEdge(from, to)
            const selected =
              selection?.kind === 'edge' &&
              selection.from === edge.from &&
              selection.to === edge.to
            const key = `${edge.from}->${edge.to}`
            const activeEdge = activeHighlight.edgeKeys.has(key)
            const stroke = selected || activeEdge ? 'var(--accent)' : 'var(--fg-subtle)'
            const strokeWidth = selected ? 2.5 : activeEdge ? 2 : 1.5
            const marker = selected || activeEdge ? 'url(#flow-arrow-active)' : 'url(#flow-arrow)'
            return (
              <g key={key} style={{ cursor: 'pointer' }}>
                <path
                  d={layout.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect({ kind: 'edge', from: edge.from, to: edge.to })
                  }}
                />
                <path
                  d={layout.path}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  markerEnd={marker}
                  style={{ pointerEvents: 'none' }}
                />
                {edge.label && (
                  <g style={{ pointerEvents: 'none' }}>
                    <rect
                      x={layout.labelX - edge.label.length * 3.5 - 4}
                      y={layout.labelY - 9}
                      width={edge.label.length * 7 + 8}
                      height={18}
                      rx={3}
                      fill="var(--bg-panel)"
                      stroke={selected ? 'var(--accent)' : 'var(--line)'}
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

          {linkState && (() => {
            const geo = buildAnchorPath(
              linkState.start,
              linkState.fromDirection,
              linkState.end,
            )
            return (
              <path
                d={geo.path}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                markerEnd="url(#flow-arrow-active)"
                style={{ pointerEvents: 'none' }}
              />
            )
          })()}

          {graph.nodes.map((node) => {
            const colors = NODE_COLORS[node.type]
            const selected = selection?.kind === 'node' && selection.id === node.id
            const isActive = activeHighlight.nodeIds.has(node.id)
            const isExternal = highlightNodeId === node.id
            const hasStatus = node.status !== undefined && node.status !== 'idle'
            const emphasized = isExternal || isActive
            const w = FLOW_CONSTS.NODE_W
            const h = FLOW_CONSTS.NODE_H
            const stroke = selected
              ? 'var(--accent)'
              : isExternal
                ? 'var(--accent)'
                : isActive
                  ? 'var(--flow-active)'
                  : hasStatus
                    ? statusStrokeVar(node.status)
                    : colors.stroke
            const strokeWidth = selected || emphasized ? 2.5 : hasStatus ? 2 : 1.5
            const dotX = node.type === 'decision' ? node.x + w / 4 : node.x + w / 2 - 8
            const dotY = node.type === 'decision' ? node.y - h / 4 : node.y - h / 2 + 8
            return (
              <g
                key={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  onNodeActivate?.(node)
                }}
                style={{ cursor: 'grab' }}
              >
                {isExternal && (
                  <rect
                    x={node.x - w / 2 - 5}
                    y={node.y - h / 2 - 5}
                    width={w + 10}
                    height={h + 10}
                    rx={node.type === 'start' || node.type === 'end' ? (h + 10) / 2 : 9}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                    style={{ pointerEvents: 'none' }}
                  />
                )}
                {node.type === 'decision' ? (
                  <polygon
                    points={`${node.x},${node.y - h / 2} ${node.x + w / 2},${node.y} ${node.x},${node.y + h / 2} ${node.x - w / 2},${node.y}`}
                    fill={colors.fill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                  />
                ) : (
                  <rect
                    x={node.x - w / 2}
                    y={node.y - h / 2}
                    width={w}
                    height={h}
                    rx={node.type === 'start' || node.type === 'end' ? h / 2 : 6}
                    fill={colors.fill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                  />
                )}
                <text
                  x={node.x}
                  y={node.y + 4}
                  textAnchor="middle"
                  fontSize={12}
                  fill={colors.text}
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {node.label.length > 16 ? `${node.label.slice(0, 16)}…` : node.label}
                </text>
                {hasStatus && (
                  <circle
                    cx={dotX}
                    cy={dotY}
                    r={4.5}
                    fill={statusStrokeVar(node.status)}
                    stroke="var(--bg-base)"
                    strokeWidth={1.5}
                    style={{ pointerEvents: 'none' }}
                  />
                )}
                {ANCHOR_DIRECTIONS.map((direction) => {
                  const p = getAnchorPoint(node, direction)
                  const isLinkSource =
                    linkState?.fromId === node.id && linkState?.fromDirection === direction
                  const isLinkTarget =
                    linkState?.targetNodeId === node.id &&
                    linkState?.endDirection === direction
                  const isHover =
                    hoverAnchor?.nodeId === node.id && hoverAnchor?.direction === direction
                  const highlighted = isLinkSource || isLinkTarget || isHover
                  const radius = highlighted ? 5 : selected ? 4 : 3.5
                  const opacity = highlighted ? 1 : selected ? 0.75 : 0.35
                  return (
                    <circle
                      key={direction}
                      cx={p.x}
                      cy={p.y}
                      r={radius}
                      fill="var(--accent)"
                      fillOpacity={opacity}
                      stroke="var(--bg-base)"
                      strokeWidth={1}
                      style={{ cursor: 'crosshair' }}
                      onPointerDown={(e) => handleAnchorPointerDown(e, node, direction)}
                      onClick={(e) => e.stopPropagation()}
                      onPointerEnter={() => {
                        if (!linkingRef.current) setHoverAnchor({ nodeId: node.id, direction })
                      }}
                      onPointerLeave={() => {
                        if (!linkingRef.current) {
                          setHoverAnchor((prev) =>
                            prev?.nodeId === node.id && prev.direction === direction ? null : prev,
                          )
                        }
                      }}
                    />
                  )
                })}
              </g>
            )
          })}
        </g>
      </svg>
    </div>
  )
}