'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import type { DirEntry, WorkspaceMeta, AppCommand, PanelType } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { registerWorkspaceFiles } from '@/lib/monaco-config'
import {
  DEFAULT_THEME_PRESET,
  THEME_PRESETS,
  getThemePreset,
  isThemePresetId,
  toggleThemePreset,
  type ThemePresetId,
} from '@/lib/theme-presets'
import { parseGraphOrNull, WORKFLOW_FILENAME, type SubWorkspace } from '@/lib/flowchart-types'
import { useFileTree } from '@/hooks/useFileTree'
import { useEditorTabs } from '@/hooks/useEditorTabs'
import { useWorkflowList } from '@/hooks/useWorkflowList'
import { FileTree } from './FileTree'
import { EditorTabs } from './EditorTabs'
import { StatusBar } from './StatusBar'
import { SettingsPanel } from './SettingsPanel'
import { ActivityBar, type ActivityPanel } from './ActivityBar'
import { OutlinePanel } from './OutlinePanel'
import { TimelinePanel } from './TimelinePanel'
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

import { DebugPanel } from './DebugPanel'
import { ProblemsPanel } from './ProblemsPanel'
import { Icon } from './Icon'

const EditorPane = dynamic(() => import('./EditorPane').then((m) => m.EditorPane), { ssr: false })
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

type ExplorerSection = 'files' | 'outline' | 'timeline'

