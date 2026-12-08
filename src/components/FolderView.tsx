'use client'

import { useCallback, useEffect, useState } from 'react'
import type { DirEntry } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { Icon, FileIcon } from './Icon'

interface FolderViewProps {
  path: string
  name: string
  onOpenFile: (entry: DirEntry) => void
  onOpenFolder: (entry: DirEntry) => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 文件夹标签页内容：目录文件列表概览。 */
export function FolderView({ path, name, onOpenFile, onOpenFolder }: FolderViewProps) {
  const { t } = useI18n()
  const [entries, setEntries] = useState<DirEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const res = await leazy.fs.listDir({ path })
    if (res.ok) setEntries(res.data)
    else setError(res.error.message)
    setLoading(false)
  }, [path])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-base">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <Icon name="folder" size={14} className="shrink-0 text-fg-subtle" />
        <span className="truncate text-[12.5px] font-medium text-fg">{name}</span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-fg-subtle">{path}</span>
        <button
          type="button"
          onClick={() => void load()}
          title={t('files.refresh')}
          aria-label={t('files.refreshDir')}
          className="icon-btn h-6 w-6"
        >
          <Icon name="refresh" size={13} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {loading ? (
          <p className="text-[11px] text-fg-muted">{t('files.loading')}</p>
        ) : error ? (
          <p className="text-[11px] text-danger">{error}</p>
        ) : entries.length === 0 ? (
          <p className="text-[11px] text-fg-muted">{t('files.emptyFolderShort')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {entries.map((entry) => (
              <button
                key={entry.path}
                type="button"
                onClick={() =>
                  entry.type === 'directory' ? onOpenFolder(entry) : onOpenFile(entry)
                }
                className="flex items-center gap-2 rounded-md border border-line-subtle bg-bg-panel px-2.5 py-2 text-left transition duration-[var(--dur-1)] ease-out hover:border-line hover:bg-bg-hover"
                title={entry.path}
              >
                {entry.type === 'directory' ? (
                  <Icon name="folder" size={14} className="shrink-0 text-fg-subtle" />
                ) : (
                  <FileIcon name={entry.name} size={14} className="text-fg-subtle" />
                )}
                <span className="min-w-0 flex-1 truncate text-[12px] text-fg">{entry.name}</span>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-fg-subtle">
                  {entry.type === 'file' ? formatSize(entry.size) : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}