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
  NODE_STATUSES,
  NODE_TYPES,
  validateGraph,
} from '@/lib/flowchart-types'
import { useI18n, type MessageKey } from '@/i18n'
import { nodeActionLabel, nodeStatusLabel, nodeTypeLabel } from '@/i18n/keys'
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

const ACTION_KINDS: FlowActionKind[] = ['none', 'open-file', 'run-script', 'open-folder']

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-[11px] text-fg-muted">{children}</span>
}

function buildAction(kind: FlowActionKind, target?: string): FlowAction | undefined {
  if (kind === 'none') return undefined
  return { kind, target }
}

function actionTargetMeta(kind: FlowActionKind): { labelKey: MessageKey; placeholderKey: MessageKey } {
  if (kind === 'open-file') {
    return { labelKey: 'flow.filePath', placeholderKey: 'flow.filePathPlaceholder' }
  }
  if (kind === 'open-folder') {
    return { labelKey: 'flow.folderPath', placeholderKey: 'flow.folderPathPlaceholder' }
  }
  return { labelKey: 'flow.scriptPath', placeholderKey: 'flow.scriptPathPlaceholder' }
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
  const { t } = useI18n()
  const issues = selectedNode || selectedEdge ? [] : validateGraph(graph)
  const actionKind = selectedNode?.action?.kind ?? 'none'
  const actionTarget = selectedNode?.action?.target ?? ''
  const targetMeta = actionTargetMeta(actionKind)

  return (
    <div className="flex w-56 shrink-0 flex-col border-l border-line-subtle bg-bg-panel">
      <div className="flex h-9 shrink-0 items-center border-b border-line-subtle px-3 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">
        {t('flow.properties')}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {selectedNode ? (
          <div className="space-y-3">
            <label className="block">
              <FieldLabel>{t('flow.name')}</FieldLabel>
              <input
                value={selectedNode.label}
                onChange={(e) => onUpdateNode({ label: e.target.value })}
                placeholder={t('flow.nodeNamePlaceholder')}
                className="field mt-1 text-[12px]"
              />
            </label>
            <label className="block">
              <FieldLabel>{t('flow.description')}</FieldLabel>
              <textarea
                value={selectedNode.description ?? ''}
                onChange={(e) => onUpdateNode({ description: e.target.value })}
                placeholder={t('flow.descriptionPlaceholder')}
                rows={2}
                className="field mt-1 h-16 resize-none py-1.5 text-[12px]"
              />
            </label>
            <label className="block">
              <FieldLabel>{t('flow.type')}</FieldLabel>
              <select
                value={selectedNode.type}
                onChange={(e) => onUpdateNode({ type: e.target.value as FlowNodeType })}
                className="field mt-1 text-[12px]"
              >
                {NODE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {nodeTypeLabel(t, type)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <FieldLabel>{t('flow.status')}</FieldLabel>
              <select
                value={selectedNode.status ?? 'idle'}
                onChange={(e) => onUpdateNode({ status: e.target.value as FlowStatus })}
                className="field mt-1 text-[12px]"
              >
                {NODE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {nodeStatusLabel(t, status)}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <label className="block">
                <FieldLabel>{t('flow.action')}</FieldLabel>
                <select
                  value={actionKind}
                  onChange={(e) =>
                    onUpdateNode({
                      action: buildAction(e.target.value as FlowActionKind, actionTarget || undefined),
                    })
                  }
                  className="field mt-1 text-[12px]"
                >
                  {ACTION_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {nodeActionLabel(t, kind)}
                    </option>
                  ))}
                </select>
              </label>
              {actionKind !== 'none' && (
                <label className="mt-2 block">
                  <FieldLabel>{t(targetMeta.labelKey)}</FieldLabel>
                  <input
                    value={actionTarget}
                    onChange={(e) =>
                      onUpdateNode({ action: buildAction(actionKind, e.target.value) })
                    }
                    placeholder={t(targetMeta.placeholderKey)}
                    className="field mt-1 text-[12px]"
                  />
                </label>
              )}
            </div>
            <div className="font-mono text-[10px] tabular-nums text-fg-subtle">
              {t('flow.coords', {
                x: Math.round(selectedNode.x),
                y: Math.round(selectedNode.y),
              })}
            </div>
            <button
              type="button"
              onClick={onDeleteNode}
              className="btn btn-ghost w-full gap-1.5 text-danger hover:text-danger"
            >
              <Icon name="trash" size={12} />
              {t('flow.deleteNode')}
            </button>
          </div>
        ) : selectedEdge ? (
          <div className="space-y-3">
            <label className="block">
              <FieldLabel>{t('flow.edgeLabel')}</FieldLabel>
              <input
                value={selectedEdge.label ?? ''}
                onChange={(e) => onUpdateEdge(e.target.value)}
                placeholder={t('flow.edgePlaceholder')}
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
              {t('flow.deleteEdge')}
            </button>
          </div>
        ) : (
          <div className="space-y-2 text-[11px] text-fg-muted">
            <div className="text-[12px] font-semibold text-fg">{t('flow.summary')}</div>
            <div className="flex items-center justify-between rounded-md bg-bg-base px-2.5 py-1.5">
              <span>{t('flow.nodesLabel')}</span>
              <span className="font-mono tabular-nums text-fg">{graph.nodes.length}</span>
            </div>
            <div className="flex items-center justify-between rounded-md bg-bg-base px-2.5 py-1.5">
              <span>{t('flow.edgesLabel')}</span>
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
                    {t(issue.key, issue.params)}
                  </div>
                ))}
              </div>
            )}
            {issues.length === 0 && <div className="text-ok">{t('flow.structureOk')}</div>}
            <p className="pt-2 leading-relaxed text-fg-subtle">{t('flow.selectHint')}</p>
          </div>
        )}
      </div>
    </div>
  )
}