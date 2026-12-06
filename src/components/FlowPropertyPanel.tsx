'use client'

import type {
  FlowAction,
  FlowActionKind,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowNodeType,
  FlowStatus,
} from '@/lib/flowchart-types'
import {
  NODE_ACTION_LABELS,
  NODE_STATUSES,
  NODE_STATUS_LABELS,
  NODE_TYPE_LABELS,
  NODE_TYPES,
  validateGraph,
} from '@/lib/flowchart-types'
import { Icon } from './Icon'

interface FlowPropertyPanelProps {
  graph: FlowGraph
  selectedNode: FlowNode | null
  selectedEdge: FlowEdge | null
  onUpdateNode: (patch: Partial<FlowNode>) => void
  onDeleteNode: () => void
  onUpdateEdge: (label: string) => void
  onDeleteEdge: () => void
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-[11px] text-fg-muted">{children}</span>
}

function buildAction(kind: FlowActionKind, target?: string): FlowAction | undefined {
  if (kind === 'none') return undefined
  return { kind, target }
}

function actionTargetMeta(kind: FlowActionKind): { label: string; placeholder: string } {
  if (kind === 'open-file') return { label: '文件路径', placeholder: '如 src/index.ts' }
  if (kind === 'open-folder') return { label: '目录路径', placeholder: '如 src/components' }
  return { label: '脚本命令', placeholder: '如 npm run build' }
}

export function FlowPropertyPanel({
  graph,
  selectedNode,
  selectedEdge,
  onUpdateNode,
  onDeleteNode,
  onUpdateEdge,
  onDeleteEdge,
}: FlowPropertyPanelProps) {
  const issues = selectedNode || selectedEdge ? [] : validateGraph(graph)
  const actionKind = selectedNode?.action?.kind ?? 'none'
  const actionTarget = selectedNode?.action?.target ?? ''
  const targetMeta = actionTargetMeta(actionKind)

  return (
    <div className="flex w-56 shrink-0 flex-col border-l border-line-subtle bg-bg-panel">
      <div className="flex h-9 shrink-0 items-center border-b border-line-subtle px-3 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">
        属性
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {selectedNode ? (
          <div className="space-y-3">
            <label className="block">
              <FieldLabel>名称</FieldLabel>
              <input
                value={selectedNode.label}
                onChange={(e) => onUpdateNode({ label: e.target.value })}
                placeholder="节点名称"
                className="field mt-1 text-[12px]"
              />
            </label>
            <label className="block">
              <FieldLabel>说明</FieldLabel>
              <textarea
                value={selectedNode.description ?? ''}
                onChange={(e) => onUpdateNode({ description: e.target.value })}
                placeholder="这一步要做什么"
                rows={2}
                className="field mt-1 h-16 resize-none py-1.5 text-[12px]"
              />
            </label>
            <label className="block">
              <FieldLabel>类型</FieldLabel>
              <select
                value={selectedNode.type}
                onChange={(e) => onUpdateNode({ type: e.target.value as FlowNodeType })}
                className="field mt-1 text-[12px]"
              >
                {NODE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {NODE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <FieldLabel>状态</FieldLabel>
              <select
                value={selectedNode.status ?? 'idle'}
                onChange={(e) => onUpdateNode({ status: e.target.value as FlowStatus })}
                className="field mt-1 text-[12px]"
              >
                {NODE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {NODE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <label className="block">
                <FieldLabel>动作</FieldLabel>
                <select
                  value={actionKind}
                  onChange={(e) =>
                    onUpdateNode({
                      action: buildAction(e.target.value as FlowActionKind, actionTarget || undefined),
                    })
                  }
                  className="field mt-1 text-[12px]"
                >
                  {(Object.keys(NODE_ACTION_LABELS) as FlowActionKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {NODE_ACTION_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              {actionKind !== 'none' && (
                <label className="mt-2 block">
                  <FieldLabel>{targetMeta.label}</FieldLabel>
                  <input
                    value={actionTarget}
                    onChange={(e) =>
                      onUpdateNode({ action: buildAction(actionKind, e.target.value) })
                    }
                    placeholder={targetMeta.placeholder}
                    className="field mt-1 text-[12px]"
                  />
                </label>
              )}
            </div>
            <div className="font-mono text-[10px] tabular-nums text-fg-subtle">
              坐标 ({Math.round(selectedNode.x)}, {Math.round(selectedNode.y)})
            </div>
            <button
              type="button"
              onClick={onDeleteNode}
              className="btn btn-ghost w-full gap-1.5 text-danger hover:text-danger"
            >
              <Icon name="trash" size={12} />
              删除节点
            </button>
          </div>
        ) : selectedEdge ? (
          <div className="space-y-3">
            <label className="block">
              <FieldLabel>条件 / 连线标签</FieldLabel>
              <input
                value={selectedEdge.label ?? ''}
                onChange={(e) => onUpdateEdge(e.target.value)}
                placeholder="如：是 / 否"
                className="field mt-1 text-[12px]"
              />
            </label>
            <div className="break-all font-mono text-[10px] text-fg-subtle">
              {selectedEdge.from} → {selectedEdge.to}
            </div>
            <button
              type="button"
              onClick={onDeleteEdge}
              className="btn btn-ghost w-full gap-1.5 text-danger hover:text-danger"
            >
              <Icon name="trash" size={12} />
              删除连线
            </button>
          </div>
        ) : (
          <div className="space-y-2 text-[11px] text-fg-muted">
            <div className="text-[12px] font-semibold text-fg">流程概要</div>
            <div className="flex items-center justify-between rounded-md bg-bg-base px-2.5 py-1.5">
              <span>节点</span>
              <span className="font-mono tabular-nums text-fg">{graph.nodes.length}</span>
            </div>
            <div className="flex items-center justify-between rounded-md bg-bg-base px-2.5 py-1.5">
              <span>连线</span>
              <span className="font-mono tabular-nums text-fg">{graph.edges.length}</span>
            </div>
            {issues.length > 0 && (
              <div className="space-y-1 pt-1">
                {issues.map((issue, i) => (
                  <div
                    key={i}
                    className={`rounded-md bg-bg-base px-2.5 py-1.5 leading-relaxed ${
                      issue.level === 'error' ? 'text-danger' : 'text-warn'
                    }`}
                  >
                    {issue.message}
                  </div>
                ))}
              </div>
            )}
            {issues.length === 0 && <div className="text-ok">结构完整</div>}
            <p className="pt-2 leading-relaxed text-fg-subtle">选中节点或连线后可在此编辑属性</p>
          </div>
        )}
      </div>
    </div>
  )
}