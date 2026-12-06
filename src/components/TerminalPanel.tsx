'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { getLeazy } from '@/lib/leazy'
import { getThemePreset, type ThemePresetId } from '@/lib/theme-presets'
import { Icon } from './Icon'

interface TerminalPanelProps {
  workspacePath: string | null
  themePreset?: ThemePresetId
  active?: boolean
}

export function TerminalPanel({
  workspacePath,
  themePreset = 'warm-dark',
  active = true,
}: TerminalPanelProps) {
  const terminalTheme = getThemePreset(themePreset).terminal
  const terminalThemeRef = useRef(terminalTheme)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const sessionRef = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const term = new Terminal({
      fontSize: 12,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', monospace",
      lineHeight: 1.25,
      theme: terminalThemeRef.current,
      convertEol: true,
      scrollback: 3000,
      cursorBlink: true,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(container)
    termRef.current = term
    fitRef.current = fit

    const timer = window.setTimeout(() => {
      fit.fit()
      term.focus()
    }, 0)

    term.onData((data) => {
      const id = sessionRef.current
      if (!id) return
      const leazy = getLeazy()
      if (leazy) void leazy.terminal.write({ sessionId: id, data })
    })

    const leazy = getLeazy()
    const unsubData = leazy?.events.onTerminalData((payload) => {
      if (payload.sessionId === sessionRef.current) term.write(payload.data)
    })
    const unsubExit = leazy?.events.onTerminalExit((payload) => {
      if (payload.sessionId === sessionRef.current) {
        sessionRef.current = null
        term.writeln('')
        term.writeln(`[进程已退出，代码 ${payload.code ?? 0}]`)
      }
    })

    const observer = new ResizeObserver(() => {
      try {
        fit.fit()
      } catch {
        // 容器尚未完成布局时忽略
      }
    })
    observer.observe(container)

    setReady(true)

    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      unsubData?.()
      unsubExit?.()
      const id = sessionRef.current
      if (id) {
        const lz = getLeazy()
        if (lz) void lz.terminal.dispose({ sessionId: id })
        sessionRef.current = null
      }
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [workspacePath])

  useEffect(() => {
    if (!active) return
    const frame = window.requestAnimationFrame(() => termRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [active])

  useEffect(() => {
    terminalThemeRef.current = terminalTheme
    const term = termRef.current
    if (term) term.options.theme = terminalTheme
  }, [terminalTheme])

  const start = useCallback(async () => {
    const leazy = getLeazy()
    const term = termRef.current
    if (!leazy || !term || !workspacePath) return
    if (sessionRef.current) {
      await leazy.terminal.dispose({ sessionId: sessionRef.current })
      sessionRef.current = null
    }
    term.reset()
    setError(null)
    const res = await leazy.terminal.create({ cwd: workspacePath })
    if (!res.ok) {
      setError(res.error.message)
      return
    }
    sessionRef.current = res.data.sessionId
    term.focus()
  }, [workspacePath])

  useEffect(() => {
    if (!ready || !workspacePath) return
    void start()
  }, [ready, workspacePath, start])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-2.5">
        <Icon name="terminal" size={14} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1 truncate text-[11px] text-fg-muted">
          终端{workspacePath ? ` · ${workspacePath}` : ''}
        </span>
        <button
          type="button"
          onClick={() => termRef.current?.clear()}
          className="btn btn-ghost h-6 text-[11px]"
        >
          清屏
        </button>
        <button
          type="button"
          onClick={() => void start()}
          disabled={!workspacePath}
          className="btn btn-ghost h-6 text-[11px]"
        >
          重启
        </button>
      </div>
      {error && (
        <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[11px] text-danger">{error}</div>
      )}
      {!workspacePath ? (
        <p className="px-3 py-3 text-[11px] text-fg-muted">请先打开工作区</p>
      ) : (
        <div
          ref={containerRef}
          onMouseDown={() => termRef.current?.focus()}
          className="min-h-0 flex-1 overflow-hidden p-1"
        />
      )}
    </div>
  )
}