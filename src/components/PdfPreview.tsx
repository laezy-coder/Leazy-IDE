'use client'

import { useEffect, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

interface PdfPreviewProps {
  path: string
  name: string
}

export function PdfPreview({ path, name }: PdfPreviewProps) {
  const { t } = useI18n()
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const leazy = getLeazy()
    if (!leazy) {
      setError(t('preview.bridgeMissing'))
      return
    }
    setDataUrl(null)
    setError(null)
    void leazy.fs.readDataUrl({ path }).then((res) => {
      if (cancelled) return
      if (res.ok) setDataUrl(res.data.dataUrl)
      else setError(res.error.message)
    })
    return () => {
      cancelled = true
    }
  }, [path, t])

  const openExternally = () => {
    const leazy = getLeazy()
    if (leazy) void leazy.app.openPath({ path })
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-base">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <span className="truncate text-[11px] text-fg-muted">{name}</span>
        <span className="shrink-0 rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-fg-subtle">PDF</span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={openExternally}
          className="btn btn-ghost h-6 gap-1 text-[11px]"
        >
          <Icon name="popout" size={12} />
          {t('preview.openExternal')}
        </button>
      </div>
      {error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-xs">
          <p className="text-danger">{error}</p>
          <button
            type="button"
            onClick={openExternally}
            className="btn h-7 text-[11px]"
          >
            {t('preview.openExternal')}
          </button>
        </div>
      ) : dataUrl ? (
        <embed
          type="application/pdf"
          src={dataUrl}
          className="min-h-0 w-full flex-1"
          title={name}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-fg-muted">
          {t('preview.loadingPdf')}
        </div>
      )}
    </div>
  )
}