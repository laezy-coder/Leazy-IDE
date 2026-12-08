import { describe, expect, it } from 'vitest'
import {
  activeNodeIds,
  buildAnchorPath,
  chooseAnchorPair,
  computeActiveHighlight,
  computeCompletion,
  countBoundActions,
  countStatuses,
  createEmptyGraph,
  defaultNodePosition,
  FLOW_CONSTS,
  getAnchorPoint,
  hitTestNode,
  isValidActionKind,
  isValidNodeType,
  isValidStatus,
  layoutEdge,
  nearestAnchor,
  nextNodeId,
  parseGraphOrNull,
  removeEdge,
  removeNode,
  serializeGraph,
  statusColorClass,
  statusStrokeVar,
  validateEdge,
  validateGraph,
  type FlowNode,
} from '@/lib/flowchart-types'

const W = FLOW_CONSTS.NODE_W
const H = FLOW_CONSTS.NODE_H

function node(partial: Partial<FlowNode> & Pick<FlowNode, 'id'>): FlowNode {
  return { label: partial.id, type: 'task', x: 0, y: 0, ...partial }
}

describe('createEmptyGraph', () => {
  it('只包含一个开始节点，不伪造流程', () => {
    const graph = createEmptyGraph()
    expect(graph.nodes).toHaveLength(1)
    expect(graph.nodes[0]).toMatchObject({ type: 'start', label: '', x: 0, y: 0 })
    expect(graph.edges).toEqual([])
    expect(createEmptyGraph('开始').nodes[0].label).toBe('开始')
  })
})

describe('nextNodeId', () => {
  it('按现有最大编号递增', () => {
    expect(nextNodeId({ nodes: [], edges: [] })).toBe('n1')
    expect(nextNodeId({ nodes: [node({ id: 'n1' }), node({ id: 'n7' }), node({ id: 'n0_0' })], edges: [] })).toBe('n8')
  })
})

describe('节点类型与动作校验', () => {
  it('只接受新的节点类型集合', () => {
    expect(isValidNodeType('task')).toBe(true)
    expect(isValidNodeType('process')).toBe(false)
    expect(isValidNodeType('decision')).toBe(true)
    expect(isValidActionKind('open-file')).toBe(true)
    expect(isValidActionKind('run-script')).toBe(true)
    expect(isValidActionKind('bogus')).toBe(false)
  })
})

describe('锚点几何', () => {
  const n = node({ id: 'a', x: 100, y: 200 })

  it('四向锚点位于边缘中点', () => {
    expect(getAnchorPoint(n, 'top')).toEqual({ x: 100, y: 200 - H / 2 })
    expect(getAnchorPoint(n, 'bottom')).toEqual({ x: 100, y: 200 + H / 2 })
    expect(getAnchorPoint(n, 'left')).toEqual({ x: 100 - W / 2, y: 200 })
    expect(getAnchorPoint(n, 'right')).toEqual({ x: 100 + W / 2, y: 200 })
  })

  it('mini 尺寸按比例缩放', () => {
    const p = getAnchorPoint(n, 'right', { width: W * 0.55, height: H * 0.55 })
    expect(p.x).toBeCloseTo(100 + (W * 0.55) / 2)
    expect(p.y).toBe(200)
  })

  it('菱形节点与矩形锚点一致', () => {
    const d = node({ id: 'd', type: 'decision', x: 0, y: 0 })
    expect(getAnchorPoint(d, 'top')).toEqual({ x: 0, y: -H / 2 })
    expect(getAnchorPoint(d, 'right')).toEqual({ x: W / 2, y: 0 })
  })

  it('按相对位置选择锚点对', () => {
    const below = node({ id: 'b', x: 100, y: 400 })
    const right = node({ id: 'c', x: 400, y: 200 })
    expect(chooseAnchorPair(n, below)).toEqual({ from: 'bottom', to: 'top' })
    expect(chooseAnchorPair(n, right)).toEqual({ from: 'right', to: 'left' })
    expect(chooseAnchorPair(below, n)).toEqual({ from: 'top', to: 'bottom' })
    expect(chooseAnchorPair(right, n)).toEqual({ from: 'left', to: 'right' })
  })

  it('最近锚点吸附', () => {
    const near = nearestAnchor(n, { x: 100 + W, y: 210 })
    expect(near.direction).toBe('right')
    expect(near.point).toEqual({ x: 170, y: 200 })
    expect(nearestAnchor(n, { x: 90, y: 100 }).direction).toBe('top')
  })
})

