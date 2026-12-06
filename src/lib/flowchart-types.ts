export type FlowNodeType = 'start' | 'task' | 'decision' | 'end' | 'io'

export type FlowActionKind = 'none' | 'open-file' | 'run-script' | 'open-folder'

/** 节点运行状态四态。 */
export type FlowStatus = 'idle' | 'active' | 'done' | 'error'

export interface FlowAction {
  kind: FlowActionKind
  target?: string
}

export interface FlowNode {
  id: string
  label: string
  type: FlowNodeType
  x: number
  y: number
  description?: string
  action?: FlowAction
  status?: FlowStatus
}

export interface FlowEdge {
  from: string
  to: string
  label?: string
}

export interface FlowGraph {
  nodes: FlowNode[]
  edges: FlowEdge[]
}

export interface SubWorkspace {
  name: string
  path: string
  workflowFile: string
  graph: FlowGraph
  hasWorkflowFile: boolean
  dirty: boolean
}

/** 画布选中态：同时只允许选中一个节点或一条连线。 */
export type FlowSelection =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; from: string; to: string }
  | null

/** 图结构问题（用于属性面板提示与保存前自检）。 */
interface FlowIssue {
  level: 'error' | 'warn'
  message: string
  nodeId?: string
}

const NODE_W = 140
const NODE_H = 44
const GAP_X = 180
const GAP_Y = 70

export const WORKFLOW_FILENAME = 'workflow.json'

export const NODE_TYPES: FlowNodeType[] = ['start', 'task', 'decision', 'end', 'io']

export const NODE_TYPE_LABELS: Record<FlowNodeType, string> = {
  start: '开始',
  task: '任务',
  decision: '判断',
  end: '结束',
  io: '输入/输出',
}

export const NODE_ACTION_LABELS: Record<FlowActionKind, string> = {
  none: '无',
  'open-file': '打开文件',
  'run-script': '运行脚本',
  'open-folder': '定位目录',
}

export const NODE_STATUSES: FlowStatus[] = ['idle', 'active', 'done', 'error']

export const NODE_STATUS_LABELS: Record<FlowStatus, string> = {
  idle: '未开始',
  active: '进行中',
  done: '已完成',
  error: '出错',
}

export function isValidNodeType(value: unknown): value is FlowNodeType {
  return typeof value === 'string' && (NODE_TYPES as string[]).includes(value)
}

export function isValidActionKind(value: unknown): value is FlowActionKind {
  return (
    value === 'none' ||
    value === 'open-file' ||
    value === 'run-script' ||
    value === 'open-folder'
  )
}

export function isValidStatus(value: unknown): value is FlowStatus {
  return typeof value === 'string' && (NODE_STATUSES as string[]).includes(value)
}

/**
 * 状态 → 语义化 Tailwind 类（颜色走 globals.css 的 CSS 变量，明暗主题各自定义，不写死 hex）。
 * 用于状态徽标与节点状态指示点。
 */
export function statusColorClass(status: FlowStatus | undefined): string {
  switch (status) {
    case 'active':
      return 'bg-flow-active'
    case 'done':
      return 'bg-flow-done'
    case 'error':
      return 'bg-flow-error'
    case 'idle':
      return 'bg-flow-idle'
    default:
      return 'bg-flow-idle'
  }
}

/** 状态 → 描边色 CSS 变量名（用于 SVG 节点状态环）。 */
export function statusStrokeVar(status: FlowStatus | undefined): string {
  switch (status) {
    case 'active':
      return 'var(--flow-active)'
    case 'done':
      return 'var(--flow-done)'
    case 'error':
      return 'var(--flow-error)'
    default:
      return 'var(--flow-idle)'
  }
}

/** 空骨架：只有一个开始节点，不伪造业务流程。 */
export function createEmptyGraph(): FlowGraph {
  return {
    nodes: [{ id: 'n1', label: '开始', type: 'start', x: 0, y: 0 }],
    edges: [],
  }
}

