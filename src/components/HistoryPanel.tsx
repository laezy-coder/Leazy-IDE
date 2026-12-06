'use client'

import { useCallback, useEffect, useState } from 'react'
import type { WorkspaceHistoryItem, FileHistoryItem } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { Icon, getFileIcon } from './Icon'

interface HistoryPanelProps {
  onOpenWorkspace: (path: string) => void
  onOpenFile: (path: string) => void
  /** 侧边栏模式：只展示工作区历史，并在条目中显示路径。 */
  workspacesOnly?: boolean
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const now = Date.now()
  const diff = now - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`
  return d.toLocaleDateString('zh-CN')
}

export function HistoryPanel({ onOpenWorkspace, onOpenFile, workspacesOnly }: HistoryPanelProps) {
  const [workspaces, setWorkspaces] = useState<WorkspaceHistoryItem[]>([])
  const [files, setFiles] = useState<FileHistoryItem[]>([])
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setLoading(true)
    const wsRes = await leazy.history.workspaces()
    if (wsRes.ok) setWorkspaces(wsRes.data)
    if (!workspacesOnly) {
      const fileRes = await leazy.history.files()
      if (fileRes.ok) setFiles(fileRes.data)
    }
    setLoading(false)
  }, [workspacesOnly])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleRemoveWorkspace = useCallback(async (id: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    setWorkspaces((prev) => prev.filter((w) => w.id !== id))
    await leazy.history.removeWorkspace({ id })
  }, [])

  const handleRemoveFile = useCallback(async (id: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    setFiles((prev) => prev.filter((f) => f.id !== id))
    await leazy.history.removeFile({ id })
  }, [])

  if (loading && workspaces.length === 0 && files.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">加载中…</p>
  }

  if (workspacesOnly && workspaces.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">暂无最近工作区</p>
  }

  if (workspaces.length === 0 && files.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">暂无历史记录</p>
  }

  return (
    <div className="py-1.5">
      {workspaces.length > 0 && (
        <>
          {!workspacesOnly && (
            <div className="eyebrow px-3 pb-1 pt-1.5">工作区（{workspaces.length}）</div>
          )}
          <ul className="space-y-px px-1.5">
            {workspaces.map((ws) => (
              <li key={ws.id} className="group flex items-center">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
                  title={ws.path}
                  onClick={() => onOpenWorkspace(ws.path)}
                >
                  <Icon name="folder" size={14} className="shrink-0 text-fg-subtle" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate">{ws.name}</span>
                      <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle">
                        {formatTime(ws.lastOpenedAt)}
                      </span>
                    </span>
                    {workspacesOnly && (
                      <span className="block truncate text-[10px] text-fg-subtle" title={ws.path}>
                        {ws.path}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  title="移除历史"
                  aria-label="移除历史"
                  className="icon-btn mr-1 h-5 w-5 opacity-0 hover:text-danger group-hover:opacity-100"
                  onClick={() => void handleRemoveWorkspace(ws.id)}
                >
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {!workspacesOnly && files.length > 0 && (
        <>
          <div className="eyebrow px-3 pb-1 pt-3">最近文件（{files.length}）</div>
          <ul className="space-y-px px-1.5">
            {files.map((f) => {
              const name = f.path.split(/[/\\]/).pop() ?? f.path
              return (
                <li key={f.id} className="group flex items-center">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
                    title={f.path}
                    onClick={() => onOpenFile(f.path)}
                  >
                    <Icon name={getFileIcon(name)} size={14} className="shrink-0 text-fg-subtle" />
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle">{formatTime(f.openedAt)}</span>
                  </button>
                  <button
                    type="button"
                    title="移除历史"
                    aria-label="移除历史"
                    className="icon-btn mr-1 h-5 w-5 opacity-0 hover:text-danger group-hover:opacity-100"
                    onClick={() => void handleRemoveFile(f.id)}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}