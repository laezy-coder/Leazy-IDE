'use client'

import { useCallback, useEffect, useState } from 'react'
import type { FlowGraph, FlowStatus, SubWorkspace } from '@/lib/flowchart-types'
import {
  computeCompletion,
  countBoundActions,
  countStatuses,
  createEmptyGraph,
  parseGraphOrNull,
  WORKFLOW_FILENAME,
} from '@/lib/flowchart-types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { FlowchartView } from './FlowchartView'
import { FlowEditor } from './FlowEditor'
import { FlowStatusBadge } from './FlowStatusBadge'
import { Icon } from './Icon'

export interface FlowFocus {
  subWorkspacePath: string
  nodeId: string
}

interface WorkflowOverviewProps {
  workspacePath: string | null
  workspaceName: string | null
  onOpenFile?: (path: string) => void
  /** 双击节点打开绑定文件（与 onOpenFile 分开语义，便于定位）。 */
  onOpenFilePath?: (path: string) => void
  /** 外部定位请求：进入对应子工作区并高亮节点。 */
  focus?: FlowFocus | null
  /** 保存流程后通知外部（用于刷新文件→流程归属映射）。 */
  onFlowSaved?: () => void
}

export function WorkflowOverview({
  workspacePath,
  workspaceName,
  onOpenFile,
  onOpenFilePath,
  focus,
  onFlowSaved,
}: WorkflowOverviewProps) {
  const { t } = useI18n()
  const [subWorkspaces, setSubWorkspaces] = useState<SubWorkspace[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)

  const scan = useCallback(async () => {
    if (!workspacePath) return
    const leazy = getLeazy()
    if (!leazy) return
    setLoading(true)
    setError(null)
    setSelectedPath(null)

    try {
      const res = await leazy.fs.listDir({ path: workspacePath })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      const dirs = res.data.filter(
        (e) =>
          e.type === 'directory' &&
          !e.name.startsWith('.') &&
          e.name !== 'node_modules',
      )

      const results: SubWorkspace[] = []
      for (const dir of dirs) {
        const workflowFile = `${dir.path}/${WORKFLOW_FILENAME}`
        let graph = createEmptyGraph(t('flow.nodeTypes.start'))
        let hasWorkflowFile = false
        try {
          const wfRes = await leazy.fs.readText({ path: workflowFile })
          if (wfRes.ok) {
            const parsed = parseGraphOrNull(wfRes.data.content)
            if (parsed) {
              graph = parsed
              hasWorkflowFile = true
            }
          }
        } catch {
          // 单个目录读取/解析失败不应影响整体列表
        }
        results.push({
          name: dir.name,
          path: dir.path,
          workflowFile,
          graph,
          hasWorkflowFile,
          dirty: false,
        })
      }

      results.sort((a, b) => a.name.localeCompare(b.name))
      setSubWorkspaces(results)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }, [workspacePath, t])

  useEffect(() => {
    void scan()
  }, [scan])

  useEffect(() => {
    if (!focus) return
    const target = subWorkspaces.find((s) => s.path === focus.subWorkspacePath)
    if (target) setSelectedPath(target.path)
  }, [focus, subWorkspaces])

  const handleSaved = useCallback(
    (path: string, graph: FlowGraph) => {
      setSubWorkspaces((prev) =>
        prev.map((s) =>
          s.path === path ? { ...s, graph, hasWorkflowFile: true, dirty: false } : s,
        ),
      )
      onFlowSaved?.()
    },
    [onFlowSaved],
  )

  const handleDirtyChange = useCallback((path: string, dirty: boolean) => {
    setSubWorkspaces((prev) => {
      let changed = false
      const next = prev.map((s) => {
        if (s.path === path && s.dirty !== dirty) {
          changed = true
          return { ...s, dirty }
        }
        return s
      })
      return changed ? next : prev
    })
  }, [])

  const handleSavedCurrent = useCallback(
    (graph: FlowGraph) => {
      if (selectedPath) handleSaved(selectedPath, graph)
    },
    [selectedPath, handleSaved],
  )

  const handleDirtyChangeCurrent = useCallback(
    (dirty: boolean) => {
      if (selectedPath) handleDirtyChange(selectedPath, dirty)
    },
    [selectedPath, handleDirtyChange],
  )

  const handleOpenJsonCurrent = useCallback(() => {
    const sw = subWorkspaces.find((s) => s.path === selectedPath)
    if (sw && onOpenFile) onOpenFile(sw.workflowFile)
  }, [subWorkspaces, selectedPath, onOpenFile])

  if (!workspacePath) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-elevated text-fg-subtle">
          <Icon name="workflow" size={18} />
        </span>
        <p className="text-xs text-fg-muted">{t('workflow.noWorkspace')}</p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs text-fg-muted">
        {t('workflow.scanningSub')}
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-xs text-danger">{error}</p>
        <button type="button" onClick={() => void scan()} className="btn h-7 text-[11px]">
          {t('workflow.retry')}
        </button>
      </div>
    )
  }

  const selected = subWorkspaces.find((s) => s.path === selectedPath) ?? null

  if (selected) {
    return (
      <div className="flex h-full w-full min-h-0 flex-col">
        <FlowEditor
          key={selected.path}
          subWorkspace={selected}
          onBack={() => setSelectedPath(null)}
          onOpenJson={handleOpenJsonCurrent}
          onOpenFilePath={onOpenFilePath ?? onOpenFile}
          highlightNodeId={
            focus && focus.subWorkspacePath === selected.path ? focus.nodeId : null
          }
          onSaved={handleSavedCurrent}
          onDirtyChange={handleDirtyChangeCurrent}
        />
      </div>
    )
  }

  if (subWorkspaces.length === 0) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 px-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg-elevated text-fg-subtle">
          <Icon name="workflow" size={18} />
        </span>
        <p className="text-[13px] font-medium text-fg">{t('workflow.noDirsTitle')}</p>
        <p className="max-w-xs text-[11px] leading-relaxed text-fg-muted">
          {t('workflow.noDirsHint')}
        </p>
        <p className="max-w-xs text-[11px] leading-relaxed text-fg-subtle">
          {(() => {
            const [before, after] = t('workflow.noDirsHint2', { file: WORKFLOW_FILENAME }).split(
              WORKFLOW_FILENAME,
            )
            return (
              <>
                {before}
                <code className="rounded bg-bg-elevated px-1 py-0.5 font-mono text-[10px] text-accent">
                  {WORKFLOW_FILENAME}
                </code>
                {after}
              </>
            )
          })()}
        </p>
        <button type="button" onClick={() => void scan()} className="btn btn-ghost mt-1 h-7 gap-1 text-[11px]">
          <Icon name="refresh" size={13} />
          {t('workflow.refresh')}
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-line-subtle bg-bg-panel px-4">
        <span className="text-[13px] font-semibold text-fg">{t('workflow.title')}</span>
        <span className="text-[11px] text-fg-subtle">
          {t('workflow.summary', { name: workspaceName ?? '', count: subWorkspaces.length })}
        </span>
        <div className="flex-1" />
        <button type="button" onClick={() => void scan()} className="btn btn-ghost h-7 gap-1 text-[11px]">
          <Icon name="refresh" size={13} />
          {t('workflow.refresh')}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {subWorkspaces.map((sw) => {
            const counts = countStatuses(sw.graph)
            const completion = computeCompletion(sw.graph)
            const boundActions = countBoundActions(sw.graph)
            const statusSummary: FlowStatus =
              counts.error > 0
                ? 'error'
                : counts.active > 0
                  ? 'active'
                  : counts.done > 0 && counts.done === sw.graph.nodes.length
                    ? 'done'
                    : 'idle'
            return (
              <button
                key={sw.path}
                type="button"
                onClick={() => setSelectedPath(sw.path)}
                className="group flex flex-col overflow-hidden rounded-card border border-line bg-bg-panel text-left shadow-panel transition duration-[var(--dur-2)] ease-out hover:-translate-y-px hover:border-accent hover:shadow-menu"
              >
                <div className="flex items-center gap-2 border-b border-line-subtle px-4 py-3">
                  <FlowStatusBadge status={statusSummary} showLabel={false} />
                  <span className="truncate text-[13px] font-semibold text-fg">{sw.name}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                      sw.hasWorkflowFile
                        ? 'bg-bg-elevated text-fg-muted'
                        : 'bg-accent-soft text-accent'
                    }`}
                  >
                    {sw.hasWorkflowFile ? 'json' : t('workflow.skeleton')}
                  </span>
                  {sw.dirty && sw.hasWorkflowFile && (
                    <span className="shrink-0 text-[10px] text-warn">{t('workflow.unsaved')}</span>
                  )}
                  <div className="flex-1" />
                  <Icon
                    name="arrow-right"
                    size={15}
                    className="shrink-0 text-fg-subtle transition-colors group-hover:text-accent"
                  />
                </div>
                <div className="h-48 bg-bg-base">
                  <FlowchartView graph={sw.graph} mini />
                </div>
                <div className="flex items-center gap-3.5 border-t border-line-subtle px-4 py-2.5 text-[11px] text-fg-subtle">
                  <span>{t('workflow.nodesShort', { count: sw.graph.nodes.length })}</span>
                  <span>{t('workflow.edgesShort', { count: sw.graph.edges.length })}</span>
                  <span className="text-fg-muted">
                    {t('workflow.actions', { count: boundActions })}
                  </span>
                  <span className="ml-auto font-mono tabular-nums text-fg-muted">
                    {Math.round(completion * 100)}%
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}