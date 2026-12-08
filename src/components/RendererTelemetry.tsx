'use client'

import { useEffect } from 'react'
import { getLeazy } from '@/lib/leazy'

/**
 * 渲染层诊断桥：把全局错误/未处理 rejection 汇总到主进程日志，
 * 并在首帧之后上报“可交互”时刻。只发送错误摘要，不发送文件内容。
 */
export function RendererTelemetry() {
  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return

    const seen = new Set<string>()
    const report = (level: 'error' | 'warn', message: string, extra: {
      stack?: string
      source?: string
      url?: string
    }): void => {
      const key = `${level}:${message}`.slice(0, 240)
      if (seen.has(key)) return
      if (seen.size >= 50) seen.clear()
      seen.add(key)
      leazy.logs.report({ level, message, ...extra })
    }

    const onError = (event: ErrorEvent): void => {
      report('error', event.message || 'unknown error', {
        stack: event.error instanceof Error ? event.error.stack : undefined,
        source: event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined,
        url: typeof window !== 'undefined' ? window.location.href : undefined,
      })
    }

    const onRejection = (event: PromiseRejectionEvent): void => {
      const reason = event.reason
      report('error', reason instanceof Error ? reason.message : String(reason), {
        stack: reason instanceof Error ? reason.stack : undefined,
        source: 'unhandledrejection',
        url: typeof window !== 'undefined' ? window.location.href : undefined,
      })
    }

    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)

    let first = 0
    let second = 0
    first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        leazy.app.rendererReady({ elapsedMs: performance.now() })
      })
    })

    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      window.cancelAnimationFrame(first)
      window.cancelAnimationFrame(second)
    }
  }, [])

  return null
}
