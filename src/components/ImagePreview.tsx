'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'

interface ImagePreviewProps {
  path: string
  name: string
}

export function ImagePreview({ path, name }: ImagePreviewProps) {
  const { t } = useI18n()
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(true)
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const draggingRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    const leazy = getLeazy()
    if (!leazy) return
    setDataUrl(null)
    setError(null)
    setZoom(1)
    setFit(true)
    setOffset({ x: 0, y: 0 })

    void (async () => {
      const res = await leazy.fs.readImage({ path })
      if (cancelled) return
      if (res.ok) {
        const ext = name.split('.').pop()?.toLowerCase() ?? ''
        if (ext === 'svg') {
          setDataUrl(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(res.data.dataUrl)))}`)
        } else {
          setDataUrl(res.data.dataUrl)
        }
      } else {
        setError(res.error.message)
      }
    })()
    return () => { cancelled = true }
  }, [path, name])

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault()
    setFit(false)
    setZoom((z) => {
      const next = z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)
      return Math.max(0.1, Math.min(20, next))
    })
  }, [])

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (fit) return
    draggingRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
  }, [fit, offset])

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!draggingRef.current) return
      const dx = e.clientX - draggingRef.current.x
      const dy = e.clientY - draggingRef.current.y
      setOffset({ x: draggingRef.current.ox + dx, y: draggingRef.current.oy + dy })
    }
    const handleUp = () => { draggingRef.current = null }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [])

  const handleFit = useCallback(() => {
    setFit(true)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }, [])

  const handleImgLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    setImgSize({ w: img.naturalWidth, h: img.naturalHeight })
  }, [])

  if (error) {
    return <div className="flex h-full items-center justify-center text-xs text-danger">{error}</div>
  }

  if (!dataUrl) {
    return <div className="flex h-full items-center justify-center text-xs text-fg-muted">{t('preview.loadingImage')}</div>
  }

  const zoomPct = Math.round(zoom * 100)

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <span className="truncate text-[11px] text-fg-muted">{name}</span>
        {imgSize && (
          <span className="font-mono text-[10px] tabular-nums text-fg-subtle">{imgSize.w}×{imgSize.h}</span>
        )}
        <div className="flex-1" />
        <button type="button" onClick={() => { setFit(false); setZoom((z) => Math.max(0.1, z / 1.25)) }} className="btn h-6 min-w-6 px-1.5 text-[11px]" aria-label={t('preview.zoomOut')}>−</button>
        <button type="button" onClick={handleFit} className="btn h-6 px-2 text-[11px]" title={t('preview.fitWindow')}>
          {fit ? `${zoomPct}%` : t('preview.fit')}
        </button>
        <button type="button" onClick={() => { setFit(false); setZoom((z) => Math.min(20, z * 1.25)) }} className="btn h-6 min-w-6 px-1.5 text-[11px]" aria-label={t('preview.zoomIn')}>+</button>
        <button type="button" onClick={() => { setFit(false); setZoom(1); setOffset({ x: 0, y: 0 }) }} className="btn h-6 px-2 text-[11px]" title={t('preview.actualSize')}>1:1</button>
        <span className="w-10 text-right font-mono text-[10px] tabular-nums text-fg-subtle">{zoomPct}%</span>
      </div>
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        className="relative min-h-0 flex-1 overflow-hidden bg-bg-base"
        style={{ cursor: fit ? 'default' : draggingRef.current ? 'grabbing' : 'grab' }}
      >
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ transform: fit ? undefined : `translate(${offset.x}px, ${offset.y}px)` }}
        >
          <img
            src={dataUrl}
            alt={name}
            onLoad={handleImgLoad}
            draggable={false}
            style={
              fit
                ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }
                : { transform: `scale(${zoom})`, transformOrigin: 'center' }
            }
          />
        </div>
      </div>
    </div>
  )
}