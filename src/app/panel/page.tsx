'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import type { PanelConfig } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { publishDoc, publishDocNow } from '@/lib/doc-sync'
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
import { applyAccentColor, normalizeAccentHex } from '@/lib/accent-color'
import { normalizeIconTheme, type IconTheme } from '@/lib/icon-theme'
import { useI18n } from '@/i18n'

const EditorPane = dynamic(() => import('@/components/EditorPane').then((m) => m.EditorPane), { ssr: false })

function PanelContent() {
  const { t } = useI18n()
  const [config, setConfig] = useState<PanelConfig | null>(null)
  const [editorTab, setEditorTab] = useState<EditorTab | null>(null)
  const [themePreset, setThemePreset] = useState<ThemePresetId>(DEFAULT_THEME_PRESET)
  const [accentColor, setAccentColor] = useState<string | null>(null)
  const [iconTheme, setIconTheme] = useState<IconTheme>('mono')

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.settings.all().then((res) => {
      if (!res.ok) return
      if (isThemePresetId(res.data['ui.themePreset'])) setThemePreset(res.data['ui.themePreset'])
      setAccentColor(normalizeAccentHex(res.data['ui.accentColor']))
      setIconTheme(normalizeIconTheme(res.data['ui.iconTheme']))
    })
  }, [])

  useEffect(() => {
    const preset = getThemePreset(themePreset)
    const root = document.documentElement
    root.classList.toggle('light', preset.mode === 'light')
    root.classList.toggle('dark', preset.mode === 'dark')
    root.dataset.themePreset = preset.id
    root.dataset.iconTheme = iconTheme
    applyAccentColor(accentColor, preset.mode)
  }, [themePreset, accentColor, iconTheme])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.panel.getConfig().then(async (res) => {
      if (!res.ok || !res.data) return
      const cfg = res.data
      setConfig(cfg)
      if ((cfg.type === 'editor' || cfg.type === 'outline') && cfg.filePath) {
        const name = cfg.fileName ?? cfg.filePath.split(/[/\\]/).pop() ?? 'untitled'
        const previewType = getPreviewType(name)
        const binary = isBinaryPreview(previewType)
        const readRes = binary ? null : await leazy.fs.readText({ path: cfg.filePath })
        let content = readRes && readRes.ok ? readRes.data.content : ''
        let dirty = false
        if (!binary) {
          // 主窗口可能有尚未保存的内容，优先使用脏快照
          const snapshot = await leazy.doc.get({ path: cfg.filePath })
          if (snapshot.ok && snapshot.data?.dirty && snapshot.data.content !== content) {
            content = snapshot.data.content
            dirty = true
          }
        }
        setEditorTab({
          id: tabId('file', cfg.filePath),
          kind: 'file',
          path: cfg.filePath,
          name,
          content,
          dirty,
          loading: false,
          readOnly: binary ? true : readRes?.ok ? readRes.data.readOnly : true,
          language: getLanguage(name),
          previewType,
        })
      }
    })
  }, [])

  useEffect(() => {
    if (!config?.filePath) return
    const leazy = getLeazy()
    if (!leazy) return
    return leazy.events.onDocUpdated((snapshot) => {
      if (snapshot.path !== config.filePath) return
      setEditorTab((prev) => {
        if (!prev || prev.path !== snapshot.path) return prev
        if (prev.content === snapshot.content) return prev
        // 面板编辑器本地有未保存改动时保留本地版本
        if (prev.dirty && config.type === 'editor') return prev
        return { ...prev, content: snapshot.content, dirty: snapshot.dirty }
      })
    })
  }, [config?.filePath, config?.type])

  const handleOpenInMain = useCallback((path: string, line?: number) => {
    const leazy = getLeazy()
    if (leazy) void leazy.panel.openInMain({ path, line })
  }, [])

  const handleEditorChange = useCallback((content: string) => {
    setEditorTab((prev) => {
      if (!prev || prev.content === content) return prev
      return { ...prev, content, dirty: true }
    })
    // 远程同步写入编辑器时内容已一致，不再回传避免回声
    if (editorTab && editorTab.content !== content) {
      publishDoc(editorTab.path, content, true)
    }
  }, [editorTab])

  const handleEditorSave = useCallback(async () => {
    if (!editorTab) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.writeFile({ path: editorTab.path, content: editorTab.content })
    if (res.ok) {
      setEditorTab((prev) => prev ? { ...prev, dirty: false } : prev)
      publishDocNow(editorTab.path, editorTab.content, false)
    }
  }, [editorTab])

  if (!config) {
    return <div className="flex h-full items-center justify-center text-xs text-fg-muted">{t('common.loading')}</div>
  }

  return (
    <div className="flex h-screen flex-col">
      <PanelTitleBar
        title={config.title}
        onBeforeMerge={
          config.type === 'editor' && editorTab
            ? () => publishDocNow(editorTab.path, editorTab.content, editorTab.dirty)
            : undefined
        }
      />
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
              <span className="eyebrow">{t('sidebar.outline')}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {editorTab ? (
                <OutlinePanel
                  content={editorTab.content}
                  language={editorTab.language}
                  onJumpToLine={() => {}}
                />
              ) : (
                <p className="px-3 py-3 text-[11px] text-fg-muted">{t('panels.noFileSpecified')}</p>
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
  const { t } = useI18n()
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center text-xs text-fg-muted">{t('common.loading')}</div>}>
      <PanelContent />
    </Suspense>
  )
}