describe('正交折线', () => {
  it('同行走水平直线', () => {
    expect(buildAnchorPath({ x: 170, y: 200 }, 'right', { x: 330, y: 200 }).path).toBe(
      'M 170 200 H 330',
    )
  })

  it('同列走竖直直线', () => {
    expect(buildAnchorPath({ x: 100, y: 222 }, 'bottom', { x: 100, y: 378 }).path).toBe(
      'M 100 222 V 378',
    )
  })

  it('不同行列走 Z 形折线且不含斜线命令', () => {
    const horizontal = buildAnchorPath({ x: 170, y: 200 }, 'right', { x: 330, y: 300 })
    expect(horizontal.path).toBe('M 170 200 H 250 V 300 H 330')
    const vertical = buildAnchorPath({ x: 100, y: 222 }, 'bottom', { x: 200, y: 378 })
    expect(vertical.path).toBe('M 100 222 V 300 H 200 V 378')
    for (const path of [horizontal.path, vertical.path]) {
      expect(path).not.toMatch(/[Ll]/)
    }
  })

  it('layoutEdge 组合锚点与路径', () => {
    const from = node({ id: 'a', x: 100, y: 200 })
    const to = node({ id: 'b', x: 400, y: 200 })
    const layout = layoutEdge(from, to)
    expect(layout.fromDirection).toBe('right')
    expect(layout.toDirection).toBe('left')
    expect(layout.start).toEqual({ x: 170, y: 200 })
    expect(layout.end).toEqual({ x: 330, y: 200 })
    expect(layout.path).toBe('M 170 200 H 330')
    expect(layout.labelX).toBe(250)
  })
})

describe('连线校验', () => {
  it('拦截自环与重复边', () => {
    expect(validateEdge({ nodes: [], edges: [] }, 'a', 'a').ok).toBe(false)
    expect(validateEdge({ nodes: [], edges: [{ from: 'a', to: 'b' }] }, 'a', 'b').ok).toBe(false)
    expect(validateEdge({ nodes: [], edges: [] }, 'a', 'b').ok).toBe(true)
  })
})

describe('图结构校验', () => {
  it('报告缺失开始/结束节点与孤立节点', () => {
    const issues = validateGraph({ nodes: [node({ id: 'a' })], edges: [] })
    expect(issues.some((i) => i.key === 'flow.issues.missingStart' && i.level === 'error')).toBe(true)
    expect(issues.some((i) => i.key === 'flow.issues.missingEnd' && i.level === 'warn')).toBe(true)
    expect(issues.some((i) => i.key === 'flow.issues.isolated')).toBe(true)
  })

  it('报告判断节点缺少分支', () => {
    const issues = validateGraph({
      nodes: [
        node({ id: 's', type: 'start' }),
        node({ id: 'd', type: 'decision' }),
        node({ id: 'e', type: 'end' }),
      ],
      edges: [
        { from: 's', to: 'd' },
        { from: 'd', to: 'e' },
      ],
    })
    expect(
      issues.some((i) => i.key === 'flow.issues.decisionBranch' && i.nodeId === 'd'),
    ).toBe(true)
  })

  it('报告自环、悬空边与重复边', () => {
    const issues = validateGraph({
      nodes: [node({ id: 's', type: 'start' })],
      edges: [
        { from: 's', to: 's' },
        { from: 's', to: 'ghost' },
        { from: 's', to: 's' },
      ],
    })
    expect(issues.some((i) => i.key === 'flow.issues.selfLoop')).toBe(true)
    expect(issues.some((i) => i.key === 'flow.issues.danglingEdge')).toBe(true)
    expect(issues.some((i) => i.key === 'flow.issues.duplicateEdge')).toBe(true)
  })

  it('结构完整时无问题', () => {
    const issues = validateGraph({
      nodes: [
        node({ id: 's', type: 'start' }),
        node({ id: 't' }),
        node({ id: 'e', type: 'end' }),
      ],
      edges: [
        { from: 's', to: 't' },
        { from: 't', to: 'e' },
      ],
    })
    expect(issues).toEqual([])
  })
})

