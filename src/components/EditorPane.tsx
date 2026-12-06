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
import { ImagePreview } from './ImagePreview'
import { MarkdownPreview } from './MarkdownPreview'
import { PdfPreview } from './PdfPreview'
import { MediaPreview } from './MediaPreview'
import { OfficePreview } from './OfficePreview'
import { EditorSkeleton } from './Skeleton'

const VIEW_KEY = (path: string) => `leazy:view:${path}`

type EditorInstance = Parameters<OnMount>[0]
type EditorViewState = ReturnType<EditorInstance['saveViewState']>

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
}: EditorPaneProps) {
  const editorRef = useRef<EditorInstance | null>(null)
  const viewPathRef = useRef<string | null>(null)
  const appliedJumpTokenRef = useRef<number | null>(null)
  const registeredEditorRef = useRef<EditorInstance | null>(null)
  const onSaveRef = useRef(onSave)
  const runSymbolRef = useRef<(kind: SymbolLocationKind) => Promise<void>>(async () => {})
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [mountTick, setMountTick] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  const showNotice = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2600)
  }, [])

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
        label: '跳转到定义',
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1,
        keybindings: [monaco.KeyCode.F12],
        run: () => {
          void runSymbolRef.current('definition')
        },
      })
      editor.addAction({
        id: 'leazy.findReferences',
        label: '查找引用',
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 2,
        keybindings: [monaco.KeyMod.Shift | monaco.KeyCode.F12],
        run: () => {
          void runSymbolRef.current('reference')
        },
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
    runSymbolRef.current = async (kind) => {
      const editor = editorRef.current
      const leazy = getLeazy()
      if (!editor || !leazy || !tab || tab.previewType !== 'none') return
      if (!workspacePath) {
        showNotice('请先打开一个工作区')
        return
      }
      const position = editor.getPosition()
      const word = position ? editor.getModel()?.getWordAtPosition(position) : null
      if (!word?.word) {
        showNotice('光标处不是可识别的标识符')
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
          showNotice(kind === 'definition' ? `未找到 ${word.word} 的定义` : `未找到 ${word.word} 的引用`)
          return
        }
        if (kind === 'definition' && result.locations.length === 1) {
          onOpenLocation?.(result.locations[0])
          return
        }
        onShowLocations?.(result, kind)
      } catch {
        showNotice('符号查找失败')
      } finally {
        setBusy(false)
      }
    }
  }, [onOpenLocation, onShowLocations, showNotice, tab, workspacePath])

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
        <p>选择一个文件以开始编辑</p>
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
        loading={<div className="flex h-full items-center justify-center text-sm text-fg-muted">加载编辑器…</div>}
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
          正在查找…
        </div>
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
