'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import type {
  BookmarkItem,
  DirEntry,
  FileLocation,
  SymbolLocation,
  SymbolLocationKind,
  SymbolSearchResult,
  WorkspaceMeta,
  AppCommand,
  PanelConfig,
  PanelType,
} from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { registerWorkspaceFiles } from '@/lib/monaco-config'
import { publishDoc, publishDocNow } from '@/lib/doc-sync'
import {
  DEFAULT_THEME_PRESET,
  THEME_PRESETS,
  getThemePreset,
  isThemePresetId,
  toggleThemePreset,
  type ThemePresetId,
} from '@/lib/theme-presets'
import { parseGraphOrNull, WORKFLOW_FILENAME, type SubWorkspace } from '@/lib/flowchart-types'
import { applyAccentColor, normalizeAccentHex } from '@/lib/accent-color'
import { normalizeIconTheme, type IconTheme } from '@/lib/icon-theme'
import { useI18n, type MessageKey } from '@/i18n'
import { themeLabelKey } from '@/i18n/keys'
import { useFileTree } from '@/hooks/useFileTree'
import { useEditorTabs } from '@/hooks/useEditorTabs'
import { useWorkflowList } from '@/hooks/useWorkflowList'
import { useDetachDrag } from '@/hooks/useDetachDrag'
import { useBookmarks } from '@/hooks/useBookmarks'
import { FileTree } from './FileTree'
import { Breadcrumbs } from './Breadcrumbs'
import { EditorTabs } from './EditorTabs'
import { StatusBar } from './StatusBar'
import { SettingsPanel } from './SettingsPanel'
import { ActivityBar, type ActivityPanel } from './ActivityBar'
import { OutlinePanel } from './OutlinePanel'
import { TimelinePanel } from './TimelinePanel'
import { BookmarkPanel } from './BookmarkPanel'
import type { FlowFocus } from './WorkflowOverview'
import { SearchPanel } from './SearchPanel'
import { WorkflowSidebar } from './WorkflowSidebar'
import { WorkflowTabView } from './WorkflowTabView'
import { FolderView } from './FolderView'
import { TitleBar } from './TitleBar'
import { HistoryPanel } from './HistoryPanel'
import { GitPanel } from './GitPanel'
import { CommandPalette, type PaletteCommand } from './CommandPalette'
import { BottomPanel, type BottomPanelTab } from './BottomPanel'
import { SidebarGroup } from './SidebarGroup'
import { EmptyState } from './EmptyState'
import { WorkspaceOpenDialog } from './WorkspaceOpenDialog'
import { LocationListDialog } from './LocationListDialog'
import { ApiKeyDialog } from './ApiKeyDialog'
import { AiChatDialog } from './AiChatDialog'
import { useUndo } from './UndoProvider'

import { DebugPanel } from './DebugPanel'
import { ProblemsPanel } from './ProblemsPanel'
import { Icon } from './Icon'

const EditorPane = dynamic(() => import('./EditorPane').then((m) => m.EditorPane), { ssr: false })
const DiffView = dynamic(() => import('./DiffView').then((m) => m.DiffView), { ssr: false })
const AiApplyDialog = dynamic(
  () => import('./AiApplyDialog').then((m) => m.AiApplyDialog),
  { ssr: false },
)
const TerminalPanel = dynamic(() => import('./TerminalPanel').then((m) => m.TerminalPanel), {
  ssr: false,
})


interface FlowFileBinding {
  subWorkspacePath: string
  subWorkspaceName: string
  nodeId: string
  nodeLabel: string
}

function normalizePathKey(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase()
}

function pathName(p: string): string {
  return p.split(/[/\\]/).filter(Boolean).pop() ?? p
}

const SIDEBAR_MIN_WIDTH = 220
const SIDEBAR_MAX_WIDTH = 480
const SIDEBAR_DEFAULT_WIDTH = 288

function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT_WIDTH
  return Math.min(Math.max(Math.round(width), SIDEBAR_MIN_WIDTH), SIDEBAR_MAX_WIDTH)
}

type ExplorerSection = 'files' | 'bookmarks' | 'outline' | 'timeline'

interface StatusMessage {
  key: MessageKey
  params?: Record<string, string | number>
}

