'use client'

import { useCallback, useEffect, useState } from 'react'
import type { GitBranches, GitCommit, GitStatus } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { EmptyState } from './EmptyState'
import { Icon } from './Icon'

type GitTab = 'changes' | 'history'

interface GitPanelProps {
  workspacePath: string | null
  onOpenFile?: (path: string) => void
}

function joinPath(root: string, relative: string): string {
  return `${root.replace(/[/\\]+$/, '')}/${relative}`
}

function statusColor(char: string): string {
  if (char === 'M') return 'text-warn'
  if (char === 'A') return 'text-ok'
  if (char === 'D') return 'text-danger'
  if (char === '?') return 'text-fg-muted'
  if (char === 'R' || char === 'C') return 'text-accent'
  return 'text-fg-muted'
}

export function GitPanel({ workspacePath, onOpenFile }: GitPanelProps) {
  const { t } = useI18n()
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [branches, setBranches] = useState<GitBranches | null>(null)
  const [commits, setCommits] = useState<GitCommit[]>([])
  const [tab, setTab] = useState<GitTab>('changes')
  const [message, setMessage] = useState('')
  const [diff, setDiff] = useState<{ path: string; staged: boolean; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    if (!workspacePath) return
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    const [statusRes, branchRes] = await Promise.all([
      leazy.git.status({ cwd: workspacePath }),
      leazy.git.branches({ cwd: workspacePath }),
    ])
    if (statusRes.ok) setStatus(statusRes.data)
    else setError(statusRes.error.message)
    if (branchRes.ok) setBranches(branchRes.data)
  }, [workspacePath])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const loadLog = useCallback(async () => {
    if (!workspacePath) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.git.log({ cwd: workspacePath, limit: 20 })
    if (res.ok) setCommits(res.data)
    else setError(res.error.message)
  }, [workspacePath])

  useEffect(() => {
    if (tab === 'history') void loadLog()
  }, [tab, loadLog, status])

  const runAction = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true)
      setError(null)
      try {
        await action()
      } finally {
        setBusy(false)
      }
    },
    [],
  )

  const handleStage = useCallback(
    (path: string) => {
      const leazy = getLeazy()
      if (!leazy || !workspacePath) return
      void runAction(async () => {
        const res = await leazy.git.stage({ cwd: workspacePath, paths: [path] })
        if (!res.ok) setError(res.error.message)
        await refresh()
      })
    },
    [workspacePath, refresh, runAction],
  )

  const handleUnstage = useCallback(
    (path: string) => {
      const leazy = getLeazy()
      if (!leazy || !workspacePath) return
      void runAction(async () => {
        const res = await leazy.git.unstage({ cwd: workspacePath, paths: [path] })
        if (!res.ok) setError(res.error.message)
        await refresh()
      })
    },
    [workspacePath, refresh, runAction],
  )

  const handleCommit = useCallback(() => {
    const leazy = getLeazy()
    if (!leazy || !workspacePath || !message.trim()) return
    void runAction(async () => {
      const res = await leazy.git.commit({ cwd: workspacePath, message: message.trim() })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setMessage('')
      await refresh()
      if (tab === 'history') await loadLog()
    })
  }, [workspacePath, message, refresh, loadLog, tab, runAction])

  const showDiff = useCallback(
    async (relativePath: string, staged: boolean) => {
      const leazy = getLeazy()
      if (!leazy || !workspacePath) return
      if (diff?.path === relativePath && diff.staged === staged) {
        setDiff(null)
        return
      }
      const res = await leazy.git.diff({ cwd: workspacePath, path: relativePath, staged })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setDiff({ path: relativePath, staged, text: res.data })
    },
    [workspacePath, diff],
  )

  const handleCheckout = useCallback(
    (branch: string) => {
      const leazy = getLeazy()
      if (!leazy || !workspacePath || !branch) return
      void runAction(async () => {
        const res = await leazy.git.checkout({ cwd: workspacePath, branch })
        if (!res.ok) {
          setError(res.error.message)
          return
        }
        await refresh()
      })
    },
    [workspacePath, refresh, runAction],
  )

  if (!workspacePath) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-bg-elevated text-fg-subtle">
          <Icon name="git" size={16} />
        </span>
        <p className="text-xs text-fg-muted">{t('git.noWorkspace')}</p>
      </div>
    )
  }

  const staged = status?.files.filter((f) => f.staged) ?? []
  const unstaged = status?.files.filter((f) => !f.staged) ?? []
  const changedCount = status?.files.length ?? 0

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-line-subtle bg-bg-panel px-2.5">
        <Icon name="git" size={14} className="shrink-0 text-accent" />
        {branches?.all.length ? (
          <select
            value={branches.current}
            onChange={(e) => handleCheckout(e.target.value)}
            className="field h-6 min-w-0 flex-1 border-transparent bg-transparent px-1 text-[11px] font-medium"
            title={t('git.switchBranch')}
          >
            {branches.all.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        ) : (
          <span className="min-w-0 flex-1 truncate text-[11px] text-fg-muted">
            {status?.branch || t('git.noBranch')}
          </span>
        )}
        {status && (status.ahead > 0 || status.behind > 0) && (
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-fg-subtle">
            {status.ahead > 0 && `↑${status.ahead}`}
            {status.behind > 0 && ` ↓${status.behind}`}
          </span>
        )}
        <button
          type="button"
          onClick={() => void refresh()}
          title={t('git.refresh')}
          aria-label={t('git.refreshStatus')}
          className="icon-btn h-6 w-6"
        >
          <Icon name="refresh" size={13} />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 border-b border-line-subtle px-2 py-1">
        <button
          type="button"
          onClick={() => setTab('changes')}
          className={`h-7 flex-1 rounded-md text-[11px] font-medium transition duration-[var(--dur-1)] ease-out ${
            tab === 'changes'
              ? 'bg-bg-elevated text-fg'
              : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
          }`}
        >
          {changedCount > 0 ? t('git.changesCount', { count: changedCount }) : t('git.changes')}
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`h-7 flex-1 rounded-md text-[11px] font-medium transition duration-[var(--dur-1)] ease-out ${
            tab === 'history'
              ? 'bg-bg-elevated text-fg'
              : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
          }`}
        >
          {t('git.history')}
        </button>
      </div>

      {error && (
        <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[11px] text-danger">{error}</div>
      )}

      {tab === 'changes' ? (
        <>
          <div className="min-h-0 flex-1 overflow-auto">
            {!status ? (
              <p className="px-3 py-3 text-[11px] text-fg-muted">{t('git.loadingStatus')}</p>
            ) : !status.isRepo ? (
              <div className="m-3 rounded-lg border border-line-subtle bg-bg-panel p-3 text-[11px] text-fg-muted">
                <p className="font-medium text-fg">{t('git.notRepoTitle')}</p>
                <p className="mt-1 leading-relaxed">{t('git.notRepoHint')}</p>
              </div>
            ) : changedCount === 0 ? (
              <EmptyState className="h-full" illustration="git" message={t('git.noChanges')} />
            ) : (
              <div className="py-1.5">
                {staged.length > 0 && (
                  <div className="mb-1">
                    <div className="eyebrow px-3 pb-1 pt-1.5">{t('git.staged')}</div>
                    {staged.map((f) => (
                      <div key={`staged-${f.path}`}>
                        <div className="group flex h-7 items-center gap-1.5 px-2.5 text-[12px] transition-colors hover:bg-bg-hover">
                          <span className={`w-3.5 shrink-0 font-mono text-[10px] font-semibold ${statusColor(f.indexStatus)}`}>
                            {f.indexStatus}
                          </span>
                          <button
                            type="button"
                            className="min-w-0 flex-1 truncate text-left"
                            title={f.path}
                            onClick={() => void showDiff(f.path, true)}
                          >
                            {f.path.split('/').pop()}
                          </button>
                          <button
                            type="button"
                            title={t('git.unstage')}
                            aria-label={t('git.unstage')}
                            className="icon-btn h-5 w-5 opacity-0 hover:text-danger group-hover:opacity-100"
                            onClick={() => handleUnstage(f.path)}
                          >
                            <Icon name="x" size={11} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {unstaged.length > 0 && (
                  <div>
                    <div className="eyebrow px-3 pb-1 pt-1.5">{t('git.unstaged')}</div>
                    {unstaged.map((f) => (
                      <div key={`unstaged-${f.path}`}>
                        <div className="group flex h-7 items-center gap-1.5 px-2.5 text-[12px] transition-colors hover:bg-bg-hover">
                          <span
                            className={`w-3.5 shrink-0 font-mono text-[10px] font-semibold ${statusColor(
                              f.workStatus !== ' ' ? f.workStatus : f.indexStatus,
                            )}`}
                          >
                            {f.workStatus !== ' ' ? f.workStatus : f.indexStatus}
                          </span>
                          <button
                            type="button"
                            className="min-w-0 flex-1 truncate text-left"
                            title={f.path}
                            onClick={() => void showDiff(f.path, false)}
                          >
                            {f.path.split('/').pop()}
                          </button>
                          <button
                            type="button"
                            title={t('git.openFile')}
                            aria-label={t('git.openFile')}
                            className="icon-btn h-5 w-5 opacity-0 hover:text-accent group-hover:opacity-100"
                            onClick={() => onOpenFile?.(joinPath(workspacePath, f.path))}
                          >
                            <Icon name="edit" size={11} />
                          </button>
                          <button
                            type="button"
                            title={t('git.stage')}
                            aria-label={t('git.stageChanges')}
                            className="icon-btn h-5 w-5 opacity-0 hover:text-ok group-hover:opacity-100"
                            onClick={() => handleStage(f.path)}
                          >
                            <Icon name="check" size={11} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {diff && (
              <div className="mt-1 border-t border-line-subtle bg-bg-base">
                <div className="flex items-center gap-1 px-3 py-1.5 text-[10px] text-fg-subtle">
                  <span className="truncate">
                    {diff.path} {diff.staged ? t('git.stagedSuffix') : ''}
                  </span>
                  <div className="flex-1" />
                  <button type="button" aria-label={t('git.closeDiff')} className="icon-btn hit-32 h-5 w-5" onClick={() => setDiff(null)}>
                    <Icon name="x" size={10} />
                  </button>
                </div>
                <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all px-3 pb-2.5 font-mono text-[10.5px] leading-relaxed text-fg-muted">
                  {diff.text || t('git.noDiff')}
                </pre>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-line-subtle bg-bg-panel p-2.5">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('git.commitPlaceholder')}
              rows={2}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  handleCommit()
                }
              }}
              className="w-full resize-none rounded-md border border-line bg-bg-base px-2 py-1.5 text-[12px] text-fg outline-none transition duration-[var(--dur-1)] ease-out placeholder:text-fg-subtle focus:border-accent"
            />
            <button
              type="button"
              onClick={handleCommit}
              disabled={busy || !message.trim() || staged.length === 0}
              className="btn btn-primary mt-2 w-full gap-1.5"
            >
              <Icon name="check" size={12} />
              {busy ? t('git.committing') : t('git.commitCount', { count: staged.length })}
            </button>
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          {commits.length === 0 ? (
            <p className="px-3 py-3 text-[11px] text-fg-muted">{t('git.noCommits')}</p>
          ) : (
            <ul className="py-1">
              {commits.map((c) => (
                <li key={c.hash} className="px-3 py-2 transition-colors hover:bg-bg-hover">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-accent">
                      {c.shortHash}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-fg" title={c.message}>
                      {c.message}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[10px] text-fg-subtle">
                    {c.author} · {c.date}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}