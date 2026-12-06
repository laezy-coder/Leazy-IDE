'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppCommand } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { THEME_PRESETS, type ThemePresetId } from '@/lib/theme-presets'
import { Icon } from './Icon'

interface TitleBarProps {
  workspaceName: string | null
  bridgeReady: boolean
  theme: 'dark' | 'light'
  themePreset: ThemePresetId
  onToggleTheme: () => void
  onSelectThemePreset: (preset: ThemePresetId) => void
  onOpenSettings: () => void
  onOpenAi: () => void
  onOpenWorkspace: () => void
  onOpenFile: () => void
  onCommand: (command: AppCommand) => void
}

interface MenuItem {
  label?: string
  shortcut?: string
  command?: AppCommand
  preset?: ThemePresetId
  separator?: boolean
}

interface MenuGroup {
  label: string
  items: MenuItem[]
}

const MENUS: MenuGroup[] = [
  {
    label: '文件',
    items: [
      { label: '打开工作区…', shortcut: 'Ctrl+O', command: 'open-workspace' },
      { label: '打开文件…', shortcut: 'Ctrl+Shift+O', command: 'open-file' },
      { separator: true },
      { label: '新建文件', shortcut: 'Ctrl+N', command: 'new-file' },
      { label: '新建文件夹', shortcut: 'Ctrl+Shift+N', command: 'new-folder' },
      { separator: true },
      { label: '保存', shortcut: 'Ctrl+S', command: 'save' },
      { label: '全部保存', shortcut: 'Ctrl+Shift+S', command: 'save-all' },
      { separator: true },
      { label: '关闭标签', shortcut: 'Ctrl+W', command: 'close-tab' },
    ],
  },
  {
    label: '编辑',
    items: [
      { label: '查找…', shortcut: 'Ctrl+F', command: 'find-in-files' },
    ],
  },
  {
    label: '视图',
    items: [
      { label: '刷新', shortcut: 'Ctrl+R', command: 'refresh' },
      { label: '切换主题', shortcut: 'Ctrl+Shift+T', command: 'toggle-theme' },
      { separator: true },
      ...THEME_PRESETS.map((preset) => ({ label: preset.label, preset: preset.id })),
    ],
  },
  {
    label: '历史',
    items: [
      { label: '打开历史记录', command: 'open-history' },
    ],
  },
  {
    label: '标签',
    items: [
      { label: '下一个标签', shortcut: 'Ctrl+Tab', command: 'next-tab' },
      { label: '上一个标签', shortcut: 'Ctrl+Shift+Tab', command: 'prev-tab' },
    ],
  },
  {
    label: '帮助',
    items: [
      { label: '关于 Leazy IDE', command: 'open-settings' },
    ],
  },
]

