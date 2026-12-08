'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { DiffEditor, type BeforeMount } from '@monaco-editor/react'
import { defineEditorThemes } from '@/lib/monaco-config'
import { getLeazy } from '@/lib/leazy'
import { getThemePreset, type ThemePresetId } from '@/lib/theme-presets'
import { getLanguage, type DiffTabMeta } from '@/hooks/useEditorTabs'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'
import { EditorSkeleton } from './Skeleton'

interface DiffViewProps {
  meta: DiffTabMeta
  themePreset?: ThemePresetId
}

interface DiffContent {
  left: string
  right: string
  leftTruncated: boolean
  rightTruncated: boolean
}

export function DiffView({ meta, themePreset = 'warm-dark' }: DiffViewProps) {
  const { t } = useI18n()
  const [content, setContent] = useState<DiffContent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [swapped, setSwapped] = useState(false)
  const [sideBySide, setSideBySide] = useState(true)
  const [reloadTick, setReloadTick] = useState(0)
  const requestRef = useRef(0)

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) {
      setError(t('diff.bridgeMissing'))
      return
    }
    const token = ++requestRef.current
    setContent(null)
    setError(null)
    void Promise.all([
      leazy.fs.readText({ path: meta.leftPath }),
      leazy.fs.readText({ path: meta.rightPath }),
    ]).then(([left, right]) => {
      if (token !== requestRef.current) return
      if (!left.ok) {
        setError(t('diff.readFailed', { name: meta.leftName, error: left.error.message }))
        return
      }
      if (!right.ok) {
        setError(t('diff.readFailed', { name: meta.rightName, error: right.error.message }))
        return
      }
      setContent({
        left: left.data.content,
        right: right.data.content,
        leftTruncated: left.data.truncated,
        rightTruncated: right.data.truncated,
      })
    })
  }, [meta.leftPath, meta.rightPath, meta.leftName, meta.rightName, reloadTick, t])

  const handleBeforeMount: BeforeMount = useCallback((monaco) => {
    defineEditorThemes(monaco)
  }, [])

  const leftName = swapped ? meta.rightName : meta.leftName
  const rightName = swapped ? meta.leftName : meta.rightName
  const leftPath = swapped ? meta.rightPath : meta.leftPath
  const rightPath = swapped ? meta.leftPath : meta.rightPath
  const original = content ? (swapped ? content.right : content.left) : ''
  const modified = content ? (swapped ? content.left : content.right) : ''
  const truncated = content ? content.leftTruncated || content.rightTruncated : false

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-base">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <Icon name="diff" size={13} className="shrink-0 text-accent" />
        <span className="min-w-0 max-w-[38%] truncate text-[12px] text-fg" title={leftPath}>
          {leftName}
        </span>
        <Icon name="arrow-right" size={11} className="shrink-0 text-fg-subtle" />
        <span className="min-w-0 max-w-[38%] truncate text-[12px] text-fg" title={rightPath}>
          {rightName}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setSwapped((value) => !value)}
          title={t('diff.swap')}
          className="icon-btn h-6 w-6"
        >
          <Icon name="refresh" size={12} />
        </button>
        <button
          type="button"
          onClick={() => setSideBySide((value) => !value)}
          title={sideBySide ? t('diff.switchToInline') : t('diff.switchToSideBySide')}
          className="btn btn-ghost h-6 px-1.5 text-[11px]"
        >
          {sideBySide ? t('diff.inline') : t('diff.sideBySide')}
        </button>
      </div>

      {truncated && (
        <p className="shrink-0 border-b border-line-subtle bg-bg-panel px-3 py-1 text-[11px] text-fg-muted">
          {t('diff.truncated')}
        </p>
      )}

      <div className="min-h-0 flex-1">
        {error ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <p className="text-sm text-danger">{error}</p>
            <button
              type="button"
              onClick={() => setReloadTick((tick) => tick + 1)}
              className="btn btn-ghost h-7 gap-1 px-2 text-[12px]"
            >
              <Icon name="refresh" size={13} />
              {t('diff.reload')}
            </button>
          </div>
        ) : !content ? (
          <EditorSkeleton />
        ) : (
          <DiffEditor
            original={original}
            modified={modified}
            language={getLanguage(rightName)}
            theme={getThemePreset(themePreset).monacoTheme}
            beforeMount={handleBeforeMount}
            loading={<EditorSkeleton />}
            options={{
              readOnly: true,
              originalEditable: false,
              renderSideBySide: sideBySide,
              automaticLayout: true,
              fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
              fontSize: 14,
              lineHeight: 22,
              padding: { top: 12, bottom: 12 },
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              renderOverviewRuler: true,
              ignoreTrimWhitespace: false,
            }}
          />
        )}
      </div>
    </div>
  )
}
