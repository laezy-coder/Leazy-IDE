'use client'

import { useEffect, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

interface OfficePreviewProps {
  path: string
  name: string
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function OfficePreview({ path, name }: OfficePreviewProps) {
  const { t } = useI18n()
  const [size, setSize] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)

  useEffect(() => {
    let cancelled = false
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.fs.stat({ path }).then((res) => {
      if (cancelled) return
      if (res.ok) setSize(res.data.size)
    })
    return () => {
      cancelled = true
    }
  }, [path])

  const ext = name.split('.').pop()?.toLowerCase() ?? ''

  const openExternally = async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setOpening(true)
    setError(null)
    const res = await leazy.app.openPath({ path })
    setOpening(false)
    if (!res.ok) setError(res.error.message)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-base">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <span className="truncate text-[11px] text-fg-muted">{name}</span>
        <span className="shrink-0 rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] uppercase text-fg-subtle">
          {ext || 'office'}
        </span>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card border border-line-subtle bg-bg-panel p-8 shadow-panel">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Icon name="file-text" size={28} />
          </div>
          <div className="w-full text-center">
            <p className="truncate text-[13px] font-semibold text-fg" title={name}>
              {name}
            </p>
            <p className="mt-1 font-mono text-[10px] text-fg-subtle">
              {t('preview.officeDoc', { ext: ext.toUpperCase() })}
              {size !== null ? ` · ${formatSize(size)}` : ''}
            </p>
          </div>
          <p className="text-center text-[11px] leading-relaxed text-fg-muted">
            {t('preview.officeHint')}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void openExternally()}
              disabled={opening}
              className="btn btn-primary gap-1.5"
            >
              <Icon name="popout" size={12} />
              {opening ? t('preview.opening') : t('preview.openExternal')}
            </button>
            <button
              type="button"
              onClick={() => {
                const leazy = getLeazy()
                if (leazy) void leazy.app.showInFolder({ path })
              }}
              className="btn gap-1.5"
            >
              <Icon name="folder" size={12} />
              {t('preview.showInFolder')}
            </button>
          </div>
          {error && <p className="text-[11px] text-danger">{error}</p>}
        </div>
      </div>
    </div>
  )
}