export function AppShell() {
  const { t } = useI18n()
  const [bridgeReady, setBridgeReady] = useState(false)
  const [workspace, setWorkspace] = useState<WorkspaceMeta | null>(null)
  const [pendingWorkspace, setPendingWorkspace] = useState<{ path: string; name: string } | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [status, setStatus] = useState<StatusMessage>({ key: 'appShell.statusReady' })
  const [error, setError] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [showApiKey, setShowApiKey] = useState(false)
  const [showAi, setShowAi] = useState(false)
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([])
  const [activeSelection, setActiveSelection] = useState<{
    path: string
    startLine: number
    endLine: number
    text: string
  } | null>(null)
  const [pendingAiApply, setPendingAiApply] = useState<{
    path: string
    fileName: string
    language: string
    original: string
    proposed: string
    mode: 'selection' | 'all'
  } | null>(null)
  const [editorApplyRequest, setEditorApplyRequest] = useState<{
    token: number
    path: string
    mode: 'selection' | 'all'
    text: string
  } | null>(null)
  const [activePanel, setActivePanel] = useState<ActivityPanel>('workflow')
  const [themePreset, setThemePreset] = useState<ThemePresetId>(DEFAULT_THEME_PRESET)
  const [accentColor, setAccentColor] = useState<string | null>(null)
  const [iconTheme, setIconTheme] = useState<IconTheme>('mono')
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH)
  const [sidebarResizing, setSidebarResizing] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [flowBindings, setFlowBindings] = useState<Map<string, FlowFileBinding>>(new Map())
  const [flowFocus, setFlowFocus] = useState<FlowFocus | null>(null)
  const [bottomPanel, setBottomPanel] = useState<{
    collapsed: boolean
    tab: BottomPanelTab
    height: number
  }>({ collapsed: true, tab: 'terminal', height: 220 })
  const bottomPanelLoadedRef = useRef(false)
  const [terminalFocusRequest, setTerminalFocusRequest] = useState(0)
  const [explorerSections, setExplorerSections] = useState<Record<ExplorerSection, boolean>>({
    files: false,
    bookmarks: false,
    outline: true,
    timeline: true,
  })
  const [searchFocusTick, setSearchFocusTick] = useState(0)
  const [searchClearTick, setSearchClearTick] = useState(0)
  const [jumpRequest, setJumpRequest] = useState<{
    line: number
    column?: number
    path?: string
    token: number
  } | null>(null)
  const [locationDialog, setLocationDialog] = useState<{
    result: SymbolSearchResult
    kind: SymbolLocationKind
  } | null>(null)
  const themeLoadedRef = useRef(false)
  const themePresetRef = useRef<ThemePresetId>(DEFAULT_THEME_PRESET)
  const skipThemeTransitionRef = useRef(true)
  const themeTransitionTimerRef = useRef<number | null>(null)
  const theme = getThemePreset(themePreset).mode

  const { visibleNodes, rootLoading, toggleDir, refreshDir, refresh, revealDir, error: treeError } = useFileTree(
    workspace?.id ?? null,
    workspace?.path ?? null,
  )

  const editor = useEditorTabs()
  const {
    items: bookmarkItems,
    loading: bookmarksLoading,
    has: isBookmarked,
    add: addBookmark,
    remove: removeBookmark,
    refresh: refreshBookmarks,
  } = useBookmarks(workspace?.path ?? null)
  const bookmarkedPaths = useMemo(
    () => new Set(bookmarkItems.map((item) => item.path)),
    [bookmarkItems],
  )
  const applyRemoteContent = editor.applyRemoteContent
  const flowList = useWorkflowList(workspace?.path ?? null)
  const { undoLatest } = useUndo()

  useEffect(() => {
    setActiveSelection((prev) =>
      prev && prev.path === editor.activeTab?.path ? prev : null,
    )
  }, [editor.activeTab?.path])

  const aiActiveFile = useMemo(() => {
    const tab = editor.activeTab
    if (!tab || tab.kind !== 'file' || tab.previewType !== 'none') return null
    const selection =
      activeSelection && activeSelection.path === tab.path ? activeSelection : null
    return {
      path: tab.path,
      name: tab.name,
      content: tab.content,
      selection: selection
        ? {
            startLine: selection.startLine,
            endLine: selection.endLine,
            text: selection.text,
          }
        : null,
    }
  }, [editor.activeTab, activeSelection])

  useEffect(() => {
    setBridgeReady(getLeazy() !== null)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
        e.preventDefault()
        setPaletteOpen(true)
      }
      if (mod && e.code === 'Backquote') {
        e.preventDefault()
        setBottomPanel((prev) => ({ ...prev, collapsed: !prev.collapsed }))
      }
      if (mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
        const target = e.target instanceof HTMLElement ? e.target : null
        // 编辑器、输入框和终端各有自己的撤销/输入语义，不能抢占。
        if (target?.closest('.monaco-editor, input, textarea, select, [contenteditable="true"]')) return
        if (paletteOpen || showSettings) return
        e.preventDefault()
        void undoLatest()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [paletteOpen, showSettings, undoLatest])

  useEffect(() => {
    const preset = getThemePreset(themePreset)
    const root = document.documentElement
    const animate = !skipThemeTransitionRef.current
    skipThemeTransitionRef.current = false
    themePresetRef.current = preset.id
    if (animate) {
      // 先让过渡规则参与计算，再切换颜色类，避免首帧直接跳变。
      root.classList.add('theme-switching')
      void root.offsetWidth
    }
    root.classList.toggle('light', preset.mode === 'light')
    root.classList.toggle('dark', preset.mode === 'dark')
    root.dataset.themePreset = preset.id
    // 自定义强调色以行内变量覆盖预设，null 时回到预设色。
    applyAccentColor(accentColor, preset.mode)
    if (animate) {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current)
      }
      themeTransitionTimerRef.current = window.setTimeout(() => {
        root.classList.remove('theme-switching')
        themeTransitionTimerRef.current = null
      }, 180)
    }
    if (!themeLoadedRef.current) return
    const leazy = getLeazy()
    if (leazy) {
      void leazy.settings.set({ key: 'ui.themePreset', value: preset.id })
      void leazy.settings.set({ key: 'ui.theme', value: preset.mode })
    }
  }, [themePreset, accentColor])

  useEffect(
    () => () => {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current)
      }
      document.documentElement.classList.remove('theme-switching')
    },
    [],
  )

  useEffect(() => {
    document.documentElement.dataset.iconTheme = iconTheme
    if (!themeLoadedRef.current) return
    const leazy = getLeazy()
    if (leazy) void leazy.settings.set({ key: 'ui.iconTheme', value: iconTheme })
  }, [iconTheme])

  useEffect(() => {
    if (!themeLoadedRef.current) return
    const leazy = getLeazy()
    if (!leazy) return
    // 取色器拖动会连续触发变化，写入防抖到停止后一次。
    const timer = window.setTimeout(() => {
      void leazy.settings.set({ key: 'ui.accentColor', value: accentColor ?? '' })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [accentColor])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) {
      themeLoadedRef.current = true
      return
    }
    void leazy.settings.all().then((res) => {
      if (res.ok) {
        const savedPreset = res.data['ui.themePreset']
        const saved = isThemePresetId(savedPreset)
          ? savedPreset
          : res.data['ui.theme'] === 'light'
            ? 'warm-light'
            : null
        if (saved && saved !== themePresetRef.current) {
          // 恢复持久化主题属于启动初始化，不播放过渡。
          skipThemeTransitionRef.current = true
          setThemePreset(saved)
        }
        setAccentColor(normalizeAccentHex(res.data['ui.accentColor']))
        setIconTheme(normalizeIconTheme(res.data['ui.iconTheme']))
        const savedWidth = Number(res.data['ui.sidebarWidth'])
        if (Number.isFinite(savedWidth) && savedWidth > 0) {
          setSidebarWidth(clampSidebarWidth(savedWidth))
        }
      }
      themeLoadedRef.current = true
    })
  }, [])

  useEffect(() => {
    if (treeError) setError(treeError)
  }, [treeError])

  // 底部面板偏好持久化（Prisma settings，不存 localStorage）
  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) {
      bottomPanelLoadedRef.current = true
      return
    }
    void leazy.settings.get({ key: 'ui.bottomPanel' }).then((res) => {
      if (res.ok && res.data) {
        try {
          const parsed = JSON.parse(res.data) as {
            collapsed?: unknown
            tab?: unknown
            height?: unknown
          }
          setBottomPanel((prev) => ({
            collapsed:
              typeof parsed.collapsed === 'boolean' ? parsed.collapsed : prev.collapsed,
            tab:
              parsed.tab === 'terminal' || parsed.tab === 'debug' || parsed.tab === 'problems'
                ? parsed.tab
                : prev.tab,
            height:
              typeof parsed.height === 'number' && Number.isFinite(parsed.height)
                ? Math.min(Math.max(parsed.height, 120), 600)
                : prev.height,
          }))
        } catch {
          // 忽略损坏的偏好
        }
      }
      bottomPanelLoadedRef.current = true
    })
  }, [])

  useEffect(() => {
    if (!bottomPanelLoadedRef.current) return
    const leazy = getLeazy()
    if (leazy) {
      void leazy.settings.set({
        key: 'ui.bottomPanel',
        value: JSON.stringify(bottomPanel),
      })
    }
  }, [bottomPanel])

  const persistSidebarWidth = useCallback((width: number) => {
    const leazy = getLeazy()
    if (leazy) void leazy.settings.set({ key: 'ui.sidebarWidth', value: String(width) })
  }, [])

  const startSidebarResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      const element = e.currentTarget
      try {
        element.setPointerCapture(e.pointerId)
      } catch {
        // 某些环境不支持指针捕获，窗口监听仍然可用
      }
      const startX = e.clientX
      const startWidth = sidebarWidth
      setSidebarResizing(true)
      document.body.classList.add('resizing-x')
      const move = (ev: PointerEvent) => {
        setSidebarWidth(clampSidebarWidth(startWidth + ev.clientX - startX))
      }
      const end = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
        document.body.classList.remove('resizing-x')
        setSidebarResizing(false)
        const final = clampSidebarWidth(startWidth + ev.clientX - startX)
        setSidebarWidth(final)
        persistSidebarWidth(final)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
    },
    [sidebarWidth, persistSidebarWidth],
  )

  const handleSidebarResizeKey = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      const step = (e.key === 'ArrowRight' ? 16 : -16) * (e.shiftKey ? 4 : 1)
      const next = clampSidebarWidth(sidebarWidth + step)
      setSidebarWidth(next)
      persistSidebarWidth(next)
    },
    [sidebarWidth, persistSidebarWidth],
  )

  const resetSidebarWidth = useCallback(() => {
    setSidebarWidth(SIDEBAR_DEFAULT_WIDTH)
    persistSidebarWidth(SIDEBAR_DEFAULT_WIDTH)
  }, [persistSidebarWidth])

  const openWorkspaceDirect = useCallback(async (path: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus({ key: 'appShell.openingWorkspace' })
    const res = await leazy.workspace.open({ path })
    if (!res.ok) {
      setError(res.error.message)
      setStatus({ key: 'appShell.openFailed' })
      return
    }
    if (!res.data) {
      setStatus({ key: 'appShell.cancelled' })
      return
    }
    setWorkspace(res.data)
    setSelectedPath(null)
    setActivePanel('workflow')
    setStatus({ key: 'appShell.workspaceOpened', params: { name: res.data.name } })
  }, [])

  // 新窗口通过 ?workspace= 指定初始工作区，启动后只打开一次。
  const pendingInitialWorkspaceRef = useRef<string | null>(
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('workspace'),
  )

  useEffect(() => {
    const initialPath = pendingInitialWorkspaceRef.current
    if (!initialPath) return
    pendingInitialWorkspaceRef.current = null
    try {
      window.history.replaceState(null, '', window.location.pathname)
    } catch {
      // file:// 下个别环境禁止改写历史；本次打开不受影响
    }
    void openWorkspaceDirect(initialPath)
  }, [openWorkspaceDirect])

  const handleOpenWorkspace = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus({ key: 'appShell.choosingWorkspace' })
    const res = await leazy.workspace.pick()
    if (!res.ok) {
      setError(res.error.message)
      setStatus({ key: 'appShell.openFailed' })
      return
    }
    if (!res.data) {
      setStatus({ key: 'appShell.cancelled' })
      return
    }
    // 空窗口没有可保留的内容，直接在当前窗口打开。
    if (!workspace) {
      await openWorkspaceDirect(res.data)
      return
    }
    setStatus({ key: 'appShell.statusReady' })
    setPendingWorkspace({ path: res.data, name: pathName(res.data) })
  }, [workspace, openWorkspaceDirect])

  const handleOpenWorkspaceInNewWindow = useCallback(async (path: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus({ key: 'appShell.openingInNewWindow' })
    const res = await leazy.workspace.openInNewWindow({ path })
    if (!res.ok) {
      setError(res.error.message)
      setStatus({ key: 'appShell.openFailed' })
      return
    }
    setStatus({ key: 'appShell.openedInNewWindow' })
  }, [])

  const handleOpenFile = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus({ key: 'appShell.openingFile' })
    const res = await leazy.workspace.openFile()
    if (!res.ok) {
      setError(res.error.message)
      setStatus({ key: 'appShell.openFailed' })
      return
    }
    if (!res.data) {
      setStatus({ key: 'appShell.cancelled' })
      return
    }
    const filePath = res.data
    const entry: DirEntry = {
      name: filePath.split(/[/\\]/).pop() ?? filePath,
      path: filePath,
      type: 'file',
      size: 0,
      mtime: Date.now(),
      hidden: false,
    }
    await editor.openFile(entry)
    setSelectedPath(filePath)
    setStatus({ key: 'appShell.fileOpened', params: { name: entry.name } })
  }, [editor])

  const handleCloseWorkspace = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy || !workspace) return
    await leazy.workspace.close({ id: workspace.id })
    setWorkspace(null)
    setSelectedPath(null)
    setStatus({ key: 'appShell.statusReady' })
  }, [workspace])

  const handleSelectFile = useCallback((entry: DirEntry) => {
    setSelectedPath(entry.path)
    void editor.openFile(entry)
    setStatus({ key: 'appShell.openedItem', params: { name: entry.name } })
    const leazy = getLeazy()
    if (leazy) void leazy.history.addFile({ path: entry.path, workspaceId: workspace?.id })
  }, [editor, workspace])

  const toggleExplorerSection = useCallback((section: ExplorerSection) => {
    setExplorerSections((prev) => ({ ...prev, [section]: !prev[section] }))
  }, [])

  const focusExplorerSection = useCallback((section: ExplorerSection) => {
    setActivePanel('explorer')
    setExplorerSections((prev) => ({ ...prev, [section]: false }))
    window.requestAnimationFrame(() => {
      document
        .getElementById(`sidebar-group-${section}`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  }, [])

  const handleActivityChange = useCallback((panel: ActivityPanel) => {
    setActivePanel(panel)
    if (panel === 'search') setSearchFocusTick((tick) => tick + 1)
  }, [])

  const openPathInEditor = useCallback(
    (path: string) => {
      const entry: DirEntry = {
        name: path.split(/[/\\]/).pop() ?? path,
        path,
        type: 'file',
        size: 0,
        mtime: Date.now(),
        hidden: false,
      }
      handleSelectFile(entry)
      setActivePanel('explorer')
    },
    [handleSelectFile],
  )

  const handleToggleBookmark = useCallback(
    async (entries: DirEntry[]) => {
      if (entries.length === 0) return
      const allMarked = entries.every((entry) => isBookmarked(entry.path))
      let failure: string | null = null
      for (const entry of entries) {
        const err = allMarked
          ? await removeBookmark(entry.path)
          : await addBookmark(entry.path, entry.name)
        if (err && !failure) failure = err
      }
      if (failure) {
        setError(failure)
        setStatus({ key: 'appShell.bookmarkFailed' })
        return
      }
      setExplorerSections((prev) => (prev.bookmarks ? { ...prev, bookmarks: false } : prev))
      setStatus(
        allMarked
          ? { key: 'appShell.bookmarksRemoved', params: { count: entries.length } }
          : { key: 'appShell.bookmarksAdded', params: { count: entries.length } },
      )
    },
    [isBookmarked, addBookmark, removeBookmark],
  )

  const handleOpenBookmark = useCallback(
    async (item: BookmarkItem) => {
      setActivePanel('explorer')
      if (item.kind === 'missing') {
        setError(t('appShell.bookmarkMissing', { path: item.path }))
        return
      }
      setExplorerSections((prev) => ({ ...prev, files: false }))
      if (item.kind === 'directory') {
        await revealDir(item.path)
        setSelectedPath(item.path)
      } else {
        openPathInEditor(item.path)
      }
      setStatus({ key: 'appShell.bookmarkSelected', params: { label: item.label } })
    },
    [openPathInEditor, revealDir, t],
  )

  const handleRemoveBookmark = useCallback(
    async (item: BookmarkItem) => {
      const err = await removeBookmark(item.path)
      if (err) setError(err)
      else setStatus({ key: 'appShell.bookmarkRemoved', params: { label: item.label } })
    },
    [removeBookmark],
  )

  const handleCompareFiles = useCallback(
    (left: DirEntry, right: DirEntry) => {
      editor.openDiff({
        leftPath: left.path,
        rightPath: right.path,
        leftName: left.name,
        rightName: right.name,
      })
      setStatus({ key: 'appShell.comparing', params: { left: left.name, right: right.name } })
    },
    [editor],
  )

  const handleJumpToLine = useCallback(
    (line: number) => {
      if (!editor.activeTab) return
      setJumpRequest({ line, path: editor.activeTab.path, token: Date.now() })
      setActivePanel('explorer')
    },
    [editor.activeTab],
  )

  const openLocation = useCallback(
    (location: FileLocation) => {
      openPathInEditor(location.path)
      setLocationDialog(null)
      if (location.line) {
        setJumpRequest({ line: location.line, column: location.column, path: location.path, token: Date.now() })
      }
    },
    [openPathInEditor],
  )

  const handleShowLocations = useCallback((result: SymbolSearchResult, kind: SymbolLocationKind) => {
    setLocationDialog({ result, kind })
  }, [])

  const handleSelectLocation = useCallback(
    (location: SymbolLocation) => {
      openLocation({ path: location.path, line: location.line, column: location.column })
    },
    [openLocation],
  )

  const handleApplyAiCode = useCallback(
    (code: string, language: string | null): string | null => {
      const tab = editor.activeTab
      if (!tab || tab.kind !== 'file' || tab.previewType !== 'none') {
        return t('appShell.applyNoFile')
      }
      if (tab.readOnly) return t('appShell.applyReadOnly')
      if (!code.trim()) return t('appShell.applyEmpty')
      const selection =
        activeSelection && activeSelection.path === tab.path ? activeSelection : null
      const original = selection ? selection.text : tab.content
      if (!original.trim()) return t('appShell.applyNoContent')
      setPendingAiApply({
        path: tab.path,
        fileName: tab.name,
        language: language || tab.language,
        original,
        proposed: code,
        mode: selection ? 'selection' : 'all',
      })
      return null
    },
    [editor.activeTab, activeSelection, t],
  )

  const acceptAiApply = useCallback(() => {
    const pending = pendingAiApply
    if (!pending) return
    if (editor.activeTab?.path !== pending.path) {
      setError(t('appShell.applyFileChanged'))
      setPendingAiApply(null)
      return
    }
    setEditorApplyRequest({
      token: Date.now(),
      path: pending.path,
      mode: pending.mode,
      text: pending.proposed,
    })
    setPendingAiApply(null)
  }, [pendingAiApply, editor.activeTab, t])

  const openFolderTab = useCallback(
    (entry: DirEntry) => {
      editor.openFolder({ path: entry.path, name: entry.name })
    },
    [editor.openFolder],
  )

  const openWorkflowTab = useCallback(
    (item: SubWorkspace) => {
      editor.openWorkflow({
        path: item.workflowFile,
        name: item.name,
        subWorkspacePath: item.path,
        graph: item.graph,
        hasWorkflowFile: item.hasWorkflowFile,
      })
    },
    [editor.openWorkflow],
  )

  const handleCreateWorkflow = useCallback(async () => {
    const sub = await flowList.createWorkflow()
    if (!sub) return
    editor.openWorkflow({
      path: sub.workflowFile,
      name: sub.name,
      subWorkspacePath: sub.path,
      graph: sub.graph,
      hasWorkflowFile: sub.hasWorkflowFile,
    })
  }, [flowList.createWorkflow, editor.openWorkflow])

  const handleCloseTab = useCallback(
    (id: string) => {
      const tab = editor.tabs.find((t) => t.id === id)
      if (
        tab?.kind === 'workflow' &&
        tab.dirty &&
        !window.confirm(t('appShell.confirmCloseFlow'))
      ) {
        return
      }
      editor.closeTab(id)
    },
    [editor.tabs, editor.closeTab, t],
  )

  useEffect(() => {
    if (!workspace) {
      registerWorkspaceFiles([])
      setWorkspaceFiles([])
      return
    }
    const leazy = getLeazy()
    if (!leazy) return
    let cancelled = false
    const collected: string[] = []
    setWorkspaceFiles([])
    const SKIP = new Set([
      'node_modules',
      '.git',
      'dist',
      'out',
      'build',
      '.next',
      'dist-electron',
      'coverage',
    ])
    const MAX_FILES = 800
    const MAX_DEPTH = 4

    const walk = async (dir: string, prefix: string, depth: number): Promise<void> => {
      if (cancelled || depth > MAX_DEPTH || collected.length >= MAX_FILES) return
      const res = await leazy.fs.listDir({ path: dir })
      if (!res.ok) return
      for (const entry of res.data) {
        if (cancelled || collected.length >= MAX_FILES) return
        if (entry.name.startsWith('.') || SKIP.has(entry.name)) continue
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.type === 'directory') {
          await walk(entry.path, rel, depth + 1)
        } else {
          collected.push(rel)
        }
      }
    }

    void walk(workspace.path, '', 0).then(() => {
      if (!cancelled) {
        registerWorkspaceFiles(collected)
        setWorkspaceFiles(collected)
      }
    })
    return () => {
      cancelled = true
    }
  }, [workspace])

  // 扫描各子工作区的 workflow.json，建立「文件 → 流程节点」归属映射
  useEffect(() => {
    if (!workspace) {
      setFlowBindings(new Map())
      return
    }
    const leazy = getLeazy()
    if (!leazy) return
    let cancelled = false
    void (async () => {
      const res = await leazy.fs.listDir({ path: workspace.path })
      if (!res.ok || cancelled) return
      const map = new Map<string, FlowFileBinding>()
      for (const dir of res.data) {
        if (
          dir.type !== 'directory' ||
          dir.name.startsWith('.') ||
          dir.name === 'node_modules'
        ) {
          continue
        }
        const wfRes = await leazy.fs.readText({
          path: `${dir.path}/${WORKFLOW_FILENAME}`,
        })
        if (!wfRes.ok || cancelled) continue
        const graph = parseGraphOrNull(wfRes.data.content)
        if (!graph) continue
        for (const node of graph.nodes) {
          if (node.action?.kind !== 'open-file' || !node.action.target) continue
          const isAbsolute = /^[a-zA-Z]:[\\/]|^\//.test(node.action.target)
          const absPath = isAbsolute
            ? node.action.target
            : `${dir.path}/${node.action.target.replace(/^\.\//, '')}`
          map.set(normalizePathKey(absPath), {
            subWorkspacePath: dir.path,
            subWorkspaceName: dir.name,
            nodeId: node.id,
            nodeLabel: node.label,
          })
        }
      }
      if (!cancelled) setFlowBindings(map)
    })()
    return () => {
      cancelled = true
    }
  }, [workspace])

  const tabFlowLabels = useMemo(() => {
    const labels: Record<string, string> = {}
    for (const tab of editor.tabs) {
      if (tab.kind !== 'file') continue
      const binding = flowBindings.get(normalizePathKey(tab.path))
      if (binding) labels[tab.id] = `${binding.subWorkspaceName} / ${binding.nodeLabel}`
    }
    return labels
  }, [editor.tabs, flowBindings])

  const handleRefresh = useCallback(() => {
    void refresh()
    setStatus({ key: 'appShell.refreshed' })
  }, [refresh])

  const handleNewFile = useCallback(async () => {
    if (!workspace) return
    const name = prompt(t('appShell.promptFileName'))
    if (!name?.trim()) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.createFile({ dir: workspace.path, name: name.trim() })
    if (!res.ok) setError(res.error.message)
    else await refresh()
  }, [workspace, refresh, t])

  const handleNewDir = useCallback(async () => {
    if (!workspace) return
    const name = prompt(t('appShell.promptFolderName'))
    if (!name?.trim()) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.createDir({ dir: workspace.path, name: name.trim() })
    if (!res.ok) setError(res.error.message)
    else await refresh()
  }, [workspace, refresh, t])

  const saveActiveWithSync = useCallback(async () => {
    const tab = editor.activeTab
    const saved = await editor.saveActive()
    if (!saved) return false
    if (tab?.kind === 'file') publishDocNow(tab.path, tab.content, false)
    return true
  }, [editor])

  const handleEditorContentChange = useCallback(
    (id: string, content: string) => {
      const tab = editor.tabs.find((t) => t.id === id)
      // 远程同步写入 Monaco 时也会触发 onChange，内容相同则不再广播，避免回声。
      if (tab && tab.content === content) return
      editor.updateContent(id, content)
      if (tab?.kind === 'file') publishDoc(tab.path, content, true)
    },
    [editor],
  )

  const handleExportDiagnostics = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus({ key: 'appShell.exportingDiagnostics' })
    const res = await leazy.diagnostics.export()
    if (!res.ok) {
      setError(t('appShell.exportDiagnosticsFailed', { error: res.error.message }))
      setStatus({ key: 'appShell.exportFailed' })
      return
    }
    if (!res.data) {
      setStatus({ key: 'appShell.exportCancelled' })
      return
    }
    setStatus({ key: 'appShell.diagnosticsExported', params: { path: res.data } })
  }, [t])

  const handleCommand = useCallback((cmd: AppCommand) => {
    switch (cmd) {
      case 'open-workspace': void handleOpenWorkspace(); break
      case 'open-file': void handleOpenFile(); break
      case 'new-file': void handleNewFile(); break
      case 'new-folder': void handleNewDir(); break
      case 'save': void saveActiveWithSync().then((ok) => { if (!ok) setError(t('appShell.saveFailed')) }); break
      case 'save-all': void editor.saveAll().then((ok) => {
        if (!ok) {
          setError(t('appShell.saveAllPartialFailed'))
          return
        }
        for (const tab of editor.tabs) {
          if (tab.kind === 'file') publishDocNow(tab.path, tab.content, false)
        }
      }); break
      case 'close-tab': editor.closeActive(); break
      case 'next-tab': editor.nextTab(); break
      case 'prev-tab': editor.prevTab(); break
      case 'refresh': handleRefresh(); break
      case 'find-in-files': handleActivityChange('search'); break
      case 'toggle-theme': setThemePreset((prev) => toggleThemePreset(prev)); break
      case 'open-settings': setShowSettings(true); break
      case 'open-history': editor.openHistory(); break
      case 'export-diagnostics': void handleExportDiagnostics(); break
    }
  }, [handleOpenWorkspace, handleOpenFile, handleNewFile, handleNewDir, handleRefresh, handleActivityChange, editor, saveActiveWithSync, handleExportDiagnostics, t])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    const unsub = leazy.events.onCommand((payload: { command: AppCommand }) => {
      handleCommand(payload.command)
    })
    return unsub
  }, [handleCommand])

  const paletteCommands = useMemo<PaletteCommand[]>(
    () => [
      { id: 'open-workspace', category: t('appShell.paletteCategoryFile'), label: t('titleBar.openWorkspace'), shortcut: 'Ctrl+O', run: () => handleCommand('open-workspace') },
      { id: 'open-file', category: t('appShell.paletteCategoryFile'), label: t('titleBar.openFile'), shortcut: 'Ctrl+Shift+O', run: () => handleCommand('open-file') },
      { id: 'new-file', category: t('appShell.paletteCategoryFile'), label: t('titleBar.newFile'), shortcut: 'Ctrl+N', run: () => handleCommand('new-file') },
      { id: 'new-folder', category: t('appShell.paletteCategoryFile'), label: t('titleBar.newFolder'), shortcut: 'Ctrl+Shift+N', run: () => handleCommand('new-folder') },
      { id: 'new-workflow', category: t('appShell.paletteCategoryFile'), label: t('workflow.create'), run: () => void handleCreateWorkflow() },
      { id: 'save', category: t('appShell.paletteCategoryFile'), label: t('titleBar.save'), shortcut: 'Ctrl+S', run: () => handleCommand('save') },
      { id: 'save-all', category: t('appShell.paletteCategoryFile'), label: t('titleBar.saveAll'), shortcut: 'Ctrl+Shift+S', run: () => handleCommand('save-all') },
      { id: 'close-tab', category: t('appShell.paletteCategoryFile'), label: t('appShell.closeCurrentTab'), shortcut: 'Ctrl+W', run: () => handleCommand('close-tab') },
      { id: 'panel-explorer', category: t('appShell.paletteCategoryView'), label: t('appShell.showExplorer'), run: () => handleActivityChange('explorer') },
      { id: 'panel-search', category: t('appShell.paletteCategoryView'), label: t('appShell.showSearch'), run: () => handleActivityChange('search') },
      { id: 'panel-workflow', category: t('appShell.paletteCategoryView'), label: t('appShell.showWorkflow'), run: () => handleActivityChange('workflow') },
      { id: 'panel-outline', category: t('appShell.paletteCategoryView'), label: t('appShell.showOutline'), run: () => focusExplorerSection('outline') },
      { id: 'panel-timeline', category: t('appShell.paletteCategoryView'), label: t('appShell.showTimeline'), run: () => focusExplorerSection('timeline') },
      { id: 'open-history', category: t('appShell.paletteCategoryView'), label: t('titleBar.openHistory'), run: () => editor.openHistory() },
      { id: 'panel-git', category: t('appShell.paletteCategoryView'), label: t('appShell.showGit'), run: () => handleActivityChange('git') },
      { id: 'toggle-bottom-panel', category: t('appShell.paletteCategoryView'), label: t('appShell.toggleBottomPanel'), shortcut: 'Ctrl+`', run: () => setBottomPanel((prev) => ({ ...prev, collapsed: !prev.collapsed })) },
      { id: 'bottom-terminal', category: t('appShell.paletteCategoryView'), label: t('appShell.bottomTerminal'), run: () => { setTerminalFocusRequest((n) => n + 1); setBottomPanel((prev) => ({ ...prev, tab: 'terminal', collapsed: false })) } },
      { id: 'bottom-debug', category: t('appShell.paletteCategoryView'), label: t('appShell.bottomDebug'), run: () => setBottomPanel((prev) => ({ ...prev, tab: 'debug', collapsed: false })) },
      { id: 'bottom-problems', category: t('appShell.paletteCategoryView'), label: t('appShell.bottomProblems'), run: () => setBottomPanel((prev) => ({ ...prev, tab: 'problems', collapsed: false })) },
      { id: 'refresh', category: t('appShell.paletteCategoryView'), label: t('appShell.refreshTree'), shortcut: 'Ctrl+R', run: () => handleCommand('refresh') },
      { id: 'toggle-theme', category: t('appShell.paletteCategoryView'), label: t('titleBar.toggleTheme'), shortcut: 'Ctrl+Shift+T', run: () => handleCommand('toggle-theme') },
      ...THEME_PRESETS.map((preset) => ({
        id: `theme-${preset.id}`,
        category: t('appShell.paletteCategoryTheme'),
        label: t(themeLabelKey(preset.id)),
        run: () => setThemePreset(preset.id),
      })),
      { id: 'settings', category: t('appShell.paletteCategoryView'), label: t('appShell.openSettings'), run: () => handleCommand('open-settings') },
      { id: 'export-diagnostics', category: t('appShell.paletteCategoryHelp'), label: t('appShell.exportDiagnostics'), run: () => void handleExportDiagnostics() },
      { id: 'ai-chat', category: t('appShell.paletteCategoryAi'), label: t('appShell.openAiChat'), run: () => setShowAi(true) },
      { id: 'api-key', category: t('appShell.paletteCategorySettings'), label: t('appShell.configureApiKey'), run: () => setShowApiKey(true) },
      { id: 'find', category: t('appShell.paletteCategoryEdit'), label: t('appShell.findInFiles'), shortcut: 'Ctrl+F', run: () => handleCommand('find-in-files') },
      { id: 'next-tab', category: t('appShell.paletteCategoryTabs'), label: t('titleBar.nextTab'), shortcut: 'Ctrl+Tab', run: () => handleCommand('next-tab') },
      { id: 'prev-tab', category: t('appShell.paletteCategoryTabs'), label: t('titleBar.prevTab'), shortcut: 'Ctrl+Shift+Tab', run: () => handleCommand('prev-tab') },
    ],
    [handleCommand, handleActivityChange, handleCreateWorkflow, focusExplorerSection, editor.openHistory, handleExportDiagnostics, t],
  )

  const handlePopoutPanel = useCallback((type: PanelType) => {
    const leazy = getLeazy()
    if (!leazy) return
    const base = {
      workspacePath: workspace?.path,
      workspaceName: workspace?.name,
    }
    if (type === 'editor' || type === 'outline') {
      if (!editor.activeTab) return
      void leazy.panel.create({
        ...base,
        type,
        filePath: editor.activeTab.path,
        fileName: editor.activeTab.name,
      })
    } else {
      void leazy.panel.create({ ...base, type })
    }
  }, [workspace, editor.activeTab])

  const searchDetach = useDetachDrag(() => handlePopoutPanel('search'))
  const workflowDetach = useDetachDrag(() => handlePopoutPanel('workflow'))

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    return leazy.events.onDocUpdated((snapshot) => {
      applyRemoteContent(snapshot.path, snapshot.content, snapshot.dirty)
    })
  }, [applyRemoteContent])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    return leazy.events.onPanelMerge((config: PanelConfig) => {
      if (config.filePath && (config.type === 'editor' || config.type === 'outline')) {
        const entry: DirEntry = {
          name: config.fileName ?? pathName(config.filePath),
          path: config.filePath,
          type: 'file',
          size: 0,
          mtime: Date.now(),
          hidden: false,
        }
        handleSelectFile(entry)
        if (config.type === 'editor') {
          // 显式合并时以面板内容为准，覆盖主窗口同文件的旧版本
          const path = config.filePath
          void leazy.doc.get({ path }).then((res) => {
            if (res.ok && res.data) {
              editor.replaceContent(path, res.data.content, res.data.dirty)
            }
          })
        }
      }
      if (config.type === 'outline') focusExplorerSection('outline')
      else if (config.type === 'timeline') focusExplorerSection('timeline')
      else if (config.type === 'search') setActivePanel('search')
      else if (config.type === 'workflow') setActivePanel('workflow')
      else setActivePanel('explorer')
    })
  }, [handleSelectFile, focusExplorerSection, editor.replaceContent])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    const unsub = leazy.events.onPanelOpenInMain((location: FileLocation) => {
      openPathInEditor(location.path)
      if (location.line) {
        setJumpRequest({ line: location.line, column: location.column, path: location.path, token: Date.now() })
      }
    })
    return unsub
  }, [openPathInEditor])

  const handleOpenWorkspaceByPath = useCallback(async (path: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.workspace.inspect({ path })
    if (!res.ok) {
      setError(res.error.message)
      return
    }
    if (res.data.type === 'directory') {
      if (!workspace) {
        await openWorkspaceDirect(res.data.path)
      } else {
        setPendingWorkspace({ path: res.data.path, name: res.data.name })
      }
    } else {
      const entry: DirEntry = {
        name: res.data.name,
        path: res.data.path,
        type: res.data.type,
        size: 0,
        mtime: Date.now(),
        hidden: res.data.name.startsWith('.'),
      }
      handleSelectFile(entry)
      setActivePanel('explorer')
    }
  }, [handleSelectFile, workspace, openWorkspaceDirect])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    const unsub = leazy.events.onOpenPath((path: string) => {
      void handleOpenWorkspaceByPath(path)
    })
    return unsub
  }, [handleOpenWorkspaceByPath])

