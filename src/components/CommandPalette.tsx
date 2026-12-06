'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const filtered = useMemo(
    () => commands.filter((c) => fuzzyMatch(query, `${c.category ?? ''} ${c.label}`)),
    [commands, query],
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
        className="animate-pop w-[600px] max-w-[92%] overflow-hidden rounded-xl border border-line bg-bg-panel shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-12 items-center gap-2.5 border-b border-line-subtle px-4">
          <Icon name="search" size={15} className="shrink-0 text-fg-subtle" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              } else if (e.key === 'ArrowDown') {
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
            placeholder="输入命令名称…"
            className="h-full flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-subtle"
          />
          <span className="kbd shrink-0">Esc</span>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-auto p-1.5">
          {filtered.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-fg-subtle">没有匹配的命令</p>
          )}
          {filtered.map((cmd, i) => (
            <button
              key={cmd.id}
              type="button"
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
                <span className="kbd shrink-0">{cmd.shortcut}</span>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-line-subtle px-3.5 py-2 text-[10px] text-fg-subtle">
          <span className="flex items-center gap-1">
            <span className="kbd">↑</span>
            <span className="kbd">↓</span>
            选择
          </span>
          <span className="flex items-center gap-1">
            <span className="kbd">↵</span>
            执行
          </span>
          <span className="flex items-center gap-1">
            <span className="kbd">Esc</span>
            关闭
          </span>
        </div>
      </div>
    </div>
  )
}