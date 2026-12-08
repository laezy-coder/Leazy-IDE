'use client'

import type { AiAgentStep } from '@shared/ipc.types'
import { useI18n, type MessageKey } from '@/i18n'
import { Icon, type IconName } from './Icon'

interface AgentStepListProps {
  steps: AiAgentStep[]
  requestId?: string
  activeRequestId: string | null
  onApprove: (
    requestId: string,
    approvalId: string,
    approved: boolean,
    remember?: 'session' | 'always',
  ) => void
}

const TOOL_ICON: Record<string, IconName> = {
  list_directory: 'folder',
  read_file: 'file-code',
  search_files: 'search',
  write_file: 'edit',
  apply_patch: 'edit',
  run_command: 'terminal',
  git_status: 'git',
  git_diff: 'git',
}

const STATUS_LABEL_KEY: Record<AiAgentStep['status'], MessageKey> = {
  running: 'agent.running',
  'awaiting-approval': 'agent.awaitingApproval',
  done: 'agent.done',
  error: 'agent.error',
  denied: 'agent.denied',
}

const STATUS_COLOR: Record<AiAgentStep['status'], string> = {
  running: 'text-accent',
  'awaiting-approval': 'text-warn',
  done: 'text-ok',
  error: 'text-danger',
  denied: 'text-fg-subtle',
}

export function AgentStepList({
  steps,
  requestId,
  activeRequestId,
  onApprove,
}: AgentStepListProps) {
  const { t } = useI18n()
  if (steps.length === 0) return null

  return (
    <div className="mb-2 space-y-1.5">
      <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-fg-subtle">
        <Icon name="sparkles" size={11} className="text-accent" />
        {t('agent.steps')}
      </div>
      {steps.map((step) => {
        const awaiting =
          step.status === 'awaiting-approval' &&
          Boolean(step.approvalId) &&
          Boolean(requestId) &&
          requestId === activeRequestId
        return (
          <div
            key={step.id}
            className={`rounded-lg border px-2.5 py-2 ${
              awaiting ? 'border-warn bg-bg-elevated' : 'border-line-subtle bg-bg-base'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <Icon
                name={TOOL_ICON[step.tool] ?? 'sparkles'}
                size={12}
                className={`shrink-0 ${STATUS_COLOR[step.status]}`}
              />
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-fg">
                {step.title}
              </span>
              {step.autoApproved && (
                <span
                  className="shrink-0 rounded border border-line px-1 py-px text-[9px] text-fg-subtle"
                  title={t('agent.autoApproved')}
                >
                  {t('agent.autoApproved')}
                </span>
              )}
              <span className={`shrink-0 text-[10px] ${STATUS_COLOR[step.status]}`}>
                {t(STATUS_LABEL_KEY[step.status])}
              </span>
              {step.status === 'running' && (
                <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" />
              )}
            </div>
            {step.detail && (
              <p className="mt-1 break-words text-[10.5px] leading-relaxed text-fg-muted">
                {step.detail}
              </p>
            )}
            {(step.files?.length || step.patchStats) && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-fg-subtle">
                {step.patchStats && (
                  <span className="rounded bg-bg-elevated px-1 py-px font-mono">
                    {t('agent.patchStats', {
                      added: step.patchStats.added,
                      removed: step.patchStats.removed,
                    })}
                  </span>
                )}
                {step.files?.length ? (
                  <span className="min-w-0 truncate" title={step.files.join('\n')}>
                    {t('agent.files')}: {step.files.join(', ')}
                  </span>
                ) : null}
              </div>
            )}
            {step.preview && (
              <pre className="mt-1.5 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded border border-line-subtle bg-bg-panel p-2 font-mono text-[10.5px] leading-relaxed text-fg-muted">
                {step.preview}
              </pre>
            )}
            {step.status === 'awaiting-approval' && !awaiting && (
              <p className="mt-1 text-[10px] text-fg-subtle">
                {t('agent.expired')}
              </p>
            )}
            {awaiting && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onApprove(requestId as string, step.approvalId as string, true)
                  }
                  className="btn btn-primary h-6 px-2 text-[11px]"
                >
                  {t('agent.approve')}
                </button>
                {step.autoApproveEligible !== false && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onApprove(
                          requestId as string,
                          step.approvalId as string,
                          true,
                          'session',
                        )
                      }
                      className="btn h-6 px-2 text-[11px]"
                    >
                      {t('agent.allowSession')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onApprove(
                          requestId as string,
                          step.approvalId as string,
                          true,
                          'always',
                        )
                      }
                      className="btn h-6 px-2 text-[11px]"
                      title={t('agent.rememberHint')}
                    >
                      {step.tool === 'run_command'
                        ? t('agent.allowAlwaysCommand')
                        : t('agent.allowAlwaysTool')}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onApprove(requestId as string, step.approvalId as string, false)
                  }
                  className="btn h-6 px-2 text-[11px]"
                >
                  {t('agent.deny')}
                </button>
                <span className="text-[10px] text-fg-subtle">
                  {t('agent.approvalHint')}
                </span>
              </div>
            )}
            {step.output && (
              <p className="mt-1 break-words text-[10.5px] leading-relaxed text-fg-subtle">
                {step.output}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
