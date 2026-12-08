'use client'

import type { BookmarkItem } from '@shared/ipc.types'
import { useI18n } from '@/i18n'
import { FileIcon, Icon } from './Icon'

interface BookmarkPanelProps {
  items: BookmarkItem[]
  loading: boolean
  activePath: string | null
  onOpen: (item: BookmarkItem) => void
  onRemove: (item: BookmarkItem) => void
}

function baseName(path: string): string {
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] || path
}

export function BookmarkPanel({ items, loading, activePath, onOpen, onRemove }: BookmarkPanelProps) {
  const { t } = useI18n()
  if (loading && items.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">{t('bookmarks.reading')}</p>
  }

  if (items.length === 0) {
    return (
      <p className="px-3 py-3 text-[11px] leading-relaxed text-fg-muted">
        {t('bookmarks.empty')}
      </p>
    )
  }

  return (
    <ul className="space-y-px px-1.5 py-1.5">
      {items.map((item) => {
        const active = item.path === activePath
        const missing = item.kind === 'missing'
        return (
          <li key={item.id}>
            <div
              className={`group flex items-center rounded-md transition-colors ${
                active ? 'bg-accent-soft text-fg' : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
              } ${missing ? 'opacity-60' : ''}`}
            >
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[12px]"
                title={missing ? t('bookmarks.missing', { path: item.path }) : item.path}
              >
                <span className="flex w-4 shrink-0 items-center justify-center text-fg-subtle">
                  {item.kind === 'directory' ? (
                    <Icon name="folder" size={14} />
                  ) : item.kind === 'missing' ? (
                    <Icon name="problems" size={13} />
                  ) : (
                    <FileIcon name={baseName(item.path)} size={14} />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(item)}
                title={t('bookmarks.remove')}
                className="icon-btn mr-0.5 h-6 w-6 shrink-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
