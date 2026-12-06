import { app, net, protocol } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { EV } from '@shared/channels'
import { createMainWindow, getActiveMainWindow, hasMainWindows } from './window'
import { registerIpc } from './ipc/registry'
import { setupMenu } from './menu'
import { initPersistence, isDegraded } from './services/persistence.service'
import { stopAll as stopAllWatchers } from './services/watcher.service'
import { disposeAllTerminals } from './services/terminal.service'
import { isPathAuthorized } from './services/workspace.service'
import { createTray, destroyTray } from './tray'
import { registerShellMenu } from './shell-registry'

// 兼容：若环境全局设置了 ELECTRON_RUN_AS_NODE=1（如 VS Code 终端），
// Electron 会以纯 Node 模式启动，导致双击应用无窗口。此时重新以 GUI 模式拉起自身后退出。
if (process.env.ELECTRON_RUN_AS_NODE === '1' && !process.type) {
  const { spawn } = require('node:child_process') as typeof import('node:child_process')
  const { dirname } = require('node:path') as typeof import('node:path')
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  try {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', process.execPath], {
        env,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        cwd: dirname(process.execPath),
      }).unref()
    } else {
      spawn(process.execPath, [], {
        env,
        detached: true,
        stdio: 'ignore',
        cwd: dirname(process.execPath),
      }).unref()
    }
  } catch {
    // 忽略重启失败
  }
  process.exit(0)
}

const MEDIA_SCHEME = 'leazy-media'

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
])

const MEDIA_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  opus: 'audio/ogg',
}

/** 注册本地媒体协议：仅允许访问已授权路径，用于音视频等大文件流式预览。 */
function registerMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      const filePath = decodeURIComponent(url.pathname.replace(/^\//, ''))
      if (!filePath || !isPathAuthorized(filePath)) {
        return new Response('forbidden', { status: 403 })
      }
      const response = await net.fetch(pathToFileURL(filePath).toString())
      const ext = (filePath.split('.').pop() ?? '').toLowerCase()
      const mime = MEDIA_MIME[ext]
      if (!mime) return response
      const headers = new Headers(response.headers)
      headers.set('content-type', mime)
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response('bad request', { status: 400 })
    }
  })
}

function parseOpenArg(argv: string[]): string | null {
  const idx = argv.indexOf('--open')
  if (idx === -1 || idx + 1 >= argv.length) return null
  return argv[idx + 1]
}

function sendOpenPath(path: string): void {
  const win = getActiveMainWindow()
  if (!win || win.isDestroyed()) return
  const send = (): void => {
    if (!win.isDestroyed()) win.webContents.send(EV.openPath, path)
  }
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
  else send()
}

// Windows 任务栏按应用分组：主窗口与其面板子窗口共用同一个图标。
if (process.platform === 'win32') app.setAppUserModelId('com.leazy.ide')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const openPath = parseOpenArg(argv)
    let win = getActiveMainWindow()
    if (!win) win = createMainWindow()
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (openPath) {
      const send = (): void => {
        if (!win.isDestroyed()) win.webContents.send(EV.openPath, openPath)
      }
      if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
      else send()
    }
  })

  app.whenReady().then(async () => {
    try {
      const persistenceReady = initPersistence()
      if (process.env.LEAZY_SMOKE === '1') {
        await persistenceReady
        writeFileSync(
          join(process.cwd(), 'smoke-result.json'),
          JSON.stringify({
            ok: true,
            degraded: isDegraded(),
            userData: app.getPath('userData'),
            version: app.getVersion(),
            electron: process.versions.electron,
            node: process.versions.node,
          }, null, 2),
        )
        app.quit()
        return
      }
      registerIpc()
      setupMenu(() => getActiveMainWindow())
      registerMediaProtocol()
      createMainWindow()
      createTray(() => getActiveMainWindow())

      setImmediate(() => {
        try { registerShellMenu() } catch { /* registry write may fail without admin rights */ }
      })

      const openPath = parseOpenArg(process.argv)
      if (openPath) sendOpenPath(openPath)

      app.on('activate', () => {
        if (!hasMainWindows()) {
          createMainWindow()
        }
      })
    } catch (err) {
      writeFileSync(
        join(process.cwd(), 'smoke-result.json'),
        JSON.stringify({ ok: false, error: err instanceof Error ? err.stack : String(err) }),
      )
      app.quit()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      destroyTray()
      stopAllWatchers()
      disposeAllTerminals()
      app.quit()
    }
  })

  app.on('before-quit', () => {
    disposeAllTerminals()
  })
}