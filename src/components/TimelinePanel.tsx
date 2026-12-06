'use client'

import { useCallback, useEffect, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { Icon, getFileIcon } from './Icon'

interface TimelinePanelProps {
  workspacePath: string | null
  activeFilePath: string | null
  onJumpToLine: (line: number) => void
  /** 点击时间线条目打开文件。 */
  onOpenFile?: (path: string) => void
}

interface TimelineEntry {
  path: string
  name: string
  mtime: number
  size: number
  type: string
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


export function TimelinePanel({ workspacePath, activeFilePath, onOpenFile }: TimelinePanelProps) {
  const [entries, setEntries] = useState<TimelineEntry[]>([])
  const [loading, setLoading] = useState(false)

  const scanTimeline = useCallback(async () => {
    if (!workspacePath) return
    const leazy = getLeazy()
    if (!leazy) return
    setLoading(true)

    const allEntries: TimelineEntry[] = []
    const seen = new Set<string>()

    const walk = async (dir: string, depth: number) => {
      if (depth > 3) return
      const res = await leazy.fs.listDir({ path: dir })
      if (!res.ok) return
      for (const entry of res.data) {
        if (seen.has(entry.path)) continue
        seen.add(entry.path)
        if (entry.type === 'directory') {
          if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next') continue
          await walk(entry.path, depth + 1)
        } else {
          allEntries.push({
            path: entry.path,
            name: entry.name,
            mtime: entry.mtime,
            size: entry.size,
            type: entry.type,
          })
        }
      }
    }

    await walk(workspacePath, 0)
    allEntries.sort((a, b) => b.mtime - a.mtime)
    setEntries(allEntries.slice(0, 50))
    setLoading(false)
  }, [workspacePath])

  useEffect(() => {
    void scanTimeline()
  }, [scanTimeline])

  if (!workspacePath) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">未打开工作区</p>
  }

  if (loading) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">扫描中…</p>
  }

  if (entries.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">无文件记录</p>
  }

  return (
    <div className="py-1.5">
      <div className="eyebrow px-3 pb-1 pt-1.5">最近修改（{entries.length}）</div>
      <ul className="space-y-px px-1.5">
        {entries.map((entry) => {
          const isActive = entry.path === activeFilePath
          return (
            <li key={entry.path}>
              <button
                type="button"
                onClick={() => onOpenFile?.(entry.path)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors ${
                  isActive
                    ? 'bg-accent-soft text-fg'
                    : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                }`}
                title={entry.path}
              >
                <Icon name={getFileIcon(entry.name)} size={14} className="shrink-0 text-fg-subtle" />
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle">{formatTime(entry.mtime)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}