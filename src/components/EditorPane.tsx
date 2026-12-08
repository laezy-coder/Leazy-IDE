'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Editor, { type OnMount, type OnChange, type BeforeMount } from '@monaco-editor/react'
import { defineEditorThemes, registerEditorFeatures } from '@/lib/monaco-config'
import { getLeazy } from '@/lib/leazy'
import { getThemePreset, type ThemePresetId } from '@/lib/theme-presets'
import type { EditorTab } from '@/hooks/useEditorTabs'
import type {
  FileLocation,
  SymbolLocationKind,
  SymbolSearchResult,
} from '@shared/ipc.types'
import { useI18n } from '@/i18n'
import { ImagePreview } from './ImagePreview'
import { MarkdownPreview } from './MarkdownPreview'
import { PdfPreview } from './PdfPreview'
import { MediaPreview } from './MediaPreview'
import { OfficePreview } from './OfficePreview'
import { EditorSkeleton } from './Skeleton'
import { InlineAiEdit, type InlineAiSelection } from './InlineAiEdit'

const VIEW_KEY = (path: string) => `leazy:view:${path}`

type EditorInstance = Parameters<OnMount>[0]
type EditorViewState = ReturnType<EditorInstance['saveViewState']>

export interface EditorApplyRequest {
  token: number
  path: string
  mode: 'selection' | 'all'
  text: string
}

interface EditorPaneProps {
  tab: EditorTab | null
  onContentChange: (id: string, content: string) => void
  onSave: () => void
  themePreset?: ThemePresetId
  /** 跳转到指定行（token 变化时触发）。 */
  jumpRequest?: { line: number; column?: number; path?: string; token: number } | null
  workspacePath?: string | null
  onOpenLocation?: (location: FileLocation) => void
  onShowLocations?: (result: SymbolSearchResult, kind: SymbolLocationKind) => void
  /** 选区变化时上报，供 AI 对话作为上下文。 */
  onSelectionChange?: (selection: {
    path: string
    startLine: number
    endLine: number
    text: string
  } | null) => void
  onConfigure?: () => void
  /** 把 AI 生成的文本写入编辑器（替换选区或整个文件）。 */
  applyRequest?: EditorApplyRequest | null
}

