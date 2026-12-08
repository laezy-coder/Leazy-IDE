'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@/i18n'

const TOAST_MS = 8000
const STACK_LIMIT = 10

export interface UndoTask {
  message: string
  /** 返回 null 表示成功；返回字符串表示失败原因。 */
  run: () => Promise<string | null>
}

interface UndoEntry extends UndoTask {
  id: string
}

interface UndoContextValue {
  pushUndo: (task: UndoTask) => void
  undoLatest: () => Promise<void>
}

type Toast =
  | { kind: 'undo'; message: string; entryId: string }
  | { kind: 'info' | 'error'; message: string }

const UndoContext = createContext<UndoContextValue | null>(null)

/**
 * 应用级撤销栈 + 底部 toast。销毁类操作执行后把恢复逻辑压栈，
 * 8 秒内可撤销；栈上限与主进程回收站记录一致。
 */
export function UndoProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  const [toast, setToast] = useState<Toast | null>(null)
  const [toastNonce, setToastNonce] = useState(0)
  const stackRef = useRef<UndoEntry[]>([])
  const seqRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const deadlineRef = useRef(0)
  const remainingRef = useRef(TOAST_MS)
  const pausedRef = useRef(false)
  const busyRef = useRef(false)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const hideToast = useCallback(() => {
    clearTimer()
    pausedRef.current = false
    setToast(null)
  }, [clearTimer])

  const schedule = useCallback(
    (ms: number) => {
      clearTimer()
      deadlineRef.current = Date.now() + ms
      remainingRef.current = ms
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setToast(null)
      }, ms)
    },
    [clearTimer],
  )

  const show = useCallback(
    (next: Toast, ms: number) => {
      pausedRef.current = false
      setToast(next)
      setToastNonce((n) => n + 1)
      schedule(ms)
    },
    [schedule],
  )

  const pushUndo = useCallback(
    (task: UndoTask) => {
      const entry: UndoEntry = { id: `undo-${++seqRef.current}`, ...task }
      stackRef.current.push(entry)
      if (stackRef.current.length > STACK_LIMIT) stackRef.current.shift()
      show({ kind: 'undo', message: entry.message, entryId: entry.id }, TOAST_MS)
    },
    [show],
  )

  const execute = useCallback(
    async (entry: UndoEntry) => {
      if (busyRef.current) {
        stackRef.current.push(entry)
        return
      }
      busyRef.current = true
      clearTimer()
      setToast(null)
      let error: string | null = null
      try {
        error = await entry.run()
      } catch (err) {
        error = err instanceof Error ? err.message : t('undo.failed')
      } finally {
        busyRef.current = false
      }
      if (error) {
        stackRef.current.push(entry)
        if (stackRef.current.length > STACK_LIMIT) stackRef.current.shift()
        show({ kind: 'error', message: error }, 5000)
      } else {
        show({ kind: 'info', message: t('undo.done') }, 1800)
      }
    },
    [clearTimer, show, t],
  )

  const undoLatest = useCallback(async () => {
    if (busyRef.current) return
    const entry = stackRef.current.pop()
    if (!entry) return
    await execute(entry)
  }, [execute])

  const undoFromToast = useCallback(() => {
    if (!toast || toast.kind !== 'undo') return
    const index = stackRef.current.findIndex((e) => e.id === toast.entryId)
    if (index < 0) {
      hideToast()
      return
    }
    const [entry] = stackRef.current.splice(index, 1)
    void execute(entry)
  }, [toast, execute, hideToast])

  const pauseToast = useCallback(() => {
    if (timerRef.current === null) return
    pausedRef.current = true
    remainingRef.current = Math.max(0, deadlineRef.current - Date.now())
    clearTimer()
  }, [clearTimer])

  const resumeToast = useCallback(() => {
    if (!pausedRef.current) return
    pausedRef.current = false
    schedule(remainingRef.current)
  }, [schedule])

  useEffect(() => () => clearTimer(), [clearTimer])

  const value = useMemo<UndoContextValue>(
    () => ({ pushUndo, undoLatest }),
    [pushUndo, undoLatest],
  )

  return (
    <UndoContext.Provider value={value}>
      {children}
      {toast && (
        <div
          className="pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-4"
          style={{ bottom: 52 }}
        >
          <div
            key={toastNonce}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
            onMouseEnter={pauseToast}
            onMouseLeave={resumeToast}
            className={`animate-toast pointer-events-auto flex min-h-9 w-fit max-w-[440px] items-center gap-3 rounded-lg border px-3.5 py-1.5 text-xs shadow-float ${
              toast.kind === 'error'
                ? 'border-danger/40 bg-bg-elevated text-danger'
                : 'border-line bg-bg-elevated text-fg'
            }`}
          >
            <span className="min-w-0 flex-1 break-words leading-snug">{toast.message}</span>
            {toast.kind === 'undo' && (
              <button
                type="button"
                onClick={undoFromToast}
                className="btn btn-ghost h-6 shrink-0 px-2 text-[12px] font-semibold text-accent hover:text-accent"
              >
                {t('common.undo')}
              </button>
            )}
          </div>
        </div>
      )}
    </UndoContext.Provider>
  )
}

export function useUndo(): UndoContextValue {
  const ctx = useContext(UndoContext)
  const { t } = useI18n()
  if (!ctx) throw new Error(t('undo.hookError'))
  return ctx
}