/** 生成当前图中未使用的新节点 id：n1、n2、n3… */
export function nextNodeId(graph: FlowGraph): string {
  let max = 0
  for (const n of graph.nodes) {
    const m = /^n(\d+)$/.exec(n.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `n${max + 1}`
}

/** 为新增节点挑选一个不与现有节点重叠的默认位置（世界坐标）。 */
export function defaultNodePosition(graph: FlowGraph): { x: number; y: number } {
  if (graph.nodes.length === 0) return { x: 0, y: 0 }
  let maxY = -Infinity
  let sumX = 0
  for (const n of graph.nodes) {
    maxY = Math.max(maxY, n.y)
    sumX += n.x
  }
  const avgX = sumX / graph.nodes.length
  const offset = ((graph.nodes.length % 3) - 1) * (NODE_W + 40)
  return { x: Math.round(avgX + offset), y: Math.round(maxY + NODE_H + 60) }
}

function sanitizeAction(raw: unknown): FlowAction | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (!isValidActionKind(r.kind) || r.kind === 'none') return undefined
  const target = typeof r.target === 'string' && r.target ? r.target : undefined
  return { kind: r.kind, target }
}

/**
 * 容错解析图数据。结构不合法（不是对象、nodes/edges 不是数组）返回 null；
 * 单个节点/连线字段非法时补默认值或丢弃。
 */
function sanitizeGraph(raw: unknown): FlowGraph | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as { nodes?: unknown; edges?: unknown }
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.edges)) return null

  const nodes: FlowNode[] = []
  const seen = new Set<string>()
  for (const item of obj.nodes) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const id = typeof r.id === 'string' && r.id ? r.id : `n${nodes.length + 1}`
    if (seen.has(id)) continue
    seen.add(id)
    const node: FlowNode = {
      id,
      label: typeof r.label === 'string' && r.label ? r.label : '节点',
      type: isValidNodeType(r.type) ? r.type : 'task',
      x: typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : 0,
      y: typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 0,
    }
    if (typeof r.description === 'string' && r.description) node.description = r.description
    const action = sanitizeAction(r.action)
    if (action) node.action = action
    if (isValidStatus(r.status)) node.status = r.status
    nodes.push(node)
  }

  const nodeIds = new Set(nodes.map((n) => n.id))
  const edgeKeys = new Set<string>()
  const edges: FlowEdge[] = []
  for (const item of obj.edges) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const from = typeof r.from === 'string' ? r.from : ''
    const to = typeof r.to === 'string' ? r.to : ''
    if (!from || !to || from === to) continue
    if (!nodeIds.has(from) || !nodeIds.has(to)) continue
    const key = `${from}->${to}`
    if (edgeKeys.has(key)) continue
    edgeKeys.add(key)
    edges.push({ from, to, label: typeof r.label === 'string' ? r.label : undefined })
  }

  return { nodes, edges }
}

/** 解析 workflow.json 文本；解析失败或没有节点时返回 null（由调用方回空骨架）。 */
export function parseGraphOrNull(content: string): FlowGraph | null {
  try {
    const graph = sanitizeGraph(JSON.parse(content))
    if (!graph || graph.nodes.length === 0) return null
    return graph
  } catch {
    return null
  }
}