export function EditorPane({
  tab,
  onContentChange,
  onSave,
  themePreset = 'warm-dark',
  jumpRequest,
  workspacePath,
  onOpenLocation,
  onShowLocations,
  onSelectionChange,
  onConfigure,
  applyRequest = null,
}: EditorPaneProps) {
  const { t } = useI18n()
  const tRef = useRef(t)
  tRef.current = t
  const editorRef = useRef<EditorInstance | null>(null)
  const viewPathRef = useRef<string | null>(null)
  const appliedJumpTokenRef = useRef<number | null>(null)
  const registeredEditorRef = useRef<EditorInstance | null>(null)
  const onSaveRef = useRef(onSave)
  const runSymbolRef = useRef<(kind: SymbolLocationKind) => Promise<void>>(async () => {})
  const tabRef = useRef(tab)
  const onSelectionChangeRef = useRef(onSelectionChange)
  const openInlineEditRef = useRef<() => void>(() => {})
  const appliedApplyTokenRef = useRef<number | null>(null)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [mountTick, setMountTick] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [inlineEdit, setInlineEdit] = useState<InlineAiSelection | null>(null)

  useEffect(() => {
    tabRef.current = tab
  }, [tab])

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange
  }, [onSelectionChange])

  useEffect(() => {
    setInlineEdit(null)
  }, [tab?.path])

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  const showNotice = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2600)
  }, [])

  useEffect(() => {
    openInlineEditRef.current = () => {
      const editor = editorRef.current
      const current = tabRef.current
      if (!editor || !current || current.previewType !== 'none' || current.readOnly) {
        showNotice(t('editor.aiUnsupported'))
        return
      }
      const selection = editor.getSelection()
      const model = editor.getModel()
      if (!selection || !model) return
      const text = model.getValueInRange(selection)
      if (!text.trim()) {
        showNotice(t('editor.selectCodeFirst'))
        return
      }
      setInlineEdit({
        startLine: selection.startLineNumber,
        endLine: selection.endLineNumber,
        text,
      })
    }
  }, [showNotice, t])

  useEffect(() => {
    if (!applyRequest) return
    if (appliedApplyTokenRef.current === applyRequest.token) return
    const editor = editorRef.current
    const current = tabRef.current
    if (!editor || !current || applyRequest.path !== current.path) return
    const model = editor.getModel()
    if (!model) return
    const range =
      applyRequest.mode === 'selection' ? editor.getSelection() : model.getFullModelRange()
    if (!range || range.isEmpty()) {
      showNotice(t('editor.selectionLost'))
      return
    }
    appliedApplyTokenRef.current = applyRequest.token
    editor.pushUndoStop()
    editor.executeEdits('leazy-ai-apply', [
      { range, text: applyRequest.text, forceMoveMarkers: true },
    ])
    editor.pushUndoStop()
    editor.focus()
    showNotice(t('editor.aiApplied'))
  }, [applyRequest, showNotice, t])

  const handleInlineApply = useCallback(
    (text: string) => {
      const editor = editorRef.current
      const selection = editor?.getSelection()
      if (!editor || !selection || selection.isEmpty()) {
        showNotice(t('editor.selectionLostRetry'))
        setInlineEdit(null)
        return
      }
      editor.pushUndoStop()
      editor.executeEdits('leazy-ai-inline', [
        { range: selection, text, forceMoveMarkers: true },
      ])
      editor.pushUndoStop()
      editor.focus()
      setInlineEdit(null)
      showNotice(t('editor.aiApplied'))
    },
    [showNotice, t],
  )

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    }
  }, [])

  const persistViewState = useCallback((path: string, state: EditorViewState) => {
    if (!state) return
    try {
      localStorage.setItem(VIEW_KEY(path), JSON.stringify(state))
    } catch {
      // 忽略存储失败（隐私模式 / 配额）
    }
  }, [])

  const handleBeforeMount: BeforeMount = useCallback((monaco) => {
    defineEditorThemes(monaco)
  }, [])

  const handleMount: OnMount = useCallback((editor, monaco) => {
    editorRef.current = editor
    registerEditorFeatures(monaco)

    if (registeredEditorRef.current !== editor) {
      registeredEditorRef.current = editor

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        onSaveRef.current()
      })
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
        void editor.getAction('editor.action.startFindReplaceAction')?.run()
      })

      editor.addAction({
        id: 'leazy.goToDefinition',
        label: tRef.current('editor.goToDefinition'),
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1,
        keybindings: [monaco.KeyCode.F12],
        run: () => {
          void runSymbolRef.current('definition')
        },
      })
      editor.addAction({
        id: 'leazy.findReferences',
        label: tRef.current('editor.findReferences'),
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 2,
        keybindings: [monaco.KeyMod.Shift | monaco.KeyCode.F12],
        run: () => {
          void runSymbolRef.current('reference')
        },
      })

      editor.addAction({
        id: 'leazy.aiInlineEdit',
        label: tRef.current('editor.aiEditSelection'),
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 3,
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK],
        run: () => {
          openInlineEditRef.current()
        },
      })

      let selectionTimer: number | null = null
      editor.onDidChangeCursorSelection(() => {
        if (selectionTimer !== null) window.clearTimeout(selectionTimer)
        selectionTimer = window.setTimeout(() => {
          const model = editor.getModel()
          const current = tabRef.current
          const selection = editor.getSelection()
          if (!model || !current || !selection) {
            onSelectionChangeRef.current?.(null)
            return
          }
          const text = model.getValueInRange(selection)
          if (text.trim()) {
            onSelectionChangeRef.current?.({
              path: current.path,
              startLine: selection.startLineNumber,
              endLine: selection.endLineNumber,
              text,
            })
          } else {
            onSelectionChangeRef.current?.(null)
          }
        }, 120)
      })
      editor.onDidDispose(() => {
        if (selectionTimer !== null) window.clearTimeout(selectionTimer)
      })

      editor.onMouseDown((event) => {
        if (!(event.event.ctrlKey || event.event.metaKey)) return
        if (event.target.type !== monaco.editor.MouseTargetType.CONTENT_TEXT) return
        event.event.preventDefault()
        void runSymbolRef.current('definition')
      })
    }

    setMountTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const labels: Array<[string, string]> = [
      ['leazy.goToDefinition', t('editor.goToDefinition')],
      ['leazy.findReferences', t('editor.findReferences')],
      ['leazy.aiInlineEdit', t('editor.aiEditSelection')],
    ]
    for (const [id, label] of labels) {
      const action = editor.getAction(id) as { label: string } | null
      if (action) action.label = label
    }
  }, [t, mountTick])

  useEffect(() => {
    runSymbolRef.current = async (kind) => {
      const editor = editorRef.current
      const leazy = getLeazy()
      if (!editor || !leazy || !tab || tab.previewType !== 'none') return
      if (!workspacePath) {
        showNotice(t('editor.needWorkspace'))
        return
      }
      const position = editor.getPosition()
      const word = position ? editor.getModel()?.getWordAtPosition(position) : null
      if (!word?.word) {
        showNotice(t('editor.noIdentifier'))
        return
      }

      setBusy(true)
      try {
        const query = { root: workspacePath, name: word.word, fromPath: tab.path, limit: 200 }
        const res =
          kind === 'definition'
            ? await leazy.symbols.definition(query)
            : await leazy.symbols.references(query)
        if (!res.ok) {
          showNotice(res.error.message)
          return
        }
        const result = res.data
        if (result.locations.length === 0) {
          showNotice(
            kind === 'definition'
              ? t('editor.definitionNotFound', { name: word.word })
              : t('editor.referenceNotFound', { name: word.word }),
          )
          return
        }
        if (kind === 'definition' && result.locations.length === 1) {
          onOpenLocation?.(result.locations[0])
          return
        }
        onShowLocations?.(result, kind)
      } catch {
        showNotice(t('editor.symbolSearchFailed'))
      } finally {
        setBusy(false)
      }
    }
  }, [onOpenLocation, onShowLocations, showNotice, tab, workspacePath, t])

  useEffect(() => {
    if (tab?.loading) editorRef.current = null
  }, [tab?.loading])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || !tab || tab.loading || tab.previewType !== 'none') return

    const prev = viewPathRef.current
    if (prev && prev !== tab.path) {
      persistViewState(prev, editor.saveViewState())
    }
    viewPathRef.current = tab.path

    try {
      const raw = localStorage.getItem(VIEW_KEY(tab.path))
      if (raw) editor.restoreViewState(JSON.parse(raw) as EditorViewState)
    } catch {
      // 视图状态损坏时忽略
    }
  }, [tab?.path, tab?.loading, tab?.previewType, mountTick, persistViewState])

  useEffect(() => {
    return () => {
      const editor = editorRef.current
      const path = viewPathRef.current
      if (editor && path) persistViewState(path, editor.saveViewState())
    }
  }, [persistViewState])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || !jumpRequest || !tab || tab.loading || tab.previewType !== 'none') return
    if (jumpRequest.path && jumpRequest.path !== tab.path) return
    if (appliedJumpTokenRef.current === jumpRequest.token) return
    const model = editor.getModel()
    const lineCount = model?.getLineCount() ?? jumpRequest.line
    const line = Math.max(1, Math.min(jumpRequest.line, lineCount))
    const maxColumn = model?.getLineMaxColumn(line) ?? 1
    const column = Math.max(1, Math.min(jumpRequest.column ?? 1, maxColumn))
    editor.setPosition({ lineNumber: line, column })
    editor.revealPositionInCenter({ lineNumber: line, column })
    editor.focus()
    appliedJumpTokenRef.current = jumpRequest.token
  }, [jumpRequest, tab?.path, tab?.loading, tab?.previewType, mountTick])

  const handleChange: OnChange = useCallback((value) => {
    if (tab && value !== undefined) {
      onContentChange(tab.id, value)
    }
  }, [tab, onContentChange])

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-fg-muted">
        <p>{t('editor.selectFileToStart')}</p>
      </div>
    )
  }

  if (tab.loading) {
    return <EditorSkeleton />
  }

  if (tab.previewType === 'image') {
    return <ImagePreview path={tab.path} name={tab.name} />
  }

  if (tab.previewType === 'pdf') {
    return <PdfPreview path={tab.path} name={tab.name} />
  }

  if (tab.previewType === 'video' || tab.previewType === 'audio') {
    return <MediaPreview path={tab.path} name={tab.name} kind={tab.previewType} />
  }

  if (tab.previewType === 'office') {
    return <OfficePreview path={tab.path} name={tab.name} />
  }

  if (tab.previewType === 'markdown') {
    return (
      <MarkdownPreview
        content={tab.content}
        onChange={(content) => onContentChange(tab.id, content)}
        readOnly={tab.readOnly}
      />
    )
  }

  return (
    <div className="relative h-full">
      <Editor
        value={tab.content}
        language={tab.language}
        theme={getThemePreset(themePreset).monacoTheme}
        onChange={handleChange}
        beforeMount={handleBeforeMount}
        onMount={handleMount}
        loading={<div className="flex h-full items-center justify-center text-sm text-fg-muted">{t('editor.loading')}</div>}
        options={{
          readOnly: tab.readOnly,
          fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
          fontSize: 14,
          lineHeight: 22,
          padding: { top: 12, bottom: 12 },
          minimap: { enabled: true, renderCharacters: false },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 2,
          wordWrap: 'on',
          multiCursorModifier: 'alt',
          folding: true,
          renderLineHighlight: 'line',
          cursorBlinking: 'smooth',
          smoothScrolling: true,
          bracketPairColorization: { enabled: true },
          showFoldingControls: 'mouseover',
          suggestOnTriggerCharacters: true,
          quickSuggestions: { other: true, comments: false, strings: false },
        }}
      />
      {busy && (
        <div className="pointer-events-none absolute right-4 top-3 z-10 rounded-md border border-line bg-bg-elevated px-2.5 py-1 text-[11px] text-fg-muted shadow-menu">
          {t('editor.searching')}
        </div>
      )}
      {inlineEdit && tab && (
        <InlineAiEdit
          open
          fileName={tab.name}
          language={tab.language}
          selection={inlineEdit}
          themePreset={themePreset}
          onApply={handleInlineApply}
          onClose={() => setInlineEdit(null)}
          onConfigure={() => {
            setInlineEdit(null)
            onConfigure?.()
          }}
        />
      )}
      {notice && (
        <div
          role="status"
          className="animate-pop pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-line bg-bg-elevated px-3 py-1.5 text-xs text-fg shadow-menu"
        >
          {notice}
        </div>
      )}
    </div>
  )
}
