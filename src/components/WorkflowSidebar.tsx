'use client'

import type { FlowStatus, SubWorkspace } from '@/lib/flowchart-types'
import { computeCompletion, countBoundActions, countStatuses } from '@/lib/flowchart-types'
import { useI18n } from '@/i18n'
import { FlowStatusBadge } from './FlowStatusBadge'
import { Icon } from './Icon'

interface WorkflowSidebarProps {
  items: SubWorkspace[]
  loading: boolean
  error: string | null
  /** 当前激活工作流标签的 workflow.json 路径。 */
  activeWorkflowPath: string | null
  onSelect: (item: SubWorkspace) => void
  onCreate: () => void
  onRefresh: () => void
}

/** 侧边栏工作流列表（纯展示）。 */
export function WorkflowSidebar({
  items,
  loading,
  error,
  activeWorkflowPath,
  onSelect,
  onCreate,
  onRefresh,
}: WorkflowSidebarProps) {
  const { t } = useI18n()
  if (loading && items.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">{t('workflow.scanning')}</p>
  }

  if (error) {
    return (
      <div className="px-3 py-3 text-[11px]">
        <p className="text-danger">{error}</p>
        <button type="button" onClick={onRefresh} className="btn mt-2 h-6 text-[11px]">
          {t('workflow.retry')}
        </button>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-5 py-6 text-center">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-bg-elevated text-fg-subtle">
          <Icon name="workflow" size={16} />
        </span>
        <p className="text-[11px] text-fg-muted">{t('workflow.empty')}</p>
        <button type="button" onClick={onCreate} className="btn btn-primary mt-1 h-7 gap-1 text-[11px]">
          <Icon name="file-plus" size={12} />
          {t('workflow.create')}
        </button>
      </div>
    )
  }

  return (
    <ul className="space-y-0.5 px-1.5 py-1.5">
      {items.map((item) => {
        const counts = countStatuses(item.graph)
        const bound = countBoundActions(item.graph)
        const completion = computeCompletion(item.graph)
        const statusSummary: FlowStatus =
          counts.error > 0
            ? 'error'
            : counts.active > 0
              ? 'active'
              : counts.done > 0 && counts.done === item.graph.nodes.length
                ? 'done'
                : 'idle'
        const active = activeWorkflowPath === item.workflowFile
        return (
          <li key={item.path}>
            <button
              type="button"
              onClick={() => onSelect(item)}
              className={`flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-left transition-colors duration-[var(--dur-1)] ${
                active
                  ? 'bg-accent-soft text-fg'
                  : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
              }`}
              title={item.workflowFile}
            >
              <span className="flex w-full items-center gap-1.5">
                <FlowStatusBadge status={statusSummary} showLabel={false} />
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{item.name}</span>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-fg-subtle">
                  {t('workflow.nodesShort', { count: item.graph.nodes.length })}
                </span>
              </span>
              <span className="flex items-center gap-2 pl-4 text-[10.5px] text-fg-subtle">
                <span>{t('workflow.actions', { count: bound })}</span>
                <span>{Math.round(completion * 100)}%</span>
                <span>{item.hasWorkflowFile ? 'json' : t('workflow.skeleton')}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}