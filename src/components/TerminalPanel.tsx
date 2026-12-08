'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { getLeazy } from '@/lib/leazy'
import { getThemePreset, type ThemePresetId } from '@/lib/theme-presets'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

interface TerminalPanelProps {
  workspacePath: string | null
  themePreset?: ThemePresetId
  active?: boolean
  focusRequest?: number
}

const IS_WINDOWS =
  typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)

function charWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0
  const wide =
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff)
  return wide ? 2 : 1
}

export function TerminalPanel({
  workspacePath,
  themePreset = 'warm-dark',
  active = true,
  focusRequest = 0,
}: TerminalPanelProps) {
  const { t } = useI18n()
  const tRef = useRef(t)
  tRef.current = t
  const terminalTheme = getThemePreset(themePreset).terminal
  const terminalThemeRef = useRef(terminalTheme)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const sessionRef = useRef<string | null>(null)
  const lineRef = useRef('')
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
    lineRef.current = ''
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
      const send = (chunk: string) => {
        if (leazy) void leazy.terminal.write({ sessionId: id, data: chunk })
      }

      if (!IS_WINDOWS) {
        send(data)
        return
      }

      // cmd 由管道启动时不会回显按键，这里做本地行编辑，回车才整行下发。
      let line = lineRef.current
      for (let i = 0; i < data.length; i++) {
        const ch = data[i]

        if (ch === '\x1b') {
          const seq = /^\x1b(?:\[[0-9;?]*[A-Za-z~]|O[A-Za-z])/.exec(data.slice(i))
          if (seq) i += seq[0].length - 1
          continue
        }

        if (ch === '\r' || ch === '\n') {
          if (ch === '\n' && data[i - 1] === '\r') continue
          term.write('\r\n')
          send(`${line}\r`)
          line = ''
          continue
        }

        if (ch === '\x7f' || ch === '\b') {
          if (!line) continue
          const chars = Array.from(line)
          const removed = chars.pop() ?? ''
          line = chars.join('')
          for (let w = 0; w < charWidth(removed); w++) term.write('\b \b')
          continue
        }

        if (ch === '\x03') {
          term.write('^C\r\n')
          line = ''
          continue
        }

        if (ch >= ' ') {
          line += ch
          term.write(ch)
        }
      }
      lineRef.current = line
    })

    const leazy = getLeazy()
    const unsubData = leazy?.events.onTerminalData((payload) => {
      if (payload.sessionId === sessionRef.current) term.write(payload.data)
    })
    const unsubExit = leazy?.events.onTerminalExit((payload) => {
      if (payload.sessionId === sessionRef.current) {
        sessionRef.current = null
        lineRef.current = ''
        term.writeln('')
        term.writeln(`[${tRef.current('panels.terminalExited', { code: payload.code ?? 0 })}]`)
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
      lineRef.current = ''
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [workspacePath])

  useEffect(() => {
    if (!active) return
    const frame = window.requestAnimationFrame(() => termRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [active, focusRequest, workspacePath])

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
    lineRef.current = ''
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
    <div
      className="flex h-full min-h-0 flex-col"
      onMouseDown={() => termRef.current?.focus()}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-2.5">
        <Icon name="terminal" size={14} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1 truncate text-[11px] text-fg-muted">
          {t('panels.terminal')}{workspacePath ? ` · ${workspacePath}` : ''}
        </span>
        <button
          type="button"
          onClick={() => termRef.current?.clear()}
          className="btn btn-ghost h-6 text-[11px]"
        >
          {t('panels.clear')}
        </button>
        <button
          type="button"
          onClick={() => void start()}
          disabled={!workspacePath}
          className="btn btn-ghost h-6 text-[11px]"
        >
          {t('panels.restart')}
        </button>
      </div>
      {error && (
        <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[11px] text-danger">{error}</div>
      )}
      {!workspacePath ? (
        <p className="px-3 py-3 text-[11px] text-fg-muted">{t('panels.terminalNoWorkspace')}</p>
      ) : (
        <div
          ref={containerRef}
          className="min-h-0 flex-1 overflow-hidden p-1"
        />
      )}
    </div>
  )
}