describe('序列化与容错解析', () => {
  it('序列化为 2 空格缩进并保留说明/动作', () => {
    const text = serializeGraph({
      nodes: [
        node({ id: 'n1', type: 'start', label: '开始' }),
        node({
          id: 'n2',
          label: '构建',
          description: '编译工程',
          action: { kind: 'run-script', target: 'npm run build' },
          y: 100,
        }),
      ],
      edges: [{ from: 'n1', to: 'n2', label: '继续' }],
    })
    expect(text).toContain('\n  "nodes"')
    expect(text).toContain('"description": "编译工程"')
    expect(text).toContain('"kind": "run-script"')
    expect(text.endsWith('\n')).toBe(true)
  })

  it('序列化后可无损解析', () => {
    const graph = {
      nodes: [
        node({ id: 'n1', type: 'start', label: 'A' }),
        node({ id: 'n2', label: 'B', x: 10, y: 100 }),
      ],
      edges: [{ from: 'n1', to: 'n2', label: '是' }],
    }
    const parsed = parseGraphOrNull(serializeGraph(graph))
    expect(parsed?.nodes.map((n) => n.id)).toEqual(['n1', 'n2'])
    expect(parsed?.edges).toEqual([{ from: 'n1', to: 'n2', label: '是' }])
  })

  it('非法结构或空节点返回 null', () => {
    expect(parseGraphOrNull('not json')).toBeNull()
    expect(parseGraphOrNull('{"nodes":[],"edges":[]}')).toBeNull()
    expect(parseGraphOrNull('{"nodes":"x","edges":[]}')).toBeNull()
  })

  it('字段容错：非法类型回退 task，非法坐标归零，丢弃非法边', () => {
    const parsed = parseGraphOrNull(
      JSON.stringify({
        nodes: [
          { id: 'a', label: 'A', type: 'process', x: 'bad', action: { kind: 'bogus' } },
          { id: 'b', label: '', type: 'decision' },
        ],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'a', to: 'b' },
          { from: 'a', to: 'a' },
          { from: 'a', to: 'ghost' },
        ],
      }),
    )
    expect(parsed?.nodes[0].type).toBe('task')
    expect(parsed?.nodes[0].x).toBe(0)
    expect(parsed?.nodes[0].action).toBeUndefined()
    expect(parsed?.nodes[1].label).toBe('b')
    expect(parsed?.edges).toEqual([{ from: 'a', to: 'b', label: undefined }])
  })
})

