import { BrowserWindow, shell, webContents } from 'electron'
import { join } from 'node:path'
import { EV } from '@shared/channels'
import type { PanelConfig, PanelType } from '@shared/ipc.types'
import { stopWatchingFor } from './services/watcher.service'
import { disposeTerminalsFor } from './services/terminal.service'
import { forgetWindowViewer, getWindowWorkspacePath, normalizePathKey } from './services/workspace.service'
import { getPanelBounds, recordPanelBounds } from './services/panel-bounds.service'

const DEV_URL = 'http://localhost:3000'
const isDev = process.env.LEAZY_DEV === '1'

const panelConfigs = new Map<number, PanelConfig>()
const panelOwners = new Map<number, number>()
/** 主窗口 -> 它的面板子窗口，主窗口关闭时整组关闭。 */
const panelsByOwner = new Map<number, Set<number>>()
const mainWindows = new Set<BrowserWindow>()
let lastMainWindow: BrowserWindow | null = null

export function getPanelConfig(webContentsId: number): PanelConfig | null {
  return panelConfigs.get(webContentsId) ?? null
}

/** 面板窗口所属的主窗口，用于“在主窗口打开”。 */
export function getPanelOwnerWindow(panelWebContentsId: number): BrowserWindow | null {
  const ownerId = panelOwners.get(panelWebContentsId)
  if (ownerId === undefined) return null
  const wc = webContents.fromId(ownerId)
  if (!wc || wc.isDestroyed()) return null
  return BrowserWindow.fromWebContents(wc)
}

/** 找到当前展示指定工作区的主窗口（用于面板归属兜底）。 */
export function findMainWindowByWorkspace(workspacePath: string): BrowserWindow | null {
  const key = normalizePathKey(workspacePath)
  for (const win of mainWindows) {
    if (win.isDestroyed()) continue
    const current = getWindowWorkspacePath(win.webContents.id)
    if (current && normalizePathKey(current) === key) return win
  }
  return null
}

/**
 * 面板窗口的所属主窗口：优先创建时记录的 owner，owner 已关闭时按工作区兜底，
 * 绝不落到其他工作区的激活窗口上。
 */
export function resolvePanelOwnerWindow(panelWebContentsId: number): BrowserWindow | null {
  const owner = getPanelOwnerWindow(panelWebContentsId)
  if (owner && !owner.isDestroyed()) return owner
  const config = getPanelConfig(panelWebContentsId)
  if (config?.workspacePath) return findMainWindowByWorkspace(config.workspacePath)
  return null
}

function trackPanelForOwner(panelWebContentsId: number, ownerWebContentsId: number): void {
  let panels = panelsByOwner.get(ownerWebContentsId)
  if (!panels) {
    panels = new Set()
    panelsByOwner.set(ownerWebContentsId, panels)
  }
  panels.add(panelWebContentsId)
}

function untrackPanel(panelWebContentsId: number): void {
  const ownerId = panelOwners.get(panelWebContentsId)
  if (ownerId === undefined) return
  const panels = panelsByOwner.get(ownerId)
  if (!panels) return
  panels.delete(panelWebContentsId)
  if (panels.size === 0) panelsByOwner.delete(ownerId)
}

/** 主窗口关闭时，关闭它所有的面板子窗口。 */
function closePanelsForOwner(ownerWebContentsId: number): void {
  const panels = panelsByOwner.get(ownerWebContentsId)
  if (!panels) return
  panelsByOwner.delete(ownerWebContentsId)
  for (const panelId of panels) {
    const wc = webContents.fromId(panelId)
    if (!wc || wc.isDestroyed()) continue
    const win = BrowserWindow.fromWebContents(wc)
    if (win && !win.isDestroyed()) win.close()
  }
}

/** 当前活动的主窗口：优先焦点窗口，其次最后使用的主窗口。 */
export function getActiveMainWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && mainWindows.has(focused)) return focused
  if (lastMainWindow && !lastMainWindow.isDestroyed()) return lastMainWindow
  for (const win of mainWindows) {
    if (!win.isDestroyed()) return win
  }
  return null
}

export function hasMainWindows(): boolean {
  for (const win of mainWindows) {
    if (!win.isDestroyed()) return true
  }
  return false
}

const PANEL_SIZES: Record<PanelType, { width: number; height: number }> = {
  search: { width: 800, height: 600 },
  workflow: { width: 1000, height: 700 },
  outline: { width: 420, height: 600 },
  timeline: { width: 420, height: 600 },
  editor: { width: 900, height: 700 },
}

