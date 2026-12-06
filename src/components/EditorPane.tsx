'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Editor, { type OnMount, type OnChange, type BeforeMount } from '@monaco-editor/react'
import { defineEditorThemes, registerEditorFeatures } from '@/lib/monaco-config'
import { getThemePreset, type ThemePresetId } from '@/lib/theme-presets'
import type { EditorTab } from '@/hooks/useEditorTabs'
import { ImagePreview } from './ImagePreview'
import { MarkdownPreview } from './MarkdownPreview'
import { PdfPreview } from './PdfPreview'
import { MediaPreview } from './MediaPreview'
import { OfficePreview } from './OfficePreview'

const VIEW_KEY = (path: string) => `leazy:view:${path}`

type EditorInstance = Parameters<OnMount>[0]
type EditorViewState = ReturnType<EditorInstance['saveViewState']>

interface EditorPaneProps {
  tab: EditorTab | null
  onContentChange: (id: string, content: string) => void
  onSave: () => void
  themePreset?: ThemePresetId
  /** 跳转到指定行（token 变化时触发）。 */
  jumpRequest?: { line: number; token: number } | null
}

export function EditorPane({
  tab,
  onContentChange,
  onSave,
  themePreset = 'warm-dark',
  jumpRequest,
}: EditorPaneProps) {
  const editorRef = useRef<EditorInstance | null>(null)
  const viewPathRef = useRef<string | null>(null)
  const [mountTick, setMountTick] = useState(0)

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

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSave()
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
      void editor.getAction('editor.action.startFindReplaceAction')?.run()
    })

    setMountTick((tick) => tick + 1)
  }, [onSave])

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
    const model = editor.getModel()
    const lineCount = model?.getLineCount() ?? jumpRequest.line
    const line = Math.max(1, Math.min(jumpRequest.line, lineCount))
    editor.revealLineInCenter(line)
    editor.setPosition({ lineNumber: line, column: 1 })
    editor.focus()
  }, [jumpRequest, tab?.path, tab?.loading, tab?.previewType])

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
    return (
      <div className="flex h-full items-center justify-center text-sm text-fg-muted">
        <p>加载中…</p>
      </div>
    )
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
  )
}