/** 序列化为约定格式（2 空格缩进，末尾换行），含 description / action。 */
export function serializeGraph(graph: FlowGraph): string {
  const payload = {
    nodes: graph.nodes.map((n) => {
      const out: Record<string, unknown> = {
        id: n.id,
        label: n.label,
        type: n.type,
        x: n.x,
        y: n.y,
      }
      if (n.description) out.description = n.description
      if (n.action && n.action.kind !== 'none') {
        const action: Record<string, unknown> = { kind: n.action.kind }
        if (n.action.target) action.target = n.action.target
        out.action = action
      }
      if (n.status) out.status = n.status
      return out
    }),
    edges: graph.edges.map((e) => ({ from: e.from, to: e.to, label: e.label ?? '' })),
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

/** 连线合法性校验：禁止自环与重复同方向连线。 */
export function validateEdge(
  graph: FlowGraph,
  from: string,
  to: string,
): { ok: boolean; reason?: string } {
  if (!from || !to) return { ok: false, reason: '连线端点无效' }
  if (from === to) return { ok: false, reason: '不能连接到节点自身' }
  if (graph.edges.some((e) => e.from === from && e.to === to)) {
    return { ok: false, reason: '这条连线已存在' }
  }
  return { ok: true }
}

/** 图结构校验：缺起止、孤立节点、判断缺分支、重复边、自环、悬空边。 */
export function validateGraph(graph: FlowGraph): FlowIssue[] {
  const issues: FlowIssue[] = []
  const nodeIds = new Set(graph.nodes.map((n) => n.id))

  const startNodes = graph.nodes.filter((n) => n.type === 'start')
  if (startNodes.length === 0) {
    issues.push({ level: 'error', message: '缺少开始节点' })
  } else if (startNodes.length > 1) {
    issues.push({
      level: 'error',
      message: `开始节点只能有一个（当前 ${startNodes.length} 个）`,
    })
  }
  if (!graph.nodes.some((n) => n.type === 'end')) {
    issues.push({ level: 'warn', message: '缺少结束节点' })
  }

  const edgeKeys = new Set<string>()
  for (const e of graph.edges) {
    if (e.from === e.to) {
      issues.push({ level: 'error', message: `节点「${e.from}」存在自环连线` })
    } else if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) {
      issues.push({ level: 'error', message: '存在指向不存在节点的连线' })
    }
    const key = `${e.from}->${e.to}`
    if (edgeKeys.has(key)) {
      issues.push({ level: 'error', message: '存在重复连线' })
    }
    edgeKeys.add(key)
  }

  const connected = new Set<string>()
  for (const e of graph.edges) {
    connected.add(e.from)
    connected.add(e.to)
  }
  const isolated = graph.nodes.filter((n) => !connected.has(n.id))
  if (isolated.length > 0) {
    issues.push({
      level: 'warn',
      message: `孤立节点：${isolated.map((n) => n.label).join('、')}`,
    })
  }

  for (const n of graph.nodes) {
    if (n.type !== 'decision') continue
    const outCount = graph.edges.filter((e) => e.from === n.id).length
    if (outCount < 2) {
      issues.push({
        level: 'warn',
        message: `判断节点「${n.label}」缺少分支（当前 ${outCount} 条出边）`,
        nodeId: n.id,
      })
    }
  }

  return issues
}

/** 删除节点及其全部相连连线。 */
export function removeNode(graph: FlowGraph, id: string): FlowGraph {
  return {
    nodes: graph.nodes.filter((n) => n.id !== id),
    edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
  }
}

/** 删除指定方向的连线。 */
export function removeEdge(graph: FlowGraph, from: string, to: string): FlowGraph {
  return {
    nodes: graph.nodes,
    edges: graph.edges.filter((e) => !(e.from === from && e.to === to)),
  }
}

// ===== 锚点与正交连线 =====

export type FlowAnchorDirection = 'top' | 'right' | 'bottom' | 'left'

export const ANCHOR_DIRECTIONS: FlowAnchorDirection[] = ['top', 'right', 'bottom', 'left']

interface FlowNodeSize {
  width: number
  height: number
}

const FULL_SIZE: FlowNodeSize = { width: NODE_W, height: NODE_H }

/**
 * 计算节点某个方向的固定锚点坐标（节点边缘中点）。
 * 菱形（decision）的四个顶点方向与矩形边中点一致，因此共用同一计算。
 */
export function getAnchorPoint(
  node: FlowNode,
  direction: FlowAnchorDirection,
  size: FlowNodeSize = FULL_SIZE,
): { x: number; y: number } {
  const halfW = size.width / 2
  const halfH = size.height / 2
  switch (direction) {
    case 'top':
      return { x: node.x, y: node.y - halfH }
    case 'bottom':
      return { x: node.x, y: node.y + halfH }
    case 'left':
      return { x: node.x - halfW, y: node.y }
    case 'right':
      return { x: node.x + halfW, y: node.y }
  }
}

/** 命中点最近的锚点及其距离。 */
export function nearestAnchor(
  node: FlowNode,
  point: { x: number; y: number },
  size: FlowNodeSize = FULL_SIZE,
): { direction: FlowAnchorDirection; point: { x: number; y: number }; distance: number } {
  let bestDirection: FlowAnchorDirection = 'right'
  let bestPoint = getAnchorPoint(node, 'right', size)
  let bestDistance = Infinity
  for (const direction of ANCHOR_DIRECTIONS) {
    const p = getAnchorPoint(node, direction, size)
    const distance = Math.hypot(p.x - point.x, p.y - point.y)
    if (distance < bestDistance) {
      bestDistance = distance
      bestDirection = direction
      bestPoint = p
    }
  }
  return { direction: bestDirection, point: bestPoint, distance: bestDistance }
}

/** 按两端节点相对位置选择默认锚点方向（就近方向，始终相对）。 */
export function chooseAnchorPair(
  from: FlowNode,
  to: FlowNode,
): { from: FlowAnchorDirection; to: FlowAnchorDirection } {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { from: 'right', to: 'left' } : { from: 'left', to: 'right' }
  }
  return dy >= 0 ? { from: 'bottom', to: 'top' } : { from: 'top', to: 'bottom' }
}

/**
 * 生成两个锚点之间的正交折线路径：
 * 同列走竖直直线、同行走水平直线，否则走水平→竖直→水平（或竖直→水平→竖直）的 Z 形折线。
 */