export function TitleBar({
  workspaceName,
  bridgeReady,
  theme,
  themePreset,
  onToggleTheme,
  onSelectThemePreset,
  onOpenSettings,
  onOpenAi,
  onOpenWorkspace,
  onOpenFile,
  onCommand,
}: TitleBarProps) {
  const [openMenu, setOpenMenu] = useState<number | null>(null)
  const [maximized, setMaximized] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.window.isMaximized().then((res) => {
      if (res.ok) setMaximized(res.data)
    })
    const offMax = leazy.events.onWindowMaximize(() => setMaximized(true))
    const offUnmax = leazy.events.onWindowUnmaximize(() => setMaximized(false))
    return () => { offMax(); offUnmax() }
  }, [])

  const closeMenu = useCallback(() => setOpenMenu(null), [])

  useEffect(() => {
    if (openMenu === null) return
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) closeMenu()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [openMenu, closeMenu])

  const handleMenuItem = (item: MenuItem) => {
    if (item.separator) return
    if (item.preset) {
      onSelectThemePreset(item.preset)
      closeMenu()
      return
    }
    if (!item.command) return
    onCommand(item.command)
    closeMenu()
  }

  const handleWindow = (action: 'minimize' | 'toggleMaximize' | 'close') => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.window[action]()
  }

  return (
    <div
      ref={barRef}
      className="titlebar-drag flex h-11 shrink-0 select-none items-center border-b border-line-subtle bg-bg-panel"
    >
      <div className="flex w-[168px] shrink-0 items-center gap-2.5 px-3.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
          <Icon name="file-code" size={14} />
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-[13px] font-semibold tracking-tight text-fg">Leazy</span>
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
            IDE
          </span>
        </span>
      </div>

      <nav className="titlebar-no-drag flex items-center gap-0.5">
        {MENUS.map((group, i) => (
          <div key={group.label} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={openMenu === i}
              onClick={() => setOpenMenu(openMenu === i ? null : i)}
              onMouseEnter={() => { if (openMenu !== null) setOpenMenu(i) }}
              className={`h-7 rounded-md px-2.5 text-xs transition-colors duration-100 ${
                openMenu === i
                  ? 'bg-bg-active text-fg'
                  : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
              }`}
            >
              {group.label}
            </button>
            {openMenu === i && (
              <div
                role="menu"
                className="menu-surface animate-pop absolute left-0 top-[calc(100%+6px)] z-50 min-w-[232px]"
              >
                {group.items.map((item, j) =>
                  item.separator ? (
                    <div key={j} className="divider" />
                  ) : (
                    <button
                      key={j}
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuItem(item)}
                      className="menu-item justify-between gap-8"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {item.preset && (
                          <Icon
                            name="check"
                            size={12}
                            className={themePreset === item.preset ? 'text-accent' : 'opacity-0'}
                          />
                        )}
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.shortcut && (
                        <span className="font-mono text-[10px] text-fg-subtle">{item.shortcut}</span>
                      )}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="titlebar-no-drag ml-3 flex min-w-0 items-center gap-1.5 rounded-md bg-bg-elevated px-2 py-1 text-[11px] text-fg-muted">
        <Icon name="folder" size={12} className="shrink-0 text-fg-subtle" />
        <span className="truncate">{workspaceName ?? '未打开工作区'}</span>
      </div>

      <div className="flex-1" />

      <div className="titlebar-no-drag flex items-center gap-1 pr-2">
        <button
          type="button"
          onClick={onOpenWorkspace}
          disabled={!bridgeReady}
          className="btn btn-primary gap-1.5"
        >
          <Icon name="folder-open" size={13} />
          打开工作区
        </button>
        <button
          type="button"
          onClick={onOpenFile}
          disabled={!bridgeReady}
          className="btn gap-1.5"
        >
          <Icon name="file" size={13} />
          打开文件
        </button>
        <button
          type="button"
          onClick={onOpenAi}
          disabled={!bridgeReady}
          title="Laezy AI 助手"
          className="btn gap-1.5"
        >
          <Icon name="sparkles" size={13} className="text-accent" />
          Laezy
        </button>
        <span className="mx-1 h-5 w-px bg-line" />
        <button type="button" onClick={onToggleTheme} title="切换主题" className="icon-btn">
          <Icon name={theme === 'dark' ? 'moon' : 'sun'} size={14} />
        </button>
        <button type="button" onClick={onOpenSettings} title="设置" className="icon-btn">
          <Icon name="settings" size={14} />
        </button>
      </div>

      <div className="titlebar-no-drag flex h-full items-stretch border-l border-line-subtle">
        <button
          type="button"
          onClick={() => handleWindow('minimize')}
          title="最小化"
          className="flex w-[46px] items-center justify-center text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
        >
          <Icon name="window-minimize" size={14} />
        </button>
        <button
          type="button"
          onClick={() => handleWindow('toggleMaximize')}
          title={maximized ? '还原' : '最大化'}
          className="flex w-[46px] items-center justify-center text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
        >
          <Icon name={maximized ? 'window-restore' : 'window-maximize'} size={12} />
        </button>
        <button
          type="button"
          onClick={() => handleWindow('close')}
          title="关闭"
          className="flex w-[46px] items-center justify-center text-fg-muted transition-colors hover:bg-danger hover:text-white"
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    </div>
  )
}
