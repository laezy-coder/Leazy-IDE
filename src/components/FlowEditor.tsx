'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  FlowGraph,
  FlowNode,
  FlowNodeType,
  FlowSelection,
  SubWorkspace,
} from '@/lib/flowchart-types'
import {
  defaultNodePosition,
  nextNodeId,
  removeEdge,
  removeNode,
  serializeGraph,
  validateEdge,
  validateGraph,
} from '@/lib/flowchart-types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { nodeTypeLabel } from '@/i18n/keys'
import { FlowCanvas } from './FlowCanvas'
import { FlowNodePalette } from './FlowNodePalette'
import { FlowPropertyPanel } from './FlowPropertyPanel'
import { Icon } from './Icon'

interface FlowEditorProps {
  subWorkspace: SubWorkspace
  onBack: () => void
  onOpenJson: () => void
  onOpenFilePath?: (path: string) => void
  highlightNodeId?: string | null
  onSaved: (graph: FlowGraph) => void
  onDirtyChange: (dirty: boolean) => void
  /** 画布数据变化时同步给上层（标签页保留未保存改动）。 */
  onGraphChange?: (graph: FlowGraph) => void
}

export function FlowEditor({
  subWorkspace,
  onBack,
  onOpenJson,
  onOpenFilePath,
  highlightNodeId,
  onSaved,
  onDirtyChange,
  onGraphChange,
}: FlowEditorProps) {
  const { t } = useI18n()
  const [graph, setGraph] = useState<FlowGraph>(subWorkspace.graph)
  const [selection, setSelection] = useState<FlowSelection>(null)
  const [dirty, setDirty] = useState(!subWorkspace.hasWorkflowFile)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 2400)
    return () => window.clearTimeout(timer)
  }, [hint])

  const markDirty = useCallback(() => setDirty(true), [])

  const onGraphChangeRef = useRef(onGraphChange)
  useEffect(() => {
    onGraphChangeRef.current = onGraphChange
  }, [onGraphChange])
  useEffect(() => {
    onGraphChangeRef.current?.(graph)
  }, [graph])

  const addNode = useCallback(
    (type: FlowNodeType, at?: { x: number; y: number }) => {
      if (type === 'start' && graph.nodes.some((n) => n.type === 'start')) {
        setHint(t('flow.onlyOneStart'))
        return
      }
      setGraph((g) => {
        const pos = at ?? defaultNodePosition(g)
        const node: FlowNode = {
          id: nextNodeId(g),
          label: nodeTypeLabel(t, type),
          type,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
        }
        return { ...g, nodes: [...g.nodes, node] }
      })
      markDirty()
    },
    [graph.nodes, markDirty, t],
  )

  const moveNode = useCallback((id: string, x: number, y: number) => {
    setGraph((g) => ({
      ...g,
      nodes: g.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
    }))
  }, [])

  const moveEnd = useCallback(() => markDirty(), [markDirty])

  const updateNode = useCallback(
    (id: string, patch: Partial<FlowNode>) => {
      if (
        patch.type === 'start' &&
        graph.nodes.some((n) => n.id !== id && n.type === 'start')
      ) {
        setHint(t('flow.onlyOneStart'))
        return
      }
      setGraph((g) => ({
        ...g,
        nodes: g.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
      }))
      markDirty()
    },
    [graph.nodes, markDirty, t],
  )

  const deleteNode = useCallback(
    (id: string) => {
      setGraph((g) => removeNode(g, id))
      setSelection(null)
      markDirty()
    },
    [markDirty],
  )

  const connect = useCallback(
    (from: string, to: string) => {
      const check = validateEdge(graph, from, to)
      if (!check.ok) {
        setHint(check.reasonKey ? t(check.reasonKey) : t('flow.issues.cannotConnect'))
        return
      }
      setGraph((g) => ({ ...g, edges: [...g.edges, { from, to, label: '' }] }))
      setSelection({ kind: 'edge', from, to })
      markDirty()
    },
    [graph, markDirty, t],
  )

  const updateEdgeLabel = useCallback(
    (from: string, to: string, label: string) => {
      setGraph((g) => ({
        ...g,
        edges: g.edges.map((e) => (e.from === from && e.to === to ? { ...e, label } : e)),
      }))
      markDirty()
    },
    [markDirty],
  )

  const deleteEdge = useCallback(
    (from: string, to: string) => {
      setGraph((g) => removeEdge(g, from, to))
      setSelection(null)
      markDirty()
    },
    [markDirty],
  )

  const handleSave = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) {
      setError(t('flow.bridgeMissing'))
      return
    }
    setSaving(true)
    setError(null)
    try {
      const res = await leazy.fs.writeFile({
        path: subWorkspace.workflowFile,
        content: serializeGraph(graph),
      })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setDirty(false)
      onSaved(graph)
      setHint(t('flow.saved'))
    } catch (e) {
      setError(String(e))
    } finally {
      setSaving(false)
    }
  }, [graph, subWorkspace.workflowFile, onSaved, t])

  const handleBack = useCallback(() => {
    if (dirty) {
      setConfirmLeave(true)
      return
    }
    onBack()
  }, [dirty, onBack])

  const handleNodeActivate = useCallback(
    (node: FlowNode) => {
      const action = node.action
      if (!action || action.kind === 'none' || !action.target) {
        setSelection({ kind: 'node', id: node.id })
        setHint(t('flow.unboundAction'))
        return
      }
      const isAbsolute = /^[a-zA-Z]:[\\/]|^\//.test(action.target)
      const absPath = isAbsolute
        ? action.target
        : `${subWorkspace.path}/${action.target.replace(/^\.\//, '')}`
      if (action.kind === 'open-file') {
        onOpenFilePath?.(absPath)
      } else if (action.kind === 'open-folder') {
        const leazy = getLeazy()
        if (leazy) void leazy.app.showInFolder({ path: absPath })
      } else {
        setHint(t('flow.scriptAction', { target: action.target }))
      }
    },
    [subWorkspace.path, onOpenFilePath, t],
  )

  const selectedNode =
    selection?.kind === 'node'
      ? graph.nodes.find((n) => n.id === selection.id) ?? null
      : null
  const selectedEdge =
    selection?.kind === 'edge'
      ? graph.edges.find((e) => e.from === selection.from && e.to === selection.to) ?? null
      : null
  const issues = validateGraph(graph)

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <button
          type="button"
          onClick={handleBack}
          className="btn btn-ghost h-7 gap-1 text-[11px]"
        >
          <Icon name="arrow-left" size={13} />
          {t('flow.back')}
        </button>
        <span className="truncate text-[12.5px] font-semibold text-fg">{subWorkspace.name}</span>
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
            subWorkspace.hasWorkflowFile
              ? 'bg-bg-elevated text-fg-muted'
              : 'bg-accent-soft text-accent'
          }`}
        >
          {subWorkspace.hasWorkflowFile ? 'workflow.json' : 'demo'}
        </span>
        {dirty && <span className="shrink-0 text-[11px] text-warn">{t('flow.unsavedBadge')}</span>}
        <div className="flex-1" />
        <button
          type="button"
          onClick={onOpenJson}
          disabled={!subWorkspace.hasWorkflowFile}
          title={
            subWorkspace.hasWorkflowFile ? t('flow.openJson') : t('flow.saveBeforeJson')
          }
          className="btn h-7 gap-1 text-[11px]"
        >
          <Icon name="file-json" size={13} />
          {t('flow.viewJson')}
        </button>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="btn btn-primary h-7 gap-1 text-[11px]"
        >
          <Icon name="check" size={13} />
          {saving ? t('flow.saving') : t('flow.save')}
        </button>
      </div>

      {error && (
        <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[11px] text-danger">{error}</div>
      )}
      {hint && (
        <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[11px] text-accent">{hint}</div>
      )}

      <div className="flex min-h-0 flex-1">
        <FlowNodePalette onAdd={(type) => addNode(type)} />
        <div className="min-h-0 min-w-0 flex-1">
          <FlowCanvas
            graph={graph}
            selection={selection}
            onSelect={setSelection}
            onMoveNode={moveNode}
            onMoveEnd={moveEnd}
            onConnect={connect}
            onAddAt={(type, x, y) => addNode(type, { x, y })}
            onNodeActivate={handleNodeActivate}
            highlightNodeId={highlightNodeId}
          />
        </div>
        <FlowPropertyPanel
          graph={graph}
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          onUpdateNode={(patch) => {
            if (selectedNode) updateNode(selectedNode.id, patch)
          }}
          onDeleteNode={() => {
            if (selectedNode) deleteNode(selectedNode.id)
          }}
          onUpdateEdge={(label) => {
            if (selectedEdge) updateEdgeLabel(selectedEdge.from, selectedEdge.to, label)
          }}
          onDeleteEdge={() => {
            if (selectedEdge) deleteEdge(selectedEdge.from, selectedEdge.to)
          }}
        />
      </div>

      <div className="flex h-7 shrink-0 items-center gap-3 border-t border-line-subtle px-3 font-mono text-[10px] tabular-nums text-fg-subtle">
        <span>{t('flow.nodes', { count: graph.nodes.length })}</span>
        <span>{t('flow.edges', { count: graph.edges.length })}</span>
        <span className={dirty ? 'text-warn' : ''}>{dirty ? t('flow.unsavedBadge') : t('flow.savedState')}</span>
        <span
          className={
            issues.length === 0
              ? 'text-ok'
              : issues.some((i) => i.level === 'error')
                ? 'text-danger'
                : 'text-warn'
          }
        >
          {issues.length === 0 ? t('flow.structureOk') : t('flow.issueCount', { count: issues.length })}
        </span>
        <div className="flex-1" />
        <span className="hidden truncate font-sans text-[10px] lg:inline">
          {t('flow.canvasHint')}
        </span>
      </div>

      {confirmLeave && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-overlay backdrop-blur-[2px]">
          <div className="animate-modal w-80 rounded-xl border border-line bg-bg-panel p-5 shadow-float">
            <p className="text-[13px] font-semibold text-fg">{t('flow.unsavedTitle')}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">{t('flow.unsavedHint')}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="btn"
              >
                {t('flow.keepEditing')}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="btn btn-primary"
              >
                {t('flow.discard')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}