const PANEL_TITLES: Record<PanelType, string> = {
  search: '搜索',
  workflow: '工作流概览',
  outline: '大纲',
  timeline: '时间线',
  editor: '编辑器',
}

async function loadDevWithRetry(win: BrowserWindow, url: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await win.loadURL(url)
      return
    } catch {
      await new Promise((r) => setTimeout(r, 500))
    }
  }
  await win.loadURL(url)
}

function trackMainWindow(win: BrowserWindow): void {
  mainWindows.add(win)
  lastMainWindow = win
  const webContentsId = win.webContents.id
  win.on('focus', () => {
    lastMainWindow = win
  })
  win.on('closed', () => {
    closePanelsForOwner(webContentsId)
    mainWindows.delete(win)
    if (lastMainWindow === win) {
      lastMainWindow = Array.from(mainWindows).pop() ?? null
    }
  })
}

export function createMainWindow(options: { workspacePath?: string } = {}): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#1f1f1f',
    show: false,
    title: 'Leazy IDE',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      plugins: true,
    },
  })

  trackMainWindow(win)
  const webContentsId = win.webContents.id

  win.once('ready-to-show', () => win.show())

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowMaximize)
  })
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowUnmaximize)
  })

  win.on('closed', () => {
    stopWatchingFor(webContentsId)
    disposeTerminalsFor(webContentsId)
    forgetWindowViewer(webContentsId)
  })

  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) {
      win.show()
    }
  }, 1500)

  win.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error(`[window] load failed: ${code} ${desc}`)
    if (!win.isDestroyed() && !win.isVisible()) win.show()
  })

  // 外部链接一律交给系统浏览器，禁止在应用内开新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const workspacePath = options.workspacePath
  if (isDev) {
    const url = workspacePath
      ? `${DEV_URL}/?workspace=${encodeURIComponent(workspacePath)}`
      : DEV_URL
    void loadDevWithRetry(win, url)
  } else {
    void win.loadFile(
      join(__dirname, '../../out/index.html'),
      workspacePath ? { query: { workspace: workspacePath } } : undefined,
    )
  }

  return win
}

export async function createPanelWindow(
  input: {
    type: PanelType
    workspacePath?: string
    workspaceName?: string
    filePath?: string
    fileName?: string
  },
  ownerWindow?: BrowserWindow | null,
): Promise<BrowserWindow> {
  const { type } = input
  const size = PANEL_SIZES[type]
  const title = type === 'editor' && input.fileName ? input.fileName : PANEL_TITLES[type]
  const savedBounds = await getPanelBounds(type)
  const owner = ownerWindow && !ownerWindow.isDestroyed() ? ownerWindow : null

  const config: PanelConfig = {
    type,
    workspacePath: input.workspacePath,
    workspaceName: input.workspaceName,
    filePath: input.filePath,
    fileName: input.fileName,
    title,
  }

  const win = new BrowserWindow({
    ...(savedBounds
      ? { x: savedBounds.x, y: savedBounds.y, width: savedBounds.width, height: savedBounds.height }
      : { width: size.width, height: size.height }),
    minWidth: 360,
    minHeight: 300,
    frame: false,
    backgroundColor: '#1f1f1f',
    show: false,
    title,
    ...(owner ? { parent: owner } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      plugins: true,
    },
  })

  const webContentsId = win.webContents.id
  panelConfigs.set(webContentsId, config)
  if (owner) {
    const ownerWebContentsId = owner.webContents.id
    panelOwners.set(webContentsId, ownerWebContentsId)
    trackPanelForOwner(webContentsId, ownerWebContentsId)
  }

  win.once('ready-to-show', () => {
    if (savedBounds?.maximized && !win.isDestroyed()) win.maximize()
    win.show()
  })

  let boundsTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleBoundsSave = (): void => {
    if (boundsTimer) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => {
      boundsTimer = null
      recordPanelBounds(type, win)
    }, 400)
  }
  win.on('move', scheduleBoundsSave)
  win.on('resize', scheduleBoundsSave)
  win.on('close', () => {
    if (boundsTimer) {
      clearTimeout(boundsTimer)
      boundsTimer = null
    }
    recordPanelBounds(type, win)
  })

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowMaximize)
    scheduleBoundsSave()
  })
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowUnmaximize)
    scheduleBoundsSave()
  })

  win.on('closed', () => {
    untrackPanel(webContentsId)
    panelConfigs.delete(webContentsId)
    panelOwners.delete(webContentsId)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev) {
    void loadDevWithRetry(win, `${DEV_URL}/panel`)
  } else {
    void win.loadFile(join(__dirname, '../../out/panel.html'))
  }

  return win
}
