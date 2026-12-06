'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import type { PanelConfig } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { PanelTitleBar } from '@/components/PanelTitleBar'
import { SearchPanel } from '@/components/SearchPanel'
import { WorkflowOverview } from '@/components/WorkflowOverview'
import { OutlinePanel } from '@/components/OutlinePanel'
import { TimelinePanel } from '@/components/TimelinePanel'
import { getLanguage, getPreviewType, isBinaryPreview, tabId, type EditorTab } from '@/hooks/useEditorTabs'
import {
  DEFAULT_THEME_PRESET,
  getThemePreset,
  isThemePresetId,
  type ThemePresetId,
} from '@/lib/theme-presets'

const EditorPane = dynamic(() => import('@/components/EditorPane').then((m) => m.EditorPane), { ssr: false })

function PanelContent() {
  const [config, setConfig] = useState<PanelConfig | null>(null)
  const [editorTab, setEditorTab] = useState<EditorTab | null>(null)
  const [themePreset, setThemePreset] = useState<ThemePresetId>(DEFAULT_THEME_PRESET)

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.settings.get({ key: 'ui.themePreset' }).then((res) => {
      if (res.ok && isThemePresetId(res.data)) setThemePreset(res.data)
    })
  }, [])

  useEffect(() => {
    const preset = getThemePreset(themePreset)
    document.documentElement.classList.toggle('light', preset.mode === 'light')
    document.documentElement.classList.toggle('dark', preset.mode === 'dark')
    document.documentElement.dataset.themePreset = preset.id
  }, [themePreset])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.panel.getConfig().then(async (res) => {
      if (!res.ok || !res.data) return
      const cfg = res.data
      setConfig(cfg)
      if (cfg.type === 'editor' && cfg.filePath) {
        const name = cfg.fileName ?? cfg.filePath.split(/[/\\]/).pop() ?? 'untitled'
        const previewType = getPreviewType(name)
        const binary = isBinaryPreview(previewType)
        const readRes = binary ? null : await leazy.fs.readText({ path: cfg.filePath })
        setEditorTab({
          id: tabId('file', cfg.filePath),
          kind: 'file',
          path: cfg.filePath,
          name,
          content: readRes && readRes.ok ? readRes.data.content : '',
          dirty: false,
          loading: false,
          readOnly: binary ? true : readRes?.ok ? readRes.data.readOnly : true,
          language: getLanguage(name),
          previewType,
        })
      }
    })
  }, [])

  const handleOpenInMain = useCallback((path: string) => {
    const leazy = getLeazy()
    if (leazy) void leazy.panel.openInMain(path)
  }, [])

  const handleEditorChange = useCallback((content: string) => {
    setEditorTab((prev) => prev ? { ...prev, content, dirty: true } : prev)
  }, [])

  const handleEditorSave = useCallback(async () => {
    if (!editorTab) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.writeFile({ path: editorTab.path, content: editorTab.content })
    if (res.ok) setEditorTab((prev) => prev ? { ...prev, dirty: false } : prev)
  }, [editorTab])

  if (!config) {
    return <div className="flex h-full items-center justify-center text-xs text-fg-muted">加载中…</div>
  }

  return (
    <div className="flex h-screen flex-col">
      <PanelTitleBar title={config.title} />
      <div className="flex min-h-0 flex-1">
        {config.type === 'search' && (
          <SearchPanel
            workspacePath={config.workspacePath ?? null}
            workspaceName={config.workspaceName ?? null}
            onOpenFile={handleOpenInMain}
          />
        )}
        {config.type === 'workflow' && (
          <WorkflowOverview
            workspacePath={config.workspacePath ?? null}
            workspaceName={config.workspaceName ?? null}
            onOpenFile={handleOpenInMain}
          />
        )}
        {config.type === 'outline' && (
          <div className="flex w-full flex-col">
            <div className="flex h-9 shrink-0 items-center border-b border-line-subtle bg-bg-panel px-3">
              <span className="eyebrow">大纲</span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {editorTab ? (
                <OutlinePanel
                  content={editorTab.content}
                  language={editorTab.language}
                  onJumpToLine={() => {}}
                />
              ) : (
                <p className="px-3 py-3 text-[11px] text-fg-muted">未指定文件</p>
              )}
            </div>
          </div>
        )}
        {config.type === 'timeline' && (
          <TimelinePanel
            workspacePath={config.workspacePath ?? null}
            activeFilePath={config.filePath ?? null}
            onJumpToLine={() => {}}
          />
        )}
        {config.type === 'editor' && (
          <div className="flex w-full flex-col">
            {editorTab && (
              <EditorPane
                tab={editorTab}
                onContentChange={(_path, content) => handleEditorChange(content)}
                onSave={() => void handleEditorSave()}
                themePreset={themePreset}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function PanelPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center text-xs text-fg-muted">加载中…</div>}>
      <PanelContent />
    </Suspense>
  )
}