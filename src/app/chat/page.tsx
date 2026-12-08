'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { getLeazy } from '@/lib/leazy'
import { AiChatDialog, type AiChatWorkspace } from '@/components/AiChatDialog'
import { ApiKeyDialog } from '@/components/ApiKeyDialog'
import { PanelTitleBar } from '@/components/PanelTitleBar'
import {
  DEFAULT_THEME_PRESET,
  getThemePreset,
  isThemePresetId,
  type ThemePresetId,
} from '@/lib/theme-presets'
import { applyAccentColor, normalizeAccentHex } from '@/lib/accent-color'
import { normalizeIconTheme, type IconTheme } from '@/lib/icon-theme'
import { useI18n } from '@/i18n'

function ChatPageContent() {
  const { t } = useI18n()
  const params = useSearchParams()
  const threadId = params.get('chat')
  const workspacePath = params.get('workspace')
  const workspaceName = params.get('workspaceName')
  const threadTitle = params.get('title')

  const [showApiKey, setShowApiKey] = useState(false)
  const [statusVersion, setStatusVersion] = useState(0)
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

  const handleClose = () => {
    void getLeazy()?.window.close()
  }

  if (!threadId) {
    return (
      <div className="flex h-screen items-center justify-center bg-bg-base text-xs text-fg-muted">
        {t('chat.missingParams')}
      </div>
    )
  }

  const heading = threadTitle
    ? `Laezy AI · ${threadTitle}`
    : workspaceName
      ? `Laezy AI · ${workspaceName}`
      : 'Laezy AI'

  const workspace: AiChatWorkspace | null = workspacePath
    ? {
        id: '',
        path: workspacePath,
        name:
          workspaceName ??
          workspacePath.split(/[/\\]/).filter(Boolean).pop() ??
          workspacePath,
      }
    : null

  return (
    <div className="flex h-screen flex-col bg-bg-base">
      <PanelTitleBar title={heading} icon="sparkles" showMerge={false} />
      <div className="flex min-h-0 flex-1">
        <AiChatDialog
          open
          mode="page"
          workspace={workspace}
          initialThreadId={threadId}
          refreshSignal={statusVersion}
          onClose={handleClose}
          onConfigure={() => setShowApiKey(true)}
        />
      </div>
      <ApiKeyDialog
        open={showApiKey}
        onClose={() => {
          setShowApiKey(false)
          setStatusVersion((version) => version + 1)
        }}
      />
    </div>
  )
}

export default function ChatPage() {
  const { t } = useI18n()
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-bg-base text-xs text-fg-muted">
          {t('common.loading')}
        </div>
      }
    >
      <ChatPageContent />
    </Suspense>
  )
}
