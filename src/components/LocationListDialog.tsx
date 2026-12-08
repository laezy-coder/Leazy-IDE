'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SymbolLocation, SymbolLocationKind, SymbolSearchResult } from '@shared/ipc.types'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

interface LocationListDialogProps {
  result: SymbolSearchResult | null
  kind: SymbolLocationKind
  workspacePath: string | null
  onClose: () => void
  onSelect: (location: SymbolLocation) => void
}

function relativePath(path: string, root: string | null): string {
  const normalized = path.replace(/\\/g, '/')
  if (!root) return normalized
  const base = root.replace(/\\/g, '/').replace(/\/+$/, '')
  if (normalized.toLowerCase().startsWith(`${base.toLowerCase()}/`)) {
    return normalized.slice(base.length + 1)
  }
  return normalized
}

export function LocationListDialog({ result, kind, workspacePath, onClose, onSelect }: LocationListDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [active, setActive] = useState(0)
  const { t } = useI18n()

  const groups = useMemo(() => {
    const map = new Map<string, SymbolLocation[]>()
    for (const location of result?.locations ?? []) {
      const list = map.get(location.path)
      if (list) list.push(location)
      else map.set(location.path, [location])
    }
    return Array.from(map.entries())
  }, [result])

  const visible = useMemo(
    () => groups.flatMap(([path, locations]) => (collapsed.has(path) ? [] : locations)),
    [groups, collapsed],
  )

  useEffect(() => {
    if (!result) return
    setCollapsed(new Set())
    setActive(0)
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [result])

  useEffect(() => {
    if (active >= visible.length) setActive(Math.max(0, visible.length - 1))
  }, [active, visible.length])

  const toggleGroup = useCallback((path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }, [])

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        if (visible.length === 0) return
        setActive(event.key === 'Home' ? 0 : visible.length - 1)
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (visible.length === 0) return
        setActive((prev) => {
          const next = event.key === 'ArrowDown' ? prev + 1 : prev - 1
          return Math.min(Math.max(next, 0), visible.length - 1)
        })
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        const location = visible[active]
        if (location) onSelect(location)
      }
    },
    [active, onClose, onSelect, visible],
  )

  useEffect(() => {
    if (!result) return
    document.getElementById(`symbol-loc-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, result])

  if (!result) return null

  const title = t(kind === 'definition' ? 'dialogs.locationDefinition' : 'dialogs.locationReference')
  let rowIndex = 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-[10vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${title}: ${result.name}`}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="animate-pop flex max-h-[72vh] w-[min(680px,92vw)] flex-col overflow-hidden rounded-xl border border-line bg-bg-panel shadow-2xl outline-none"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle px-4">
          <Icon name="file-code" size={15} className="text-accent" />
          <span className="text-sm font-medium text-fg">{title}</span>
          <code className="rounded bg-bg-base px-1.5 py-0.5 font-mono text-xs text-fg-muted">{result.name}</code>
          <span className="text-[11px] text-fg-subtle">
            {t('dialogs.locationSummary', {
              count: result.locations.length,
              files: result.scannedFiles,
            })}
          </span>
          <button type="button" onClick={onClose} className="icon-btn ml-auto" title={t('common.close')}>
            <Icon name="x" size={14} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto py-1">
          {result.locations.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-fg-muted">
              {t('dialogs.locationNotFound', {
                name: result.name,
                kind: t(
                  kind === 'definition'
                    ? 'dialogs.locationDefinitionWord'
                    : 'dialogs.locationReferenceWord',
                ),
              })}
            </p>
          ) : (
            groups.map(([path, locations]) => {
              const collapsedGroup = collapsed.has(path)
              const full = relativePath(path, workspacePath)
              const slash = full.lastIndexOf('/')
              const fileName = slash >= 0 ? full.slice(slash + 1) : full
              const dir = slash >= 0 ? full.slice(0, slash) : ''
              return (
                <section key={path}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(path)}
                    className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left hover:bg-bg-hover"
                    title={path}
                  >
                    <Icon name={collapsedGroup ? 'chevron-right' : 'chevron-down'} size={12} className="text-fg-subtle" />
                    <span className="text-xs font-medium text-fg">{fileName}</span>
                    {dir && <span className="truncate text-[11px] text-fg-subtle">{dir}</span>}
                    <span className="ml-auto rounded-full bg-bg-base px-1.5 text-[10px] text-fg-muted">{locations.length}</span>
                  </button>
                  {!collapsedGroup &&
                    locations.map((location) => {
                      const index = rowIndex++
                      return (
                        <button
                          key={`${location.path}:${location.line}:${location.column}`}
                          id={`symbol-loc-${index}`}
                          type="button"
                          onClick={() => onSelect(location)}
                          aria-current={index === active ? 'true' : undefined}
                          className={`flex w-full items-center gap-3 py-1 pl-8 pr-3 text-left font-mono text-xs ${
                            index === active ? 'bg-accent-soft text-fg' : 'text-fg-muted hover:bg-bg-hover'
                          }`}
                        >
                          <span className="w-14 shrink-0 text-right text-[11px] text-fg-subtle">
                            {location.line}:{location.column}
                          </span>
                          <span className="truncate">{location.preview || ' '}</span>
                        </button>
                      )
                    })}
                </section>
              )
            })
          )}
        </div>

        <div className="flex h-8 shrink-0 items-center gap-3 border-t border-line-subtle px-4 text-[11px] text-fg-subtle">
          <span>{t('dialogs.selectHint')}</span>
          <span>{t('dialogs.openHint')}</span>
          <span>{t('dialogs.closeHint')}</span>
          {result.truncated && (
            <span className="ml-auto text-danger">{t('dialogs.truncated')}</span>
          )}
        </div>
      </div>
    </div>
  )
}
