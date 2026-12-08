'use client'

import { useCallback, useEffect, useRef } from 'react'
import { DiffEditor, type BeforeMount } from '@monaco-editor/react'
import { defineEditorThemes } from '@/lib/monaco-config'
import { getThemePreset, type ThemePresetId } from '@/lib/theme-presets'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'
import { EditorSkeleton } from './Skeleton'

interface AiApplyDialogProps {
  open: boolean
  fileName: string
  language: string
  original: string
  proposed: string
  /** 说明修改范围，例如「替换选中的 12 行」或「替换整个文件」。 */
  description: string
  themePreset?: ThemePresetId
  onAccept: () => void
  onClose: () => void
}

export function AiApplyDialog({
  open,
  fileName,
  language,
  original,
  proposed,
  description,
  themePreset = 'warm-dark',
  onAccept,
  onClose,
}: AiApplyDialogProps) {
  const { t } = useI18n()
  const acceptRef = useRef<HTMLButtonElement | null>(null)

  const handleBeforeMount: BeforeMount = useCallback((monaco) => {
    defineEditorThemes(monaco)
  }, [])

  useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => acceptRef.current?.focus())
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        onAccept()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onAccept, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('aiApply.title')}
        className="animate-modal flex h-[min(760px,86vh)] w-[min(1120px,94vw)] flex-col overflow-hidden rounded-xl border border-line bg-bg-panel shadow-2xl"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle px-4">
          <Icon name="diff" size={14} className="text-accent" />
          <span className="text-sm font-medium text-fg">{t('aiApply.title')}</span>
          <span className="min-w-0 truncate text-[11px] text-fg-muted">
            {fileName} · {description}
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            <span className="mr-2 hidden text-[10.5px] text-fg-subtle sm:inline">
              {t('aiApply.hint')}
            </span>
            <button type="button" onClick={onClose} className="icon-btn" title={t('common.close')}>
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1">
          <DiffEditor
            original={original}
            modified={proposed}
            language={language}
            theme={getThemePreset(themePreset).monacoTheme}
            beforeMount={handleBeforeMount}
            loading={<EditorSkeleton />}
            options={{
              readOnly: true,
              originalEditable: false,
              renderSideBySide: true,
              automaticLayout: true,
              fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
              fontSize: 13,
              lineHeight: 21,
              padding: { top: 10, bottom: 10 },
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              renderOverviewRuler: true,
              ignoreTrimWhitespace: false,
            }}
          />
        </div>

        <div className="flex h-12 shrink-0 items-center gap-2 border-t border-line-subtle px-4">
          <span className="text-[10.5px] text-fg-subtle">{t('aiApply.undoHint')}</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="btn btn-ghost">
            {t('common.cancel')}
          </button>
          <button ref={acceptRef} type="button" onClick={onAccept} className="btn btn-primary gap-1.5">
            <Icon name="check" size={13} />
            {t('aiApply.applyAction')}
          </button>
        </div>
      </div>
    </div>
  )
}