describe('图编辑工具', () => {
  it('删除节点连带删除相连连线', () => {
    const result = removeNode(
      {
        nodes: [node({ id: 'a' }), node({ id: 'b' }), node({ id: 'c' })],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'c' },
        ],
      },
      'b',
    )
    expect(result.nodes.map((n) => n.id)).toEqual(['a', 'c'])
    expect(result.edges).toEqual([])
  })

  it('删除连线只移除指定方向', () => {
    const result = removeEdge(
      {
        nodes: [],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'a' },
        ],
      },
      'a',
      'b',
    )
    expect(result.edges).toEqual([{ from: 'b', to: 'a' }])
  })

  it('默认位置在现有内容下方', () => {
    const pos = defaultNodePosition(createEmptyGraph())
    expect(pos.x).toBe(0)
    expect(pos.y).toBeGreaterThan(0)
  })

  it('命中测试支持排除自身并取最上层节点', () => {
    const nodes = [node({ id: 'a', x: 0, y: 0 }), node({ id: 'b', x: 0, y: 0 })]
    expect(hitTestNode(nodes, 0, 0)?.id).toBe('b')
    expect(hitTestNode(nodes, 0, 0, 'b')?.id).toBe('a')
    expect(hitTestNode([node({ id: 'a', x: 0, y: 0 })], 200, 0)).toBeNull()
  })
})
describe('状态与统计', () => {
  it('校验状态值', () => {
    expect(isValidStatus('idle')).toBe(true)
    expect(isValidStatus('active')).toBe(true)
    expect(isValidStatus('done')).toBe(true)
    expect(isValidStatus('error')).toBe(true)
    expect(isValidStatus('running')).toBe(false)
    expect(isValidStatus(undefined)).toBe(false)
  })

  it('状态映射到颜色类与描边变量', () => {
    expect(statusColorClass('active')).toBe('bg-flow-active')
    expect(statusColorClass('done')).toBe('bg-flow-done')
    expect(statusColorClass(undefined)).toBe('bg-flow-idle')
    expect(statusStrokeVar('done')).toBe('var(--flow-done)')
    expect(statusStrokeVar(undefined)).toBe('var(--flow-idle)')
  })

  it('序列化保留合法状态', () => {
    const text = serializeGraph({
      nodes: [node({ id: 'n1', type: 'start', status: 'active' })],
      edges: [],
    })
    expect(text).toContain('"status": "active"')
    const parsed = parseGraphOrNull(text)
    expect(parsed?.nodes[0].status).toBe('active')
  })

  it('容错解析保留合法状态、丢弃非法状态', () => {
    const parsed = parseGraphOrNull(
      JSON.stringify({
        nodes: [
          { id: 'a', label: 'A', type: 'task', status: 'done' },
          { id: 'b', label: 'B', type: 'task', status: 'bogus' },
        ],
        edges: [],
      }),
    )
    expect(parsed?.nodes[0].status).toBe('done')
    expect(parsed?.nodes[1].status).toBeUndefined()
  })

  it('统计已绑定动作（需有 target）', () => {
    const graph = {
      nodes: [
        node({ id: 'a', action: { kind: 'open-file', target: 'src/a.ts' } }),
        node({ id: 'b', action: { kind: 'run-script', target: 'npm run dev' } }),
        node({ id: 'c', action: { kind: 'open-folder' } }),
        node({ id: 'd' }),
      ],
      edges: [],
    }
    expect(countBoundActions(graph)).toBe(2)
  })

  it('统计各状态节点数（未标注按 idle）', () => {
    const graph = {
      nodes: [
        node({ id: 'a', status: 'done' }),
        node({ id: 'b', status: 'active' }),
        node({ id: 'c', status: 'error' }),
        node({ id: 'd' }),
      ],
      edges: [],
    }
    expect(countStatuses(graph)).toEqual({ idle: 1, active: 1, done: 1, error: 1 })
  })

  it('计算完成度与 active 节点', () => {
    const graph = {
      nodes: [
        node({ id: 'a', status: 'done' }),
        node({ id: 'b', status: 'done' }),
        node({ id: 'c', status: 'active' }),
        node({ id: 'd' }),
      ],
      edges: [],
    }
    expect(computeCompletion(graph)).toBeCloseTo(0.5)
    expect(computeCompletion({ nodes: [], edges: [] })).toBe(0)
    expect(activeNodeIds(graph)).toEqual(['c'])
  })

  it('active 高亮包含节点本身与全部入边', () => {
    const graph = {
      nodes: [
        node({ id: 'a' }),
        node({ id: 'b', status: 'active' as const }),
        node({ id: 'c' }),
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'c', to: 'b' },
        { from: 'b', to: 'c' },
      ],
    }
    const highlight = computeActiveHighlight(graph)
    expect([...highlight.nodeIds]).toEqual(['b'])
    expect([...highlight.edgeKeys].sort()).toEqual(['a->b', 'c->b'])
  })
})