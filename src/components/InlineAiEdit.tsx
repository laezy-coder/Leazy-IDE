'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { getLeazy } from '@/lib/leazy'
import type { ThemePresetId } from '@/lib/theme-presets'
import { useI18n } from '@/i18n'
import { AiApplyDialog } from './AiApplyDialog'
import { Icon } from './Icon'

export interface InlineAiSelection {
  startLine: number
  endLine: number
  text: string
}

interface InlineAiEditProps {
  open: boolean
  fileName: string
  language: string
  selection: InlineAiSelection
  themePreset?: ThemePresetId
  onApply: (text: string) => void
  onClose: () => void
  onConfigure: () => void
}

type Phase = 'idle' | 'checking' | 'streaming' | 'preview'

function stripFences(text: string): string {
  const fenced = /^\s*```[^\n]*\n([\s\S]*?)\n```\s*$/.exec(text)
  return fenced ? fenced[1] : text
}

export function InlineAiEdit({
  open,
  fileName,
  language,
  selection,
  themePreset = 'warm-dark',
  onApply,
  onClose,
  onConfigure,
}: InlineAiEditProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const requestIdRef = useRef<string | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const outputRef = useRef('')

  const [instruction, setInstruction] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)

  const releaseListeners = useCallback(() => {
    cleanupRef.current?.()
    cleanupRef.current = null
  }, [])

  const stop = useCallback(() => {
    const requestId = requestIdRef.current
    requestIdRef.current = null
    if (requestId) void getLeazy()?.ai?.cancel(requestId)
    releaseListeners()
  }, [releaseListeners])

  useEffect(() => {
    if (!open) {
      stop()
      return
    }
    setInstruction('')
    setPhase('idle')
    setError(null)
    setOutput('')
    outputRef.current = ''
    setPreviewOpen(false)
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open, selection.startLine, selection.endLine, stop])

  useEffect(() => () => stop(), [stop])

  const submit = useCallback(async () => {
    const text = instruction.trim()
    if (!text || phase === 'streaming' || phase === 'checking') return
    const leazy = getLeazy()
    if (!leazy) {
      setError(t('inlineAi.bridgeUnavailable'))
      return
    }
    setPhase('checking')
    setError(null)
    setOutput('')
    outputRef.current = ''

    const status = await leazy.secrets.status().catch(() => null)
    if (!status || !status.ok) {
      setPhase('idle')
      setError(status && !status.ok ? status.error.message : t('inlineAi.configUnreadable'))
      return
    }
    if (!status.data.configured) {
      setPhase('idle')
      setError(t('inlineAi.needKey'))
      return
    }

    const requestId = `inline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    requestIdRef.current = requestId

    const offDelta = leazy.events.onAiDelta((payload) => {
      if (payload.requestId !== requestIdRef.current) return
      outputRef.current += payload.text
      setOutput(outputRef.current)
    })
    const offDone = leazy.events.onAiDone((payload) => {
      if (payload.requestId !== requestIdRef.current) return
      const final = stripFences(payload.text || outputRef.current).trim()
      requestIdRef.current = null
      releaseListeners()
      if (!final) {
        setPhase('idle')
        setError(t('inlineAi.noCode'))
        return
      }
      outputRef.current = final
      setOutput(final)
      setPhase('preview')
      setPreviewOpen(true)
    })
    const offError = leazy.events.onAiError((payload) => {
      if (payload.requestId !== requestIdRef.current) return
      requestIdRef.current = null
      releaseListeners()
      if (payload.cancelled) {
        setPhase('idle')
        return
      }
      setPhase('idle')
      setError(payload.message)
    })
    cleanupRef.current = () => {
      offDelta()
      offDone()
      offError()
    }

    setPhase('streaming')
    const prompt = [
      t('inlineAi.promptFile', { file: fileName }),
      t('inlineAi.promptLanguage', { language }),
      t('inlineAi.promptSelection', { start: selection.startLine, end: selection.endLine }),
      '',
      t('inlineAi.promptInstruction'),
      text,
      '',
      t('inlineAi.promptCode'),
      selection.text,
    ].join('\n')

    const res = await leazy.ai.chat({
      requestId,
      purpose: 'inline-edit',
      messages: [{ role: 'user', content: prompt }],
    })
    if (!res.ok) {
      requestIdRef.current = null
      releaseListeners()
      setPhase('idle')
      setError(res.error.message)
    }
  }, [instruction, phase, releaseListeners, fileName, language, selection, t])

  const handleClose = useCallback(() => {
    stop()
    onClose()
  }, [onClose, stop])

  const handleStop = useCallback(() => {
    stop()
    setPhase('idle')
  }, [stop])

  const accept = useCallback(() => {
    const text = outputRef.current
    if (!text) return
    setPreviewOpen(false)
    onApply(text)
  }, [onApply])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      handleClose()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }

  if (!open) return null

  const selectedLines = selection.endLine - selection.startLine + 1
  const preview = selection.text.length > 900 ? `${selection.text.slice(0, 900)}\n…` : selection.text

  return (
    <>
      <div className="animate-pop absolute right-4 top-4 z-30 w-[min(440px,calc(100%-32px))] rounded-xl border border-line bg-bg-panel p-3 shadow-2xl">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
            <Icon name="sparkles" size={13} />
          </span>
          <span className="text-[12.5px] font-medium text-fg">{t('inlineAi.title')}</span>
          <span className="min-w-0 truncate text-[10.5px] text-fg-subtle">
            {t('inlineAi.meta', {
              file: fileName,
              start: selection.startLine,
              end: selection.endLine,
              count: selectedLines,
            })}
          </span>
          <button
            type="button"
            onClick={handleClose}
            className="ml-auto icon-btn"
            title={t('inlineAi.close')}
          >
            <Icon name="x" size={12} />
          </button>
        </div>

        <pre className="mt-2 max-h-20 overflow-auto rounded-md border border-line-subtle bg-bg-base p-2 text-[10.5px] leading-relaxed text-fg-muted">
          {preview}
        </pre>

        <textarea
          ref={inputRef}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          disabled={phase === 'checking' || phase === 'streaming'}
          placeholder={t('inlineAi.placeholder')}
          className="mt-2 min-h-[56px] w-full resize-none rounded-md border border-line bg-bg-base px-2.5 py-2 text-[12.5px] text-fg outline-none transition placeholder:text-fg-subtle focus:border-accent disabled:opacity-60"
        />

        {phase === 'streaming' && (
          <pre className="mt-2 max-h-40 overflow-auto rounded-md border border-line-subtle bg-bg-base p-2 font-mono text-[11px] leading-relaxed text-fg">
            {output || t('inlineAi.generating')}
          </pre>
        )}

        {error && (
          <div className="mt-2 flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-[10.5px] text-danger">
            <span className="min-w-0 flex-1">{error}</span>
            {error.includes('API Key') && (
              <button type="button" onClick={onConfigure} className="btn btn-ghost h-6 px-1.5 text-[10.5px]">
                {t('inlineAi.configure')}
              </button>
            )}
          </div>
        )}

        <div className="mt-2 flex items-center gap-2">
          <span className="text-[10px] text-fg-subtle">{t('inlineAi.shortcut')}</span>
          <span className="flex-1" />
          {phase === 'streaming' ? (
            <button type="button" onClick={handleStop} className="btn gap-1.5">
              <Icon name="x" size={12} />
              {t('inlineAi.stop')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!instruction.trim() || phase === 'checking'}
              className="btn btn-primary gap-1.5 disabled:opacity-50"
            >
              <Icon name="sparkles" size={12} />
              {phase === 'checking' ? t('inlineAi.checking') : t('inlineAi.generate')}
            </button>
          )}
        </div>
      </div>

      <AiApplyDialog
        open={previewOpen}
        fileName={fileName}
        language={language}
        original={selection.text}
        proposed={output}
        description={t('aiApply.replaceSelection', { count: selectedLines })}
        themePreset={themePreset}
        onAccept={accept}
        onClose={() => {
          setPreviewOpen(false)
          setPhase('idle')
        }}
      />
    </>
  )
}
