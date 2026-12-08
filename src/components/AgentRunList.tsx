'use client'

import type { AgentRunRecord, AgentRunStatus } from '@shared/ipc.types'
import { useI18n, type MessageKey } from '@/i18n'
import { relativeTime } from '@/i18n/keys'
import { Icon } from './Icon'

interface AgentRunListProps {
  runs: AgentRunRecord[]
  onRollback: (runId: string) => void
  onRetry: (run: AgentRunRecord) => void
  busyRunId?: string | null
}

const STATUS_KEY: Record<AgentRunStatus, MessageKey> = {
  running: 'agentRuns.running',
  completed: 'agentRuns.completed',
  stopped: 'agentRuns.stopped',
  failed: 'agentRuns.failed',
  interrupted: 'agentRuns.interrupted',
}

const STATUS_COLOR: Record<AgentRunStatus, string> = {
  running: 'text-accent',
  completed: 'text-ok',
  stopped: 'text-fg-subtle',
  failed: 'text-danger',
  interrupted: 'text-warn',
}

/** 未完成 Agent 运行的横幅：重启后仍可回滚或从上次输入重试。 */
export function AgentRunList({ runs, onRollback, onRetry, busyRunId }: AgentRunListProps) {
  const { t } = useI18n()
  if (runs.length === 0) return null

  return (
    <div className="rounded-lg border border-line bg-bg-elevated px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <Icon name="history" size={12} className="shrink-0 text-warn" />
        <span className="text-[11.5px] font-medium text-fg">
          {t('agentRuns.title')} ({runs.length})
        </span>
      </div>
      <p className="mt-0.5 text-[10px] text-fg-subtle">{t('agentRuns.hint')}</p>
      <ul className="mt-1.5 space-y-1.5">
        {runs.map((run) => {
          const busy = busyRunId === run.runId
          return (
            <li
              key={run.runId}
              className="flex flex-wrap items-center gap-1.5 rounded-md border border-line-subtle bg-bg-base px-2 py-1.5"
            >
              <span className={`text-[10px] font-medium ${STATUS_COLOR[run.status]}`}>
                {t(STATUS_KEY[run.status])}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-fg" title={run.title}>
                {run.title || run.runId}
              </span>
              <span className="text-[10px] text-fg-subtle">
                {relativeTime(t, run.updatedAt)} · {t('agentRuns.files', { count: run.steps.reduce((sum, step) => sum + (step.files?.length ?? 0), 0) })}
              </span>
              {run.hasCheckpoint ? (
                <button
                  type="button"
                  onClick={() => onRollback(run.runId)}
                  disabled={busy}
                  className="btn h-6 px-2 text-[10.5px] disabled:opacity-50"
                >
                  {busy ? t('agent.rollingBack') : t('agentRuns.rollback')}
                </button>
              ) : (
                <span className="text-[10px] text-fg-subtle">{t('agentRuns.noCheckpoint')}</span>
              )}
              <button
                type="button"
                onClick={() => onRetry(run)}
                className="btn h-6 px-2 text-[10.5px]"
              >
                {t('agentRuns.retry')}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
