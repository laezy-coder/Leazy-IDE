import { BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { EV } from '@shared/channels'
import type { PanelConfig, PanelType } from '@shared/ipc.types'

const DEV_URL = 'http://localhost:3000'
const isDev = process.env.LEAZY_DEV === '1'

const panelConfigs = new Map<number, PanelConfig>()

export function getPanelConfig(webContentsId: number): PanelConfig | null {
  return panelConfigs.get(webContentsId) ?? null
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

export function createMainWindow(): BrowserWindow {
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

  win.once('ready-to-show', () => win.show())

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowMaximize)
  })
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowUnmaximize)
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

  if (isDev) {
    void loadDevWithRetry(win, DEV_URL)
  } else {
    void win.loadFile(join(__dirname, '../../out/index.html'))
  }

  return win
}
export function createPanelWindow(input: {
  type: PanelType
  workspacePath?: string
  workspaceName?: string
  filePath?: string
  fileName?: string
}): BrowserWindow {
  const { type } = input
  const size = PANEL_SIZES[type]
  const title = type === 'editor' && input.fileName ? input.fileName : PANEL_TITLES[type]

  const config: PanelConfig = {
    type,
    workspacePath: input.workspacePath,
    workspaceName: input.workspaceName,
    filePath: input.filePath,
    fileName: input.fileName,
    title,
  }

  const win = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: 360,
    minHeight: 300,
    frame: false,
    backgroundColor: '#1f1f1f',
    show: false,
    title,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      plugins: true,
    },
  })

  panelConfigs.set(win.webContents.id, config)

  win.once('ready-to-show', () => win.show())

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowMaximize)
  })
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(EV.windowUnmaximize)
  })

  win.on('closed', () => {
    if (!win.isDestroyed()) panelConfigs.delete(win.webContents.id)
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