const activeTab = editor.activeTab

  return (
    <div className="flex h-screen flex-col">
      <TitleBar
        workspaceName={workspace?.name ?? null}
        bridgeReady={bridgeReady}
        theme={theme}
        themePreset={themePreset}
        onToggleTheme={() => setThemePreset((prev) => toggleThemePreset(prev))}
        onSelectThemePreset={setThemePreset}
        onOpenSettings={() => setShowSettings(true)}
        onOpenAi={() => setShowAi((prev) => !prev)}
        onOpenWorkspace={handleOpenWorkspace}
        onOpenFile={() => void handleOpenFile()}
        onCommand={handleCommand}
      />

      <div className="flex min-h-0 flex-1">
        <ActivityBar active={activePanel} onChange={handleActivityChange} />

        <aside
          className="flex min-h-0 shrink-0 flex-col overflow-hidden border-r border-line-subtle bg-bg-panel"
          style={{ width: sidebarWidth }}
        >
          {activePanel === 'explorer' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <SidebarGroup
                id="files"
                title={workspace ? workspace.name : t('sidebar.filesTitle')}
                icon="folder"
                collapsed={explorerSections.files}
                onToggle={() => toggleExplorerSection('files')}
                grow
                actions={
                  workspace ? (
                    <>
                      <button type="button" onClick={handleNewFile} title={t('sidebar.newFile')} className="icon-btn"><Icon name="file-plus" size={14} /></button>
                      <button type="button" onClick={handleNewDir} title={t('sidebar.newFolder')} className="icon-btn"><Icon name="folder-plus" size={14} /></button>
                      <button type="button" onClick={handleRefresh} title={t('sidebar.refresh')} className="icon-btn"><Icon name="refresh" size={14} /></button>
                      <button type="button" onClick={handleCloseWorkspace} title={t('sidebar.closeWorkspace')} className="icon-btn"><Icon name="x" size={14} /></button>
                    </>
                  ) : undefined
                }
              >
                {workspace ? (
                  <FileTree
                    nodes={visibleNodes}
                    loading={rootLoading}
                    activePath={selectedPath}
                    onSelectFile={handleSelectFile}
                    onToggleDir={toggleDir}
                    onRefreshDir={refreshDir}
                    onError={setError}
                    onOpenFolder={openFolderTab}
                    onCreateFile={handleNewFile}
                    rootPath={workspace.path}
                    bookmarkedPaths={bookmarkedPaths}
                    onToggleBookmark={handleToggleBookmark}
                    onCompareFiles={handleCompareFiles}
                  />
                ) : (
                  <p className="px-3 py-3 text-[11px] text-fg-muted">{t('sidebar.openWorkspaceHint')}</p>
                )}
              </SidebarGroup>

              <SidebarGroup
                id="bookmarks"
                title={t('sidebar.bookmarks')}
                icon="star"
                collapsed={explorerSections.bookmarks}
                onToggle={() => toggleExplorerSection('bookmarks')}
                maxHeight={180}
                actions={
                  <button type="button" onClick={() => void refreshBookmarks()} title={t('sidebar.refreshBookmarks')} className="icon-btn"><Icon name="refresh" size={14} /></button>
                }
              >
                {workspace ? (
                  <BookmarkPanel
                    items={bookmarkItems}
                    loading={bookmarksLoading}
                    activePath={selectedPath}
                    onOpen={(item) => void handleOpenBookmark(item)}
                    onRemove={(item) => void handleRemoveBookmark(item)}
                  />
                ) : (
                  <p className="px-3 py-3 text-[11px] text-fg-muted">{t('sidebar.noWorkspace')}</p>
                )}
              </SidebarGroup>

              <SidebarGroup
                id="outline"
                title={t('sidebar.outline')}
                icon="outline"
                collapsed={explorerSections.outline}
                onToggle={() => toggleExplorerSection('outline')}
                maxHeight={200}
                onDetach={() => handlePopoutPanel('outline')}
                actions={
                  <button type="button" onClick={() => handlePopoutPanel('outline')} title={t('sidebar.popout')} className="icon-btn"><Icon name="popout" size={14} /></button>
                }
              >
                {editor.activeTab ? (
                  <OutlinePanel
                    content={editor.activeTab.content}
                    language={editor.activeTab.language}
                    onJumpToLine={handleJumpToLine}
                  />
                ) : (
                  <p className="px-3 py-3 text-[11px] text-fg-muted">{t('sidebar.noFile')}</p>
                )}
              </SidebarGroup>

              <SidebarGroup
                id="timeline"
                title={t('sidebar.timeline')}
                icon="clock"
                collapsed={explorerSections.timeline}
                onToggle={() => toggleExplorerSection('timeline')}
                maxHeight={200}
                onDetach={() => handlePopoutPanel('timeline')}
                actions={
                  <button type="button" onClick={() => handlePopoutPanel('timeline')} title={t('sidebar.popout')} className="icon-btn"><Icon name="popout" size={14} /></button>
                }
              >
                <TimelinePanel
                  workspacePath={workspace?.path ?? null}
                  activeFilePath={selectedPath}
                  onJumpToLine={() => {}}
                  onOpenFile={openPathInEditor}
                />
              </SidebarGroup>
            </div>
          )}

          {activePanel === 'search' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line-subtle px-2.5">
                <span className="eyebrow flex-1 cursor-move select-none truncate" {...searchDetach} title={t('sidebar.detachHint')}>{t('sidebar.searchTitle')}</span>
                <button type="button" onClick={() => setSearchClearTick((tick) => tick + 1)} title={t('sidebar.clearSearch')} className="icon-btn"><Icon name="x" size={13} /></button>
                <button type="button" onClick={() => handlePopoutPanel('search')} title={t('sidebar.popout')} className="icon-btn"><Icon name="popout" size={13} /></button>
              </div>
              <div className="min-h-0 flex-1">
                <SearchPanel
                  compact
                  autoFocusToken={searchFocusTick}
                  clearToken={searchClearTick}
                  workspacePath={workspace?.path ?? null}
                  workspaceName={workspace?.name ?? null}
                  onOpenFile={(path, line) => {
                    openPathInEditor(path)
                    if (line) setJumpRequest({ line, path, token: Date.now() })
                  }}
                />
              </div>
            </div>
          )}

          {activePanel === 'workflow' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line-subtle px-2.5">
                <span className="eyebrow flex-1 cursor-move select-none truncate" {...workflowDetach} title={t('sidebar.detachHint')}>{t('sidebar.workflowTitle')}</span>
                <button type="button" onClick={() => void handleCreateWorkflow()} title={t('sidebar.newWorkflow')} className="btn btn-ghost h-6 gap-1 px-1.5 text-[11px]">
                  <Icon name="file-plus" size={12} />
                  {t('appShell.createShort')}
                </button>
                <button type="button" onClick={() => void flowList.refresh()} title={t('sidebar.refreshWorkflows')} className="icon-btn"><Icon name="refresh" size={13} /></button>
                <button type="button" onClick={() => handlePopoutPanel('workflow')} title={t('sidebar.popout')} className="icon-btn"><Icon name="popout" size={13} /></button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                <WorkflowSidebar
                  items={flowList.items}
                  loading={flowList.loading}
                  error={flowList.error}
                  activeWorkflowPath={activeTab?.kind === 'workflow' ? activeTab.path : null}
                  onSelect={openWorkflowTab}
                  onCreate={() => void handleCreateWorkflow()}
                  onRefresh={() => void flowList.refresh()}
                />
              </div>
            </div>
          )}

          {activePanel === 'git' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line-subtle px-2.5">
                <span className="eyebrow flex-1 truncate">{t('sidebar.sourceControl')}</span>
              </div>
              <div className="min-h-0 flex-1">
                <GitPanel workspacePath={workspace?.path ?? null} onOpenFile={openPathInEditor} />
              </div>
            </div>
          )}
        </aside>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('appShell.resizeSidebar')}
          aria-valuenow={sidebarWidth}
          aria-valuemin={SIDEBAR_MIN_WIDTH}
          aria-valuemax={SIDEBAR_MAX_WIDTH}
          tabIndex={0}
          title={t('appShell.resizeHint')}
          onPointerDown={startSidebarResize}
          onKeyDown={handleSidebarResizeKey}
          onDoubleClick={resetSidebarWidth}
          className="group relative z-10 -ml-[3px] w-[6px] shrink-0 cursor-col-resize touch-none select-none"
        >
          <span
            className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors duration-100 ${
              sidebarResizing ? 'bg-accent' : 'bg-transparent group-hover:bg-accent'
            }`}
          />
        </div>

        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-editor">
          {!bridgeReady ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <div className="max-w-sm rounded-xl border border-line-subtle bg-bg-panel p-6 text-center shadow-panel">
                <p className="text-[13px] font-medium text-fg">{t('appShell.bridgeMissingTitle')}</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-fg-muted">
                  {t('appShell.bridgeMissingHint')}
                </p>
                <code className="mt-3 inline-block rounded-md bg-bg-base px-2.5 py-1 font-mono text-[11px] text-accent">
                  npm run dev
                </code>
              </div>
            </div>
          ) : (
            <>
              <EditorTabs
                tabs={editor.tabs}
                activeId={editor.activeId}
                flowLabels={tabFlowLabels}
                onSelect={(id) => {
                  editor.setActiveId(id)
                  const tab = editor.tabs.find((t) => t.id === id)
                  if (tab?.kind === 'file') {
                    const binding = flowBindings.get(normalizePathKey(tab.path))
                    if (binding) {
                      const sw = flowList.items.find((w) => w.path === binding.subWorkspacePath)
                      if (sw) {
                        setFlowFocus({
                          subWorkspacePath: binding.subWorkspacePath,
                          nodeId: binding.nodeId,
                        })
                        editor.openWorkflow({
                          path: sw.workflowFile,
                          name: sw.name,
                          subWorkspacePath: sw.path,
                          graph: sw.graph,
                          hasWorkflowFile: sw.hasWorkflowFile,
                        })
                      }
                    }
                  }
                }}
                onClose={handleCloseTab}
                onReorder={editor.reorder}
                onTearOff={(id) => {
                  const tab = editor.tabs.find((t) => t.id === id)
                  if (!tab || tab.kind !== 'file') return
                  const leazy = getLeazy()
                  if (!leazy) return
                  void leazy.panel.create({
                    type: 'editor',
                    workspacePath: workspace?.path,
                    workspaceName: workspace?.name,
                    filePath: tab.path,
                    fileName: tab.name,
                  })
                  editor.closeTab(id)
                }}
                onPopout={
                  activeTab?.kind === 'file'
                    ? () => handlePopoutPanel('editor')
                    : undefined
                }
              />
              {activeTab && activeTab.kind !== 'history' && activeTab.kind !== 'diff' && (
                <Breadcrumbs
                  path={activeTab.path}
                  name={activeTab.name}
                  kind={
                    activeTab.kind === 'workflow'
                      ? 'workflow'
                      : activeTab.kind === 'folder'
                        ? 'folder'
                        : 'file'
                  }
                  workspacePath={workspace?.path ?? null}
                  workspaceName={workspace?.name ?? null}
                  onOpenFolder={(path, name) => editor.openFolder({ path, name })}
                />
              )}
              <div className="min-h-0 flex-1">
                {!activeTab ? (
                  <EmptyState
                    className="h-full"
                    message={t('appShell.selectFileStart')}
                    actionLabel={t('editor.openFile')}
                    onAction={() => void handleOpenFile()}
                    shortcut="Ctrl+Shift+O"
                  />
                ) : activeTab.kind === 'workflow' && activeTab.workflow ? (
                  <WorkflowTabView
                    tab={activeTab}
                    highlightNodeId={
                      flowFocus &&
                      activeTab.workflow &&
                      flowFocus.subWorkspacePath === activeTab.workflow.subWorkspacePath
                        ? flowFocus.nodeId
                        : null
                    }
                    onGraphChange={(graph) => {
                      editor.setWorkflowState(activeTab.id, { graph })
                    }}
                    onDirtyChange={(dirty) => {
                      editor.setTabDirty(activeTab.id, dirty)
                    }}
                    onSaved={(graph) => {
                      editor.setWorkflowState(activeTab.id, {
                        graph,
                        hasWorkflowFile: true,
                        dirty: false,
                      })
                      void flowList.refresh()
                    }}
                    onOpenJson={() => openPathInEditor(activeTab.path)}
                    onOpenFilePath={openPathInEditor}
                    onClose={() => editor.closeTab(activeTab.id)}
                  />
                ) : activeTab.kind === 'folder' ? (
                  <FolderView
                    path={activeTab.path}
                    name={activeTab.name}
                    onOpenFile={handleSelectFile}
                    onOpenFolder={openFolderTab}
                  />
                ) : activeTab.kind === 'history' ? (
                  <div className="flex h-full min-h-0 flex-col bg-bg-base">
                    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3.5">
                      <Icon name="history" size={14} className="text-fg-subtle" />
                      <span className="text-[13px] font-medium text-fg">{t('editor.historyTitle')}</span>
                    </div>
                    <div className="min-h-0 flex-1 overflow-auto">
                      <HistoryPanel
                        onOpenWorkspace={(path) => void handleOpenWorkspaceByPath(path)}
                        onOpenFile={openPathInEditor}
                      />
                    </div>
                  </div>
                ) : activeTab.kind === 'diff' && activeTab.diff ? (
                  <DiffView meta={activeTab.diff} themePreset={themePreset} />
                ) : (
                  <EditorPane
                    tab={activeTab}
                    onContentChange={handleEditorContentChange}
                    onSave={() => void saveActiveWithSync()}
                    themePreset={themePreset}
                    jumpRequest={jumpRequest}
                    workspacePath={workspace?.path ?? null}
                    onOpenLocation={openLocation}
                    onShowLocations={handleShowLocations}
                    onSelectionChange={setActiveSelection}
                    onConfigure={() => setShowApiKey(true)}
                    applyRequest={editorApplyRequest}
                  />
                )}
              </div>
            </>
          )}
          {error && <p className="px-3 py-1.5 text-[11px] text-danger">{error}</p>}

          <BottomPanel
            activeTab={bottomPanel.tab}
            onTabChange={(tab) => {
              if (tab === 'terminal') setTerminalFocusRequest((n) => n + 1)
              setBottomPanel((prev) => ({ ...prev, tab }))
            }}
            collapsed={bottomPanel.collapsed}
            onToggle={() =>
              setBottomPanel((prev) => ({ ...prev, collapsed: !prev.collapsed }))
            }
            height={bottomPanel.height}
            onResize={(height) => setBottomPanel((prev) => ({ ...prev, height }))}
          >
            {
              <div
                className={
                  bottomPanel.tab === 'terminal'
                    ? 'flex h-full min-h-0 flex-col'
                    : 'hidden'
                }
              >
                <TerminalPanel
                  workspacePath={workspace?.path ?? null}
                  themePreset={themePreset}
                  active={bottomPanel.tab === 'terminal'}
                  focusRequest={terminalFocusRequest}
                />
              </div>
            }
            {bottomPanel.tab === 'debug' && <DebugPanel />}
            {bottomPanel.tab === 'problems' && <ProblemsPanel />}
          </BottomPanel>

          {showSettings && (
            <SettingsPanel
              onClose={() => setShowSettings(false)}
              themePreset={themePreset}
              onThemePresetChange={setThemePreset}
              accentColor={accentColor}
              onAccentColorChange={setAccentColor}
              iconTheme={iconTheme}
              onIconThemeChange={setIconTheme}
              onOpenApiKey={() => {
                setShowSettings(false)
                setShowApiKey(true)
              }}
            />
          )}

          <CommandPalette
            open={paletteOpen}
            commands={paletteCommands}
            onClose={() => setPaletteOpen(false)}
          />

          <LocationListDialog
            result={locationDialog?.result ?? null}
            kind={locationDialog?.kind ?? 'reference'}
            workspacePath={workspace?.path ?? null}
            onClose={() => setLocationDialog(null)}
            onSelect={handleSelectLocation}
          />

          <ApiKeyDialog open={showApiKey} onClose={() => setShowApiKey(false)} />

          <AiApplyDialog
            open={Boolean(pendingAiApply)}
            fileName={pendingAiApply?.fileName ?? ''}
            language={pendingAiApply?.language ?? 'plaintext'}
            original={pendingAiApply?.original ?? ''}
            proposed={pendingAiApply?.proposed ?? ''}
            description={
              pendingAiApply?.mode === 'selection'
                ? t('appShell.aiApplySelection', {
                    count: pendingAiApply.original.split('\n').length,
                  })
                : t('appShell.aiApplyAll')
            }
            themePreset={themePreset}
            onAccept={acceptAiApply}
            onClose={() => setPendingAiApply(null)}
          />

          {pendingWorkspace && (
            <WorkspaceOpenDialog
              name={pendingWorkspace.name}
              path={pendingWorkspace.path}
              onCancel={() => {
                setPendingWorkspace(null)
                setStatus({ key: 'appShell.cancelled' })
              }}
              onOpenCurrent={() => {
                const target = pendingWorkspace
                setPendingWorkspace(null)
                void openWorkspaceDirect(target.path)
              }}
              onOpenNew={() => {
                const target = pendingWorkspace
                setPendingWorkspace(null)
                void handleOpenWorkspaceInNewWindow(target.path)
              }}
            />
          )}
        </main>

        {/* 停靠在主区域右侧，占用布局宽度，不遮挡编辑器和终端 */}
        <AiChatDialog
          open={showAi}
          workspace={workspace}
          activeFile={aiActiveFile}
          workspaceFiles={workspaceFiles}
          onApplyCode={handleApplyAiCode}
          onOpenFile={openPathInEditor}
          onClose={() => setShowAi(false)}
          onConfigure={() => {
            setShowAi(false)
            setShowApiKey(true)
          }}
        />
      </div>

      <StatusBar
        left={t(status.key, status.params)}
        right={editor.activeTab ? `${editor.activeTab.name}${editor.activeTab.dirty ? ' •' : ''}` : t('appShell.itemsCount', { count: visibleNodes.length })}
      />
    </div>
  )
}