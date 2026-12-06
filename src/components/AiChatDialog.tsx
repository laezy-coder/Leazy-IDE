'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { ApiKeyStatus, ApiProvider } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { Icon } from './Icon'

interface AiChatDialogProps {
  open: boolean
  onClose: () => void
  onConfigure: () => void
}

interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const PROVIDER_LABEL: Record<ApiProvider, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  custom: '自定义',
}

const DEFAULT_MODEL: Record<ApiProvider, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-4o-mini',
  custom: 'gpt-4o-mini',
}

const SUGGESTIONS = [
  '帮我写一个 TypeScript 工具函数',
  '解释一下闭包是什么',
  '如何排查内存泄漏？',
]

const AI_DRAWER_MIN_WIDTH = 320
const AI_DRAWER_MAX_WIDTH = 720
const AI_DRAWER_DEFAULT_WIDTH = 440

function clampDrawerWidth(width: number): number {
  if (!Number.isFinite(width)) return AI_DRAWER_DEFAULT_WIDTH
  return Math.min(Math.max(Math.round(width), AI_DRAWER_MIN_WIDTH), AI_DRAWER_MAX_WIDTH)
}

function makeId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function AiChatDialog({ open, onClose, onConfigure }: AiChatDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const activeRequestRef = useRef<string | null>(null)
  const activeAssistantRef = useRef<string | null>(null)

  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<ApiKeyStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [width, setWidth] = useState(AI_DRAWER_DEFAULT_WIDTH)
  const [resizing, setResizing] = useState(false)

  const refreshStatus = useCallback(() => {
    const leazy = getLeazy()
    if (!leazy) {
      setStatus(null)
      return
    }
    setStatusLoading(true)
    void leazy.secrets
      .status()
      .then((res) => {
        if (res.ok) setStatus(res.data)
        else setError(res.error.message)
      })
      .finally(() => setStatusLoading(false))
  }, [])

  useEffect(() => {
    if (open) refreshStatus()
  }, [open, refreshStatus])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.settings.all().then((res) => {
      if (!res.ok) return
      const saved = Number(res.data['ui.aiDrawerWidth'])
      if (Number.isFinite(saved) && saved > 0) setWidth(clampDrawerWidth(saved))
    })
  }, [])

  const persistWidth = useCallback((value: number) => {
    const leazy = getLeazy()
    if (leazy) void leazy.settings.set({ key: 'ui.aiDrawerWidth', value: String(value) })
  }, [])

  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      const startX = event.clientX
      const startWidth = width
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // 指针捕获不可用时仍由窗口监听完成拖拽
      }
      setResizing(true)
      document.body.classList.add('resizing-x')
      const move = (ev: PointerEvent) => {
        setWidth(clampDrawerWidth(startWidth + startX - ev.clientX))
      }
      const end = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
        document.body.classList.remove('resizing-x')
        setResizing(false)
        const final = clampDrawerWidth(startWidth + startX - ev.clientX)
        setWidth(final)
        persistWidth(final)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
    },
    [persistWidth, width],
  )

  const handleResizeKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    // 抽屉贴右侧：向左拖/按左键是变宽
    const step = (event.key === 'ArrowLeft' ? 16 : -16) * (event.shiftKey ? 4 : 1)
    const next = clampDrawerWidth(width + step)
    setWidth(next)
    persistWidth(next)
  }

  const resetWidth = useCallback(() => {
    setWidth(AI_DRAWER_DEFAULT_WIDTH)
    persistWidth(AI_DRAWER_DEFAULT_WIDTH)
  }, [persistWidth])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return

    const offDelta = leazy.events.onAiDelta((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      const assistantId = activeAssistantRef.current
      if (!assistantId) return
      setTurns((prev) =>
        prev.map((turn) =>
          turn.id === assistantId ? { ...turn, content: turn.content + payload.text } : turn,
        ),
      )
    })

    const offDone = leazy.events.onAiDone((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      const assistantId = activeAssistantRef.current
      if (assistantId) {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === assistantId
              ? { ...turn, content: payload.text || turn.content }
              : turn,
          ),
        )
      }
      activeRequestRef.current = null
      activeAssistantRef.current = null
      setStreaming(false)
    })

    const offError = leazy.events.onAiError((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      if (!payload.cancelled) setError(payload.message)
      const assistantId = activeAssistantRef.current
      if (assistantId) {
        setTurns((prev) =>
          prev.map((turn) => {
            if (turn.id !== assistantId || turn.content.trim()) return turn
            return {
              ...turn,
              content: payload.cancelled ? '已停止生成。' : `请求失败：${payload.message}`,
            }
          }),
        )
      }
      activeRequestRef.current = null
      activeAssistantRef.current = null
      setStreaming(false)
    })

    return () => {
      offDelta()
      offDone()
      offError()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open, statusLoading])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [turns, streaming, error, open])

  const stop = useCallback(() => {
    const requestId = activeRequestRef.current
    if (!requestId) return
    const leazy = getLeazy()
    void leazy?.ai?.cancel(requestId)
  }, [])

  const handleClose = useCallback(() => {
    const requestId = activeRequestRef.current
    const leazy = getLeazy()
    if (requestId && leazy) void leazy.ai?.cancel(requestId)
    activeRequestRef.current = null
    activeAssistantRef.current = null
    setStreaming(false)
    onClose()
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!dialogRef.current?.contains(event.target as Node)) return
      event.preventDefault()
      handleClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleClose, open])

  const send = useCallback(() => {
    const text = input.trim()
    if (!text || streaming) return
    const leazy = getLeazy()
    if (!leazy) {
      setError('桌面桥接不可用')
      return
    }
    if (!status?.configured) {
      setError('请先配置模型 API Key')
      return
    }
    if (!leazy.ai) {
      setError('AI 桥接尚未加载，请重启应用')
      return
    }

    const userTurn: ChatTurn = { id: makeId(), role: 'user', content: text }
    const assistantTurn: ChatTurn = { id: makeId(), role: 'assistant', content: '' }
    const history = [...turns, userTurn]
    const requestId = makeId()

    activeRequestRef.current = requestId
    activeAssistantRef.current = assistantTurn.id
    setTurns([...history, assistantTurn])
    setInput('')
    setError(null)
    setStreaming(true)

    void leazy.ai
      .chat({
        requestId,
        messages: history.map((turn) => ({ role: turn.role, content: turn.content })),
      })
      .then((res) => {
        if (res.ok) return
        activeRequestRef.current = null
        activeAssistantRef.current = null
        setStreaming(false)
        setError(res.error.message)
        setTurns((prev) => prev.filter((turn) => turn.id !== assistantTurn.id))
      })
      .catch((err: unknown) => {
        activeRequestRef.current = null
        activeAssistantRef.current = null
        setStreaming(false)
        setError(err instanceof Error ? err.message : String(err))
        setTurns((prev) => prev.filter((turn) => turn.id !== assistantTurn.id))
      })
  }, [input, status?.configured, streaming, turns])

  const clearChat = useCallback(() => {
    stop()
    activeRequestRef.current = null
    activeAssistantRef.current = null
    setTurns([])
    setError(null)
    setStreaming(false)
    inputRef.current?.focus()
  }, [stop])

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send()
    }
  }

  if (!open) return null

  const configured = Boolean(status?.configured)
  const providerLabel = status?.provider ? PROVIDER_LABEL[status.provider] : null
  const modelLabel = status?.model || (status?.provider ? DEFAULT_MODEL[status.provider] : null)

  return (
    <aside
      ref={dialogRef}
      role="dialog"
      aria-label="Laezy AI 助手"
      style={{ width }}
      className="animate-drawer fixed bottom-7 right-0 top-11 z-40 flex max-w-[92vw] flex-col overflow-hidden border-l border-line bg-bg-panel shadow-2xl"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="调整 AI 抽屉宽度"
        aria-valuenow={width}
        aria-valuemin={AI_DRAWER_MIN_WIDTH}
        aria-valuemax={AI_DRAWER_MAX_WIDTH}
        tabIndex={0}
        title="拖拽调整宽度，双击重置"
        onPointerDown={startResize}
        onKeyDown={handleResizeKey}
        onDoubleClick={resetWidth}
        className="group absolute inset-y-0 left-0 z-10 w-[6px] cursor-col-resize touch-none select-none"
      >
        <span
          className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors duration-100 ${
            resizing ? 'bg-accent' : 'bg-transparent group-hover:bg-accent'
          }`}
        />
      </div>
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line-subtle px-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Icon name="sparkles" size={15} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-fg">Laezy</span>
              <span className="rounded border border-line px-1 py-px text-[9px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
                AI
              </span>
            </div>
            <div className="truncate text-[10.5px] text-fg-subtle">
              {statusLoading
                ? '正在读取模型配置…'
                : configured && providerLabel
                  ? `${providerLabel}${modelLabel ? ` · ${modelLabel}` : ''}`
                  : '未配置模型'}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              onClick={clearChat}
              disabled={turns.length === 0}
              className="icon-btn"
              title="清空对话"
            >
              <Icon name="trash" size={14} />
            </button>
            <button type="button" onClick={onConfigure} className="icon-btn" title="模型 API Key">
              <Icon name="key" size={14} />
            </button>
            <button type="button" onClick={handleClose} className="icon-btn" title="关闭 (Esc)">
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {turns.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon name="sparkles" size={22} />
              </span>
              <p className="mt-3 text-sm font-medium text-fg">我是 Laezy</p>
              <p className="mt-1 max-w-[360px] text-[12px] leading-relaxed text-fg-muted">
                Leazy IDE 内置的 AI 助手。配置模型后，可以在这里问代码、查报错、写实现。
              </p>
              {!statusLoading && !configured ? (
                <button type="button" onClick={onConfigure} className="btn btn-primary mt-4">
                  <Icon name="key" size={13} />
                  配置 API Key
                </button>
              ) : (
                <div className="mt-4 flex w-full max-w-[360px] flex-col gap-1.5">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        setInput(suggestion)
                        inputRef.current?.focus()
                      }}
                      className="rounded-md border border-line-subtle bg-bg-elevated px-3 py-1.5 text-left text-[11.5px] text-fg-muted transition-colors hover:border-accent hover:text-fg"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {turns.map((turn) =>
            turn.role === 'user' ? (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-accent-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-fg">
                  {turn.content}
                </div>
              </div>
            ) : (
              <div key={turn.id} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
                  <Icon name="sparkles" size={13} />
                </span>
                <div className="min-w-0 max-w-[85%] whitespace-pre-wrap break-words rounded-xl rounded-tl-sm border border-line-subtle bg-bg-elevated px-3.5 py-2.5 text-[13px] leading-relaxed text-fg">
                  {turn.content ||
                    (streaming && activeAssistantRef.current === turn.id ? (
                      <span className="inline-flex items-center gap-1.5 text-fg-subtle">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                        正在思考…
                      </span>
                    ) : (
                      ''
                    ))}
                </div>
              </div>
            ),
          )}
        </div>

        {error && (
          <div className="mx-4 mb-2 shrink-0 rounded-md border border-line px-3 py-2 text-[11px] text-danger">
            {error}
          </div>
        )}

        <div className="shrink-0 border-t border-line-subtle px-4 py-3">
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onInputKeyDown}
              rows={2}
              disabled={!configured || statusLoading}
              placeholder={configured ? '问 Laezy 任何问题…' : '请先配置模型 API Key'}
              className="max-h-40 min-h-[64px] w-full flex-1 resize-none rounded-md border border-line bg-bg-base px-2.5 py-2 text-[13px] text-fg outline-none transition placeholder:text-fg-subtle focus:border-accent disabled:opacity-60"
            />
            {streaming ? (
              <button type="button" onClick={stop} className="btn gap-1.5">
                <Icon name="x" size={13} />
                停止
              </button>
            ) : (
              <button
                type="button"
                onClick={send}
                disabled={!configured || !input.trim()}
                className="btn btn-primary gap-1.5 disabled:opacity-50"
              >
                <Icon name="send" size={13} />
                发送
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[10.5px] text-fg-subtle">
            Enter 发送 · Shift+Enter 换行 · 对话内容只发送到你配置的模型服务
          </p>
        </div>
    </aside>
  )
}