export function AppShell() {
  const [bridgeReady, setBridgeReady] = useState(false)
  const [workspace, setWorkspace] = useState<WorkspaceMeta | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [status, setStatus] = useState('就绪')
  const [error, setError] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [activePanel, setActivePanel] = useState<ActivityPanel>('workflow')
  const [themePreset, setThemePreset] = useState<ThemePresetId>(DEFAULT_THEME_PRESET)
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
    outline: true,
    timeline: true,
  })
  const [searchFocusTick, setSearchFocusTick] = useState(0)
  const [searchClearTick, setSearchClearTick] = useState(0)
  const [jumpRequest, setJumpRequest] = useState<{ line: number; token: number } | null>(null)
  const themeLoadedRef = useRef(false)
  const theme = getThemePreset(themePreset).mode

  const { visibleNodes, toggleDir, refreshDir, refresh, error: treeError } = useFileTree(
    workspace?.id ?? null,
    workspace?.path ?? null,
  )

  const editor = useEditorTabs()
  const flowList = useWorkflowList(workspace?.path ?? null)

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
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useEffect(() => {
    const preset = getThemePreset(themePreset)
    document.documentElement.classList.toggle('light', preset.mode === 'light')
    document.documentElement.classList.toggle('dark', preset.mode === 'dark')
    document.documentElement.dataset.themePreset = preset.id
    if (!themeLoadedRef.current) return
    const leazy = getLeazy()
    if (leazy) {
      void leazy.settings.set({ key: 'ui.themePreset', value: preset.id })
      void leazy.settings.set({ key: 'ui.theme', value: preset.mode })
    }
  }, [themePreset])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) {
      themeLoadedRef.current = true
      return
    }
    void leazy.settings.all().then((res) => {
      if (res.ok) {
        const savedPreset = res.data['ui.themePreset']
        if (isThemePresetId(savedPreset)) {
          setThemePreset(savedPreset)
        } else if (res.data['ui.theme'] === 'light') {
          setThemePreset('warm-light')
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

  const handleOpenWorkspace = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus('正在打开工作区…')
    const res = await leazy.workspace.open({})
    if (!res.ok) {
      setError(res.error.message)
      setStatus('打开失败')
      return
    }
    if (!res.data) {
      setStatus('已取消')
      return
    }
    setWorkspace(res.data)
    setSelectedPath(null)
    setActivePanel('workflow')
    setStatus(`工作区：${res.data.name}`)
  }, [])

  const handleOpenFile = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setError(null)
    setStatus('正在打开文件…')
    const res = await leazy.workspace.openFile()
    if (!res.ok) {
      setError(res.error.message)
      setStatus('打开失败')
      return
    }
    if (!res.data) {
      setStatus('已取消')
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
    setStatus(`文件：${entry.name}`)
  }, [editor])

  const handleCloseWorkspace = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy || !workspace) return
    await leazy.workspace.close({ id: workspace.id })
    setWorkspace(null)
    setSelectedPath(null)
    setStatus('就绪')
  }, [workspace])

  const handleSelectFile = useCallback((entry: DirEntry) => {
    setSelectedPath(entry.path)
    void editor.openFile(entry)
    setStatus(`已打开 ${entry.name}`)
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
    if (panel === 'search') setSearchFocusTick((t) => t + 1)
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

  const handleJumpToLine = useCallback(
    (line: number) => {
      if (!editor.activeTab) return
      setJumpRequest({ line, token: Date.now() })
      setActivePanel('explorer')
    },
    [editor.activeTab],
  )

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
        !window.confirm('流程有未保存的改动，确定关闭？')
      ) {
        return
      }
      editor.closeTab(id)
    },
    [editor.tabs, editor.closeTab],
  )

  useEffect(() => {
    if (!workspace) {
      registerWorkspaceFiles([])
      return
    }
    const leazy = getLeazy()
    if (!leazy) return
    let cancelled = false
    const collected: string[] = []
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
      if (!cancelled) registerWorkspaceFiles(collected)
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
    setStatus('已刷新')
  }, [refresh])

  const handleNewFile = useCallback(async () => {
    if (!workspace) return
    const name = prompt('文件名')
    if (!name?.trim()) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.createFile({ dir: workspace.path, name: name.trim() })
    if (!res.ok) setError(res.error.message)
    else await refresh()
  }, [workspace, refresh])

  const handleNewDir = useCallback(async () => {
    if (!workspace) return
    const name = prompt('文件夹名')
    if (!name?.trim()) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.createDir({ dir: workspace.path, name: name.trim() })
    if (!res.ok) setError(res.error.message)
    else await refresh()
  }, [workspace, refresh])

  const handleCommand = useCallback((cmd: AppCommand) => {
    switch (cmd) {
      case 'open-workspace': void handleOpenWorkspace(); break
      case 'open-file': void handleOpenFile(); break
      case 'new-file': void handleNewFile(); break
      case 'new-folder': void handleNewDir(); break
      case 'save': void editor.saveActive().then((ok) => { if (!ok) setError('保存失败') }); break
      case 'save-all': void editor.saveAll().then((ok) => { if (!ok) setError('部分保存失败') }); break
      case 'close-tab': editor.closeActive(); break
      case 'next-tab': editor.nextTab(); break
      case 'prev-tab': editor.prevTab(); break
      case 'refresh': handleRefresh(); break
      case 'find-in-files': handleActivityChange('search'); break
      case 'toggle-theme': setThemePreset((prev) => toggleThemePreset(prev)); break
      case 'open-settings': setShowSettings(true); break
      case 'open-history': editor.openHistory(); break
    }
  }, [handleOpenWorkspace, handleOpenFile, handleNewFile, handleNewDir, handleRefresh, handleActivityChange, editor])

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
      { id: 'open-workspace', category: '文件', label: '打开工作区…', shortcut: 'Ctrl+O', run: () => handleCommand('open-workspace') },
      { id: 'open-file', category: '文件', label: '打开文件…', shortcut: 'Ctrl+Shift+O', run: () => handleCommand('open-file') },
      { id: 'new-file', category: '文件', label: '新建文件', shortcut: 'Ctrl+N', run: () => handleCommand('new-file') },
      { id: 'new-folder', category: '文件', label: '新建文件夹', shortcut: 'Ctrl+Shift+N', run: () => handleCommand('new-folder') },
      { id: 'new-workflow', category: '文件', label: '新建工作流', run: () => void handleCreateWorkflow() },
      { id: 'save', category: '文件', label: '保存', shortcut: 'Ctrl+S', run: () => handleCommand('save') },
      { id: 'save-all', category: '文件', label: '全部保存', shortcut: 'Ctrl+Shift+S', run: () => handleCommand('save-all') },
      { id: 'close-tab', category: '文件', label: '关闭当前标签', shortcut: 'Ctrl+W', run: () => handleCommand('close-tab') },
      { id: 'panel-explorer', category: '视图', label: '显示资源管理器', run: () => handleActivityChange('explorer') },
      { id: 'panel-search', category: '视图', label: '显示查找', run: () => handleActivityChange('search') },
      { id: 'panel-workflow', category: '视图', label: '显示工作流分组', run: () => handleActivityChange('workflow') },
      { id: 'panel-outline', category: '视图', label: '显示大纲', run: () => focusExplorerSection('outline') },
      { id: 'panel-timeline', category: '视图', label: '显示时间线', run: () => focusExplorerSection('timeline') },
      { id: 'open-history', category: '视图', label: '打开历史记录', run: () => editor.openHistory() },
      { id: 'panel-git', category: '视图', label: '显示源代码管理', run: () => handleActivityChange('git') },
      { id: 'toggle-bottom-panel', category: '视图', label: '切换底部面板', shortcut: 'Ctrl+`', run: () => setBottomPanel((prev) => ({ ...prev, collapsed: !prev.collapsed })) },
      { id: 'bottom-terminal', category: '视图', label: '底部面板：终端', run: () => { setTerminalFocusRequest((n) => n + 1); setBottomPanel((prev) => ({ ...prev, tab: 'terminal', collapsed: false })) } },
      { id: 'bottom-debug', category: '视图', label: '底部面板：调试', run: () => setBottomPanel((prev) => ({ ...prev, tab: 'debug', collapsed: false })) },
      { id: 'bottom-problems', category: '视图', label: '底部面板：报错', run: () => setBottomPanel((prev) => ({ ...prev, tab: 'problems', collapsed: false })) },
      { id: 'refresh', category: '视图', label: '刷新文件树', shortcut: 'Ctrl+R', run: () => handleCommand('refresh') },
      { id: 'toggle-theme', category: '视图', label: '切换主题', shortcut: 'Ctrl+Shift+T', run: () => handleCommand('toggle-theme') },
      ...THEME_PRESETS.map((preset) => ({
        id: `theme-${preset.id}`,
        category: '主题',
        label: `${preset.label}`,
        run: () => setThemePreset(preset.id),
      })),
      { id: 'settings', category: '视图', label: '打开设置', run: () => handleCommand('open-settings') },
      { id: 'find', category: '编辑', label: '在文件中查找…', shortcut: 'Ctrl+F', run: () => handleCommand('find-in-files') },
      { id: 'next-tab', category: '标签', label: '下一个标签', shortcut: 'Ctrl+Tab', run: () => handleCommand('next-tab') },
      { id: 'prev-tab', category: '标签', label: '上一个标签', shortcut: 'Ctrl+Shift+Tab', run: () => handleCommand('prev-tab') },
    ],
    [handleCommand, handleActivityChange, handleCreateWorkflow, focusExplorerSection, editor.openHistory],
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

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    const unsub = leazy.events.onPanelOpenInMain((path: string) => {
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
    })
    return unsub
  }, [handleSelectFile])

  const handleOpenWorkspaceByPath = useCallback(async (path: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.fs.stat({ path })
    if (!res.ok) {
      setError(res.error.message)
      return
    }
    if (res.data.type === 'directory') {
      const wsRes = await leazy.workspace.open({ path })
      if (wsRes.ok && wsRes.data) {
        setWorkspace(wsRes.data)
        setSelectedPath(null)
        setStatus(`工作区：${wsRes.data.name}`)
        setActivePanel('workflow')
      }
    } else {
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
    }
  }, [handleSelectFile])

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
        onOpenWorkspace={handleOpenWorkspace}
        onOpenFile={() => void handleOpenFile()}
        onCommand={handleCommand}
      />

      <div className="flex min-h-0 flex-1">
        <ActivityBar active={activePanel} onChange={handleActivityChange} />

        <aside className="flex min-h-0 w-72 shrink-0 flex-col overflow-hidden border-r border-line-subtle bg-bg-panel">
          {activePanel === 'explorer' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <SidebarGroup
                id="files"
                title={workspace ? workspace.name : '资源管理器'}
                icon="folder"
                collapsed={explorerSections.files}
                onToggle={() => toggleExplorerSection('files')}
                grow
                actions={
                  workspace ? (
                    <>
                      <button type="button" onClick={handleNewFile} title="新建文件" className="icon-btn"><Icon name="file-plus" size={14} /></button>
                      <button type="button" onClick={handleNewDir} title="新建文件夹" className="icon-btn"><Icon name="folder-plus" size={14} /></button>
                      <button type="button" onClick={handleRefresh} title="刷新" className="icon-btn"><Icon name="refresh" size={14} /></button>
                      <button type="button" onClick={handleCloseWorkspace} title="关闭工作区" className="icon-btn"><Icon name="x" size={14} /></button>
                    </>
                  ) : undefined
                }
              >
                {workspace ? (
                  <FileTree
                    nodes={visibleNodes}
                    activePath={selectedPath}
                    onSelectFile={handleSelectFile}
                    onToggleDir={toggleDir}
                    onRefreshDir={refreshDir}
                    onError={setError}
                    onOpenFolder={openFolderTab}
                  />
                ) : (
                  <p className="px-3 py-3 text-[11px] text-fg-muted">点击「打开工作区」开始</p>
                )}
              </SidebarGroup>

              <SidebarGroup
                id="outline"
                title="大纲"
                icon="outline"
                collapsed={explorerSections.outline}
                onToggle={() => toggleExplorerSection('outline')}
                maxHeight={200}
                actions={
                  <button type="button" onClick={() => handlePopoutPanel('outline')} title="弹出窗口" className="icon-btn"><Icon name="popout" size={14} /></button>
                }
              >
                {editor.activeTab ? (
                  <OutlinePanel
                    content={editor.activeTab.content}
                    language={editor.activeTab.language}
                    onJumpToLine={handleJumpToLine}
                  />
                ) : (
                  <p className="px-3 py-3 text-[11px] text-fg-muted">未打开文件</p>
                )}
              </SidebarGroup>

              <SidebarGroup
                id="timeline"
                title="时间线"
                icon="clock"
                collapsed={explorerSections.timeline}
                onToggle={() => toggleExplorerSection('timeline')}
                maxHeight={200}
                actions={
                  <button type="button" onClick={() => handlePopoutPanel('timeline')} title="弹出窗口" className="icon-btn"><Icon name="popout" size={14} /></button>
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
                <span className="eyebrow flex-1 truncate">查找</span>
                <button type="button" onClick={() => setSearchClearTick((t) => t + 1)} title="清空搜索" className="icon-btn"><Icon name="x" size={13} /></button>
                <button type="button" onClick={() => handlePopoutPanel('search')} title="弹出窗口" className="icon-btn"><Icon name="popout" size={13} /></button>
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
                    if (line) setJumpRequest({ line, token: Date.now() })
                  }}
                />
              </div>
            </div>
          )}

          {activePanel === 'workflow' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line-subtle px-2.5">
                <span className="eyebrow flex-1 truncate">工作流</span>
                <button type="button" onClick={() => void handleCreateWorkflow()} title="新建工作流" className="btn btn-ghost h-6 gap-1 px-1.5 text-[11px]">
                  <Icon name="file-plus" size={12} />
                  新建
                </button>
                <button type="button" onClick={() => void flowList.refresh()} title="刷新工作流" className="icon-btn"><Icon name="refresh" size={13} /></button>
                <button type="button" onClick={() => handlePopoutPanel('workflow')} title="弹出窗口" className="icon-btn"><Icon name="popout" size={13} /></button>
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
                <span className="eyebrow flex-1 truncate">源代码管理</span>
              </div>
              <div className="min-h-0 flex-1">
                <GitPanel workspacePath={workspace?.path ?? null} onOpenFile={openPathInEditor} />
              </div>
            </div>
          )}
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-editor">
          {!bridgeReady ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <div className="max-w-sm rounded-xl border border-line-subtle bg-bg-panel p-6 text-center shadow-panel">
                <p className="text-[13px] font-medium text-fg">未检测到桌面桥</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-fg-muted">
                  当前在浏览器中预览。请通过 Electron 启动完整界面：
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
              <div className="min-h-0 flex-1">
                {!activeTab ? (
                  <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-line-subtle bg-bg-panel text-fg-subtle">
                      <Icon name="file" size={24} />
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-fg">还没有打开的内容</p>
                      <p className="text-[11px] text-fg-subtle">
                        从左侧资源管理器选择文件，或打开一个工作流
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-fg-subtle">
                      <span className="kbd">Ctrl</span>
                      <span>+</span>
                      <span className="kbd">Shift</span>
                      <span>+</span>
                      <span className="kbd">P</span>
                      <span className="ml-1">命令面板</span>
                    </div>
                  </div>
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
                      <span className="text-[13px] font-medium text-fg">历史记录</span>
                    </div>
                    <div className="min-h-0 flex-1 overflow-auto">
                      <HistoryPanel
                        onOpenWorkspace={(path) => void handleOpenWorkspaceByPath(path)}
                        onOpenFile={openPathInEditor}
                      />
                    </div>
                  </div>
                ) : (
                  <EditorPane
                    tab={activeTab}
                    onContentChange={editor.updateContent}
                    onSave={() => void editor.saveActive()}
                    themePreset={themePreset}
                    jumpRequest={jumpRequest}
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
            />
          )}

          <CommandPalette
            open={paletteOpen}
            commands={paletteCommands}
            onClose={() => setPaletteOpen(false)}
          />
        </main>
      </div>

      <StatusBar
        left={status}
        right={editor.activeTab ? `${editor.activeTab.name}${editor.activeTab.dirty ? ' •' : ''}` : `${visibleNodes.length} 项`}
      />
    </div>
  )
}