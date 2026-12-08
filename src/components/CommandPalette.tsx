'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

export interface PaletteCommand {
  id: string
  label: string
  category?: string
  shortcut?: string
  run: () => void
}

interface CommandPaletteProps {
  open: boolean
  commands: PaletteCommand[]
  onClose: () => void
}

/** 轻量模糊匹配：子序列命中即可。 */
function fuzzyMatch(query: string, text: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  let qi = 0
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++
  }
  return qi === q.length
}

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
}

const MAC_KEYS: Record<string, string> = {
  Ctrl: '⌘', Cmd: '⌘', Meta: '⌘', Shift: '⇧', Alt: '⌥', Option: '⌥',
}

/** Ctrl+S → ⌘S（macOS），其余平台保持原样。 */
function formatShortcut(shortcut: string, mac: boolean): string {
  if (!mac) return shortcut
  return shortcut
    .split('+')
    .map((part) => MAC_KEYS[part] ?? (part.length === 1 ? part.toUpperCase() : part))
    .join('')
}

function ariaShortcut(shortcut: string): string {
  return shortcut
    .split('+')
    .map((part) => (part === 'Ctrl' ? 'Control' : part === 'Cmd' || part === 'Meta' ? 'Meta' : part))
    .join('+')
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(dialogRef, open)
  const { t } = useI18n()
  const mac = isMacPlatform()

  const filtered = useMemo(
    () =>
      commands.filter((c) =>
        fuzzyMatch(
          query,
          `${c.category ?? ''} ${c.label} ${c.shortcut ?? ''} ${
            c.shortcut && mac ? formatShortcut(c.shortcut, true) : ''
          }`,
        ),
      ),
    [commands, query, mac],
  )

  useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    setIndex(0)
  }, [query])

  useEffect(() => {
    if (!open || !listRef.current) return
    const el = listRef.current.children[index] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [index, open])

  const runAt = useCallback(
    (i: number) => {
      const cmd = filtered[i]
      if (!cmd) return
      onClose()
      cmd.run()
    },
    [filtered, onClose],
  )

  if (!open) return null

  return (
    <div
      className="absolute inset-0 z-50 flex items-start justify-center bg-overlay px-3 pt-[12vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.aria')}
        tabIndex={-1}
        className="animate-modal w-[600px] max-w-[92%] overflow-hidden rounded-xl border border-line bg-bg-panel shadow-float"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <div className="flex h-12 items-center gap-2.5 border-b border-line-subtle px-4">
          <Icon name="search" size={15} className="shrink-0 text-fg-subtle" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                runAt(index)
              }
            }}
            placeholder={t('palette.placeholder')}
            className="h-full flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-subtle"
          />
          <span className="kbd shrink-0">Esc</span>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-auto p-1.5">
          {filtered.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-fg-subtle">{t('palette.noResults')}</p>
          )}
          {filtered.map((cmd, i) => (
            <button
              key={cmd.id}
              type="button"
              aria-keyshortcuts={cmd.shortcut ? ariaShortcut(cmd.shortcut) : undefined}
              onMouseEnter={() => setIndex(i)}
              onClick={() => runAt(i)}
              className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors duration-100 ${
                i === index ? 'bg-accent-soft text-fg' : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
              }`}
            >
              <span
                className={`w-16 shrink-0 text-[10px] font-medium uppercase tracking-wide ${
                  i === index ? 'text-accent' : 'text-fg-subtle'
                }`}
              >
                {cmd.category ?? ''}
              </span>
              <span className="flex-1 truncate">{cmd.label}</span>
              {cmd.shortcut && (
                <span className="kbd shrink-0" title={cmd.shortcut}>
                  {formatShortcut(cmd.shortcut, mac)}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-line-subtle px-3.5 py-2 text-[10px] text-fg-subtle">
          <span className="flex items-center gap-1">
            <span className="kbd">↑</span>
            <span className="kbd">↓</span>
            {t('palette.select')}
          </span>
          <span className="flex items-center gap-1">
            <span className="kbd">↵</span>
            {t('palette.run')}
          </span>
          <span className="flex items-center gap-1">
            <span className="kbd">Esc</span>
            {t('palette.close')}
          </span>
          <span className="ml-auto text-fg-subtle">{t('palette.shortcutHint')}</span>
        </div>
      </div>
    </div>
  )
}