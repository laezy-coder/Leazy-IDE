'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { getLeazy } from '@/lib/leazy'
import { isValidFileName } from '@/lib/ai-file'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

interface AiCreateFileDialogProps {
  open: boolean
  workspacePath: string
  defaultName: string
  language: string | null
  content: string
  onCreated: (name: string, path: string) => void
  onClose: () => void
}

function joinPath(dir: string, name: string): string {
  const base = dir.replace(/[\\/]+$/, '')
  return `${base}${dir.includes('\\') ? '\\' : '/'}${name}`
}

export function AiCreateFileDialog({
  open,
  workspacePath,
  defaultName,
  language,
  content,
  onCreated,
  onClose,
}: AiCreateFileDialogProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [name, setName] = useState(defaultName)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(defaultName)
    setError(null)
    setBusy(false)
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open, defaultName])

  const submit = useCallback(async () => {
    if (busy) return
    const fileName = name.trim()
    if (!isValidFileName(fileName)) {
      setError(t('aiCreate.invalidName'))
      return
    }
    const leazy = getLeazy()
    if (!leazy) {
      setError(t('aiCreate.noFs'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const created = await leazy.fs.createFile({ dir: workspacePath, name: fileName })
      if (!created.ok) {
        setError(
          created.error.code === 'E_ALREADY_EXISTS'
            ? t('aiCreate.exists')
            : created.error.message || t('aiCreate.createFailed'),
        )
        return
      }
      const written = await leazy.fs.writeFile({ path: created.data.path, content })
      if (!written.ok) {
        // 写入失败时清掉刚创建的空文件，避免留下半成品。
        void leazy.fs.delete({ path: created.data.path })
        setError(written.error.message || t('aiCreate.writeFailed'))
        return
      }
      onCreated(created.data.name, created.data.path)
    } finally {
      setBusy(false)
    }
  }, [busy, content, name, onCreated, workspacePath, t])

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
        event.preventDefault()
        void submit()
      }
    },
    [onClose, submit],
  )

  if (!open) return null

  const lineCount = content ? content.split('\n').length : 0

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-6"
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('aiCreate.title')}
        className="animate-modal flex w-[min(480px,92vw)] flex-col overflow-hidden rounded-xl border border-line bg-bg-panel shadow-2xl"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle px-4">
          <Icon name="file-plus" size={14} className="text-accent" />
          <span className="text-sm font-medium text-fg">{t('aiCreate.title')}</span>
          <span className="min-w-0 truncate text-[11px] text-fg-muted">
            {t('aiCreate.meta', {
              language: language ?? t('aiCreate.plainText'),
              count: lineCount,
            })}
          </span>
          <button type="button" onClick={onClose} className="icon-btn ml-auto" title={t('common.close')}>
            <Icon name="x" size={14} />
          </button>
        </div>

        <div className="space-y-3 px-4 py-4">
          <label className="block">
            <span className="mb-1.5 block text-[11px] text-fg-muted">{t('aiCreate.fileName')}</span>
            <input
              ref={inputRef}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              aria-label={t('aiCreate.fileName')}
              spellCheck={false}
              className="w-full rounded-md border border-line bg-bg-base px-2.5 py-2 font-mono text-[13px] text-fg outline-none transition placeholder:text-fg-subtle focus:border-accent"
            />
          </label>
          <p className="truncate text-[10.5px] text-fg-subtle" title={joinPath(workspacePath, name.trim())}>
            {t('aiCreate.location', { path: joinPath(workspacePath, name.trim() || defaultName) })}
          </p>
          <p className="text-[10.5px] leading-relaxed text-fg-subtle">
            {t('aiCreate.hint')}
          </p>
          {error && (
            <p className="rounded-md border border-line px-2.5 py-1.5 text-[11px] text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex h-12 shrink-0 items-center gap-2 border-t border-line-subtle px-4">
          <span className="text-[10.5px] text-fg-subtle">{t('aiCreate.shortcut')}</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="btn btn-ghost">
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !name.trim()}
            className="btn btn-primary gap-1.5 disabled:opacity-50"
          >
            <Icon name="file-plus" size={13} />
            {busy ? t('aiCreate.creating') : t('aiCreate.create')}
          </button>
        </div>
      </div>
    </div>
  )
}