export function buildAnchorPath(
  start: { x: number; y: number },
  fromDirection: FlowAnchorDirection,
  end: { x: number; y: number },
): { path: string; labelX: number; labelY: number } {
  const horizontal = fromDirection === 'left' || fromDirection === 'right'
  if (horizontal) {
    if (Math.abs(start.y - end.y) < 0.5) {
      return {
        path: `M ${start.x} ${start.y} H ${end.x}`,
        labelX: (start.x + end.x) / 2,
        labelY: start.y - 8,
      }
    }
    const midX = (start.x + end.x) / 2
    return {
      path: `M ${start.x} ${start.y} H ${midX} V ${end.y} H ${end.x}`,
      labelX: midX,
      labelY: (start.y + end.y) / 2 - 2,
    }
  }
  if (Math.abs(start.x - end.x) < 0.5) {
    return {
      path: `M ${start.x} ${start.y} V ${end.y}`,
      labelX: start.x + 8,
      labelY: (start.y + end.y) / 2,
    }
  }
  const midY = (start.y + end.y) / 2
  return {
    path: `M ${start.x} ${start.y} V ${midY} H ${end.x} V ${end.y}`,
    labelX: (start.x + end.x) / 2,
    labelY: midY - 2,
  }
}

interface FlowEdgeLayout {
  path: string
  labelX: number
  labelY: number
  fromDirection: FlowAnchorDirection
  toDirection: FlowAnchorDirection
  start: { x: number; y: number }
  end: { x: number; y: number }
}

/** 计算一条边的完整布局：自动选锚点方向 + 正交路径 + 标签位置。 */
export function layoutEdge(
  from: FlowNode,
  to: FlowNode,
  size: FlowNodeSize = FULL_SIZE,
): FlowEdgeLayout {
  const pair = chooseAnchorPair(from, to)
  const start = getAnchorPoint(from, pair.from, size)
  const end = getAnchorPoint(to, pair.to, size)
  const geo = buildAnchorPath(start, pair.from, end)
  return {
    ...geo,
    fromDirection: pair.from,
    toDirection: pair.to,
    start,
    end,
  }
}

/** 世界坐标命中测试：判断点是否落在某个节点包围盒内。 */
export function hitTestNode(
  nodes: FlowNode[],
  x: number,
  y: number,
  excludeId?: string,
): FlowNode | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    if (n.id === excludeId) continue
    if (Math.abs(x - n.x) <= NODE_W / 2 && Math.abs(y - n.y) <= NODE_H / 2) {
      return n
    }
  }
  return null
}

export const FLOW_CONSTS = { NODE_W, NODE_H, GAP_X, GAP_Y }

// ===== 概览统计（纯函数） =====

/** 已绑定动作的节点数（kind !== 'none' 且有 target 视为已绑定）。 */
export function countBoundActions(graph: FlowGraph): number {
  return graph.nodes.filter(
    (n) => n.action && n.action.kind !== 'none' && n.action.target,
  ).length
}

/** 各状态节点数。未显式标注状态的节点按 idle 计。 */
export function countStatuses(graph: FlowGraph): Record<FlowStatus, number> {
  const counts: Record<FlowStatus, number> = { idle: 0, active: 0, done: 0, error: 0 }
  for (const n of graph.nodes) counts[n.status ?? 'idle'] += 1
  return counts
}

/**
 * 完成度：done 节点 / 总节点数（0~1）。无节点返回 0。
 * error 节点不计入完成，也不阻止完成度计算。
 */
export function computeCompletion(graph: FlowGraph): number {
  const total = graph.nodes.length
  if (total === 0) return 0
  const done = graph.nodes.filter((n) => n.status === 'done').length
  return done / total
}

/** 找出所有 active 节点的 id。 */
export function activeNodeIds(graph: FlowGraph): string[] {
  return graph.nodes.filter((n) => n.status === 'active').map((n) => n.id)
}

/**
 * 高亮集合：active 节点本身 + 所有指向 active 节点的入边（from→to，to 为 active）。
 * 用于「active 沿入边高亮」。
 */
export function computeActiveHighlight(graph: FlowGraph): {
  nodeIds: Set<string>
  edgeKeys: Set<string>
} {
  const nodeIds = new Set(activeNodeIds(graph))
  const edgeKeys = new Set<string>()
  for (const e of graph.edges) {
    if (nodeIds.has(e.to)) edgeKeys.add(`${e.from}->${e.to}`)
  }
  return { nodeIds, edgeKeys }
}