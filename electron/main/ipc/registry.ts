import { dialog, ipcMain, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { CH, EV } from '@shared/channels'
import { ok, fail } from '@shared/errors'
import * as workspace from '../services/workspace.service'
import * as fs from '../services/fs.service'
import * as persistence from '../services/persistence.service'
import * as watcher from '../services/watcher.service'
import * as search from '../services/search.service'
import * as everything from '../services/everything.service'
import * as git from '../services/git.service'
import * as terminal from '../services/terminal.service'
import { createPanelWindow, getPanelConfig } from '../window'

/**
 * 注册所有 IPC handler。入参在主进程侧做最小校验，越界路径由各 service 负责拦截。
 */
export function registerIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(CH.app.ping, async () => ok('pong'))
  ipcMain.handle(CH.app.showInFolder, async (_e, input: { path: string }) => {
    shell.showItemInFolder(input.path)
    return ok(undefined)
  })
  ipcMain.handle(CH.app.openExternal, async (_e, input: { url: string }) => {
    if (/^https?:\/\//.test(input.url)) await shell.openExternal(input.url)
    return ok(undefined)
  })
  ipcMain.handle(CH.app.openPath, async (_e, input: { path: string }) => {
    if (!workspace.isPathAuthorized(input.path)) {
      return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    }
    const err = await shell.openPath(input.path)
    if (err) return fail('E_INTERNAL', err)
    return ok(undefined)
  })
  ipcMain.handle(CH.app.pickEverything, async () => {
    const win = getWindow()
    const options: OpenDialogOptions = {
      title: '选择 Everything 可执行文件',
      buttonLabel: '选择',
      properties: ['openFile'],
      filters: [{ name: 'Everything', extensions: ['exe'] }],
    }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (res.canceled || res.filePaths.length === 0) return ok(null)
    return ok(res.filePaths[0])
  })
  ipcMain.handle(CH.app.installEverythingCli, async () => {
    const res = await everything.installEverythingCli()
    if (res.ok) search.invalidateEverythingCliCache()
    return res
  })
  ipcMain.handle(CH.app.startEverything, async (_e, input: { path?: string } | undefined) =>
    everything.startEverything(input?.path),
  )

  // workspace
  ipcMain.handle(CH.workspace.open, async (_e, input: { path?: string } | undefined) => {
    const res = await workspace.openWorkspace(getWindow(), input ?? {})
    if (res.ok && res.data) {
      watcher.startWatching(res.data.id, res.data.path, getWindow)
    }
    return res
  })
  ipcMain.handle(CH.workspace.list, async () => workspace.listWorkspaces())
  ipcMain.handle(CH.workspace.openFile, async () => workspace.openSingleFile(getWindow()))
  ipcMain.handle(CH.workspace.close, async (_e, input: { id: string }) => {
    watcher.stopWatching(input.id)
    return workspace.closeWorkspace(input)
  })
  ipcMain.handle(CH.workspace.forget, async (_e, input: { id: string }) => {
    watcher.stopWatching(input.id)
    return workspace.forgetWorkspace(input)
  })

  // fs
  ipcMain.handle(CH.fs.listDir, async (_e, input: { path: string; includeHidden?: boolean }) =>
    fs.listDir(input),
  )
  ipcMain.handle(CH.fs.stat, async (_e, input: { path: string }) => fs.stat(input))
  ipcMain.handle(CH.fs.readText, async (_e, input: { path: string }) => fs.readText(input))
  ipcMain.handle(CH.fs.writeFile, async (_e, input: { path: string; content: string }) =>
    fs.writeFile(input),
  )
  ipcMain.handle(CH.fs.createFile, async (_e, input: { dir: string; name: string }) =>
    fs.createFile(input),
  )
  ipcMain.handle(CH.fs.createDir, async (_e, input: { dir: string; name: string }) =>
    fs.createDir(input),
  )
  ipcMain.handle(CH.fs.rename, async (_e, input: { path: string; newName: string }) =>
    fs.rename(input),
  )
  ipcMain.handle(CH.fs.move, async (_e, input: { from: string; toDir: string }) => fs.move(input))
  ipcMain.handle(CH.fs.copy, async (_e, input: { from: string; toDir: string }) => fs.copy(input))
  ipcMain.handle(CH.fs.delete, async (_e, input: { path: string }) => fs.remove(input))
  ipcMain.handle(CH.fs.readImage, async (_e, input: { path: string }) => fs.readImage(input))
  ipcMain.handle(CH.fs.readDataUrl, async (_e, input: { path: string; maxBytes?: number }) =>
    fs.readDataUrl(input),
  )

  // settings
  ipcMain.handle(CH.settings.all, async () => persistence.allSettings())
  ipcMain.handle(CH.settings.get, async (_e, input: { key: string }) =>
    persistence.getSetting(input.key),
  )
  ipcMain.handle(CH.settings.set, async (_e, input: { key: string; value: string }) =>
    persistence.setSetting(input.key, input.value),
  )

  // search
  ipcMain.handle(CH.search.find, async (_e, input: import('@shared/ipc.types').SearchQuery) =>
    search.search(input),
  )
  ipcMain.handle(CH.search.replace, async (_e, input: import('@shared/ipc.types').ReplaceQuery) =>
    search.replace(input),
  )

  // window controls
  ipcMain.handle(CH.window.minimize, async () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.minimize()
    return ok(undefined)
  })
  ipcMain.handle(CH.window.toggleMaximize, async () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    }
    return ok(undefined)
  })
  ipcMain.handle(CH.window.close, async () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.close()
    return ok(undefined)
  })
  ipcMain.handle(CH.window.isMaximized, async () => {
    const win = getWindow()
    return ok(win ? win.isMaximized() : false)
  })

  // panel windows
  ipcMain.handle(CH.panel.create, async (_e, input: {
    type: import('@shared/ipc.types').PanelType
    workspacePath?: string
    workspaceName?: string
    filePath?: string
    fileName?: string
  }) => {
    createPanelWindow(input)
    return ok(undefined)
  })
  ipcMain.handle(CH.panel.getConfig, async (e) => {
    return ok(getPanelConfig(e.sender.id))
  })
  ipcMain.handle(CH.panel.openInMain, async (_e, path: string) => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(EV.panelOpenInMain, path)
    return ok(undefined)
  })

  // history
  ipcMain.handle(CH.history.workspaces, async () => persistence.listRecentWorkspaces())
  ipcMain.handle(CH.history.files, async () => persistence.listRecentFiles())
  ipcMain.handle(CH.history.addFile, async (_e, input: { path: string; workspaceId?: string }) =>
    persistence.addRecentFile(input.path, input.workspaceId),
  )
  ipcMain.handle(CH.history.removeWorkspace, async (_e, input: { id: string }) =>
    persistence.removeWorkspaceHistory(input.id),
  )
  ipcMain.handle(CH.history.removeFile, async (_e, input: { id: string }) =>
    persistence.removeFileHistory(input.id),
  )

  // git
  ipcMain.handle(CH.git.status, async (_e, input: { cwd: string }) => git.status(input))
  ipcMain.handle(CH.git.log, async (_e, input: { cwd: string; limit?: number }) =>
    git.log(input),
  )
  ipcMain.handle(
    CH.git.diff,
    async (_e, input: { cwd: string; path?: string; staged?: boolean }) => git.diff(input),
  )
  ipcMain.handle(CH.git.stage, async (_e, input: { cwd: string; paths: string[] }) =>
    git.stage(input),
  )
  ipcMain.handle(CH.git.unstage, async (_e, input: { cwd: string; paths: string[] }) =>
    git.unstage(input),
  )
  ipcMain.handle(CH.git.commit, async (_e, input: { cwd: string; message: string }) =>
    git.commit(input),
  )
  ipcMain.handle(CH.git.branches, async (_e, input: { cwd: string }) => git.branches(input))
  ipcMain.handle(CH.git.checkout, async (_e, input: { cwd: string; branch: string }) =>
    git.checkout(input),
  )

  // terminal
  ipcMain.handle(CH.terminal.create, async (_e, input: { cwd: string }) =>
    terminal.createTerminal(getWindow, input),
  )
  ipcMain.handle(CH.terminal.write, async (_e, input: { sessionId: string; data: string }) =>
    terminal.writeTerminal(input),
  )
  ipcMain.handle(CH.terminal.dispose, async (_e, input: { sessionId: string }) =>
    terminal.disposeTerminal(input),
  )
}