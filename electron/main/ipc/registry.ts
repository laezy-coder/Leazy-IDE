import { app, BrowserWindow, dialog, ipcMain, nativeImage, screen, shell, type IpcMainInvokeEvent, type OpenDialogOptions } from 'electron'
import { join } from 'node:path'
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
import * as docSync from '../services/doc-sync.service'
import * as symbols from '../services/symbol.service'
import * as secrets from '../services/secret.service'
import * as ai from '../services/ai.service'
import * as agentApproval from '../services/agent-approval.service'
import * as agentRollback from '../services/agent-rollback.service'
import * as agentRun from '../services/agent-run.service'
import * as bookmarks from '../services/bookmark.service'
import * as diagnostics from '../services/diagnostics.service'
import * as logger from '../services/logger.service'
import { onRendererReady } from '../services/perf.service'
import { m, setAppLocale } from '../i18n'
import { rebuildMenu } from '../menu'
import { refreshTrayMenu } from '../tray'
import {
  createChatWindow,
  createMainWindow,
  createPanelWindow,
  getPanelConfig,
  resolvePanelOwnerWindow,
} from '../window'

function senderWindow(e: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(e.sender)
}

/**
 * 注册所有 IPC handler。入参在主进程侧做最小校验，越界路径由各 service 负责拦截。
 */
export function registerIpc(): void {
  ipcMain.handle(CH.app.ping, async () => ok('pong'))
  ipcMain.on(CH.app.rendererReady, (_e, input: import('@shared/ipc.types').RendererReadyInput) => {
    onRendererReady(input ?? {})
  })
  ipcMain.on(CH.logs.report, (_e, input: import('@shared/ipc.types').RendererLogInput) => {
    logger.logRendererReport(input ?? {})
  })
  ipcMain.handle(CH.diagnostics.export, async (e) => diagnostics.exportDiagnostics(senderWindow(e)))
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
      return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    }
    const err = await shell.openPath(input.path)
    if (err) return fail('E_INTERNAL', err)
    return ok(undefined)
  })
  ipcMain.handle(CH.app.pickEverything, async (e) => {
    const win = senderWindow(e)
    const options: OpenDialogOptions = {
      title: m('mainProcess.pickEverythingTitle'),
      buttonLabel: m('mainProcess.choose'),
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
  ipcMain.handle(CH.workspace.pick, async (e) => workspace.pickWorkspace(senderWindow(e)))
  ipcMain.handle(CH.workspace.inspect, async (_e, input: { path: string }) => workspace.inspectPath(input))
  ipcMain.handle(CH.workspace.open, async (e, input: { path?: string } | undefined) => {
    const res = await workspace.openWorkspace(senderWindow(e), input ?? {}, e.sender.id)
    if (res.ok && res.data) {
      watcher.startWatching(res.data.id, res.data.path, e.sender.id)
    }
    return res
  })
  ipcMain.handle(CH.workspace.openInNewWindow, async (e, input: { path: string }) => {
    const res = await workspace.openWorkspace(senderWindow(e), { path: input.path })
    if (!res.ok) return fail(res.error.code, res.error.message)
    if (!res.data) return fail('E_NOT_FOUND', m('mainProcess.dirUnavailable'))
    try {
      createMainWindow({ workspacePath: res.data.path })
    } catch (err) {
      return fail('E_INTERNAL', err instanceof Error ? err.message : String(err))
    }
    return ok(undefined)
  })
  ipcMain.handle(CH.workspace.list, async () => workspace.listWorkspaces())
  ipcMain.handle(CH.workspace.openFile, async (e) => workspace.openSingleFile(senderWindow(e)))
  ipcMain.handle(CH.workspace.close, async (e, input: { id: string }) => {
    watcher.stopWatching(input.id, e.sender.id)
    return workspace.closeWorkspace(input, e.sender.id)
  })
  ipcMain.handle(CH.workspace.forget, async (e, input: { id: string }) => {
    watcher.stopWatching(input.id, e.sender.id)
    return workspace.forgetWorkspace(input, e.sender.id)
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
  ipcMain.handle(CH.fs.deleteMany, async (_e, input: { paths: string[] }) => fs.removeMany(input))
  ipcMain.handle(CH.fs.restore, async (_e, input: { undoId: string }) => fs.restore(input))
  ipcMain.handle(CH.fs.pickDirectory, async (e, input?: { defaultPath?: string }) => {
    const win = senderWindow(e)
    const options: OpenDialogOptions = {
      title: m('mainProcess.moveToTitle'),
      buttonLabel: m('mainProcess.moveHere'),
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: input?.defaultPath,
    }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (res.canceled || res.filePaths.length === 0) return ok(null)
    return ok(res.filePaths[0])
  })
  ipcMain.on(CH.fs.startDrag, (e, input: { paths?: string[] }) => {
    const paths = (input?.paths ?? []).filter(
      (path): path is string => typeof path === 'string' && workspace.isPathAuthorized(path),
    )
    if (paths.length === 0) return
    let icon = nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'icon.png'))
    if (icon.isEmpty()) icon = nativeImage.createEmpty()
    e.sender.startDrag({ file: paths[0], files: paths, icon })
  })
  ipcMain.handle(CH.fs.readImage, async (_e, input: { path: string }) => fs.readImage(input))
  ipcMain.handle(CH.fs.readDataUrl, async (_e, input: { path: string; maxBytes?: number }) =>
    fs.readDataUrl(input),
  )

  // settings
  ipcMain.handle(CH.settings.all, async () => persistence.allSettings())
  ipcMain.handle(CH.settings.get, async (_e, input: { key: string }) =>
    persistence.getSetting(input.key),
  )
  ipcMain.handle(CH.settings.set, async (_e, input: { key: string; value: string }) => {
    const res = await persistence.setSetting(input.key, input.value)
    if (res.ok && input.key === 'ui.locale') {
      setAppLocale(input.value)
      rebuildMenu()
      refreshTrayMenu()
    }
    return res
  })

  // symbols
  ipcMain.handle(CH.symbols.definition, async (_e, input: import('@shared/ipc.types').SymbolQuery) =>
    symbols.findDefinition(input),
  )
  ipcMain.handle(CH.symbols.references, async (_e, input: import('@shared/ipc.types').SymbolQuery) =>
    symbols.findReferences(input),
  )

  // secrets（API Key 状态与写入；明文永不出主进程）
  ipcMain.handle(CH.secrets.status, async () => secrets.getApiKeyStatus())
  ipcMain.handle(CH.secrets.save, async (_e, input: import('@shared/ipc.types').ApiKeySaveInput) =>
    secrets.saveApiKey(input),
  )
  ipcMain.handle(CH.secrets.clear, async () => secrets.clearApiKey())

  // ai（对话流；API Key 只在主进程解密）
  ipcMain.handle(CH.ai.chat, async (e, input: import('@shared/ipc.types').AiChatInput) =>
    ai.startChat(e.sender, input),
  )
  ipcMain.handle(CH.ai.cancel, async (e, input: { requestId: string }) =>
    ai.cancelChat(e.sender, input.requestId),
  )
  ipcMain.handle(CH.ai.approve, async (e, input: import('@shared/ipc.types').AiAgentApprovalInput) =>
    ai.approveChat(e.sender, input),
  )

  // agent（自动批准规则、运行记录与回滚）
  ipcMain.handle(CH.agent.rulesList, async () => agentApproval.listApprovalRules())
  ipcMain.handle(
    CH.agent.rulesAdd,
    async (_e, input: import('@shared/ipc.types').AgentApprovalRuleInput) =>
      agentApproval.addApprovalRule(input),
  )
  ipcMain.handle(CH.agent.rulesRemove, async (_e, input: { id: string }) =>
    agentApproval.removeApprovalRule(input?.id),
  )
  ipcMain.handle(
    CH.agent.runsList,
    async (_e, input?: { workspacePath?: string | null }) =>
      agentRun.listRuns(input?.workspacePath),
  )
  ipcMain.handle(CH.agent.rollbackPreview, async (_e, input: { runId: string }) =>
    agentRollback.previewRollback(input),
  )
  ipcMain.handle(CH.agent.rollbackRun, async (_e, input: { runId: string }) =>
    agentRollback.rollbackRun(input),
  )
  ipcMain.handle(CH.chat.openWindow, async (e, input: import('@shared/ipc.types').ChatWindowInput) => {
    try {
      await createChatWindow(input, senderWindow(e))
    } catch (err) {
      return fail('E_INTERNAL', err instanceof Error ? err.message : String(err))
    }
    return ok(undefined)
  })

  // search
  ipcMain.handle(CH.search.find, async (_e, input: import('@shared/ipc.types').SearchQuery) =>
    search.search(input),
  )
  ipcMain.handle(CH.search.replace, async (_e, input: import('@shared/ipc.types').ReplaceQuery) =>
    search.replace(input),
  )

  // window controls
  ipcMain.handle(CH.window.minimize, async (e) => {
    const win = senderWindow(e)
    if (win && !win.isDestroyed()) win.minimize()
    return ok(undefined)
  })
  ipcMain.handle(CH.window.toggleMaximize, async (e) => {
    const win = senderWindow(e)
    if (win && !win.isDestroyed()) {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    }
    return ok(undefined)
  })
  ipcMain.handle(CH.window.close, async (e) => {
    const win = senderWindow(e)
    if (win && !win.isDestroyed()) win.close()
    return ok(undefined)
  })
  ipcMain.handle(CH.window.isMaximized, async (e) => {
    const win = senderWindow(e)
    return ok(win ? win.isMaximized() : false)
  })
  ipcMain.handle(CH.window.isCursorOutside, async (e) => {
    const win = senderWindow(e)
    if (!win || win.isDestroyed()) return ok(true)
    const point = screen.getCursorScreenPoint()
    const bounds = win.getBounds()
    return ok(
      point.x < bounds.x ||
        point.y < bounds.y ||
        point.x > bounds.x + bounds.width ||
        point.y > bounds.y + bounds.height,
    )
  })

  // document sync
  ipcMain.handle(CH.doc.publish, async (e, input: { path: string; content: string; dirty: boolean }) => {
    docSync.publishDoc(e.sender.id, input)
    return ok(undefined)
  })
  ipcMain.handle(CH.doc.get, async (_e, input: { path: string }) => {
    return ok(docSync.getDocSnapshot(input.path))
  })

  // panel windows
  ipcMain.handle(CH.panel.create, async (e, input: {
    type: import('@shared/ipc.types').PanelType
    workspacePath?: string
    workspaceName?: string
    filePath?: string
    fileName?: string
  }) => {
    try {
      await createPanelWindow(input, senderWindow(e))
    } catch (err) {
      return fail('E_INTERNAL', err instanceof Error ? err.message : String(err))
    }
    return ok(undefined)
  })
  ipcMain.handle(CH.panel.getConfig, async (e) => {
    return ok(getPanelConfig(e.sender.id))
  })
  ipcMain.handle(CH.panel.openInMain, async (e, input: { path: string; line?: number; column?: number }) => {
    if (!input || typeof input.path !== 'string') return fail('E_INTERNAL', m('mainProcess.invalidFileLocation'))
    const win = resolvePanelOwnerWindow(e.sender.id)
    if (!win || win.isDestroyed()) return fail('E_NOT_FOUND', m('mainProcess.ownerWindowMissing'))
    win.webContents.send(EV.panelOpenInMain, {
      path: input.path,
      line: typeof input.line === 'number' ? input.line : undefined,
      column: typeof input.column === 'number' ? input.column : undefined,
    })
    return ok(undefined)
  })
  ipcMain.handle(CH.panel.merge, async (e) => {
    const config = getPanelConfig(e.sender.id)
    if (!config) return fail('E_NOT_FOUND', m('mainProcess.panelInfoLost'))
    const owner = resolvePanelOwnerWindow(e.sender.id)
    if (!owner || owner.isDestroyed()) return fail('E_NOT_FOUND', m('mainProcess.ownerWindowMissing'))
    if (owner.isMinimized()) owner.restore()
    owner.show()
    owner.focus()
    owner.webContents.send(EV.panelMerge, config)
    const panelWindow = senderWindow(e)
    if (panelWindow && !panelWindow.isDestroyed()) panelWindow.close()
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

  // bookmarks
  ipcMain.handle(CH.bookmarks.list, async (_e, input: import('@shared/ipc.types').BookmarkRootInput) =>
    bookmarks.listBookmarks(input),
  )
  ipcMain.handle(CH.bookmarks.add, async (_e, input: import('@shared/ipc.types').BookmarkAddInput) =>
    bookmarks.addBookmark(input),
  )
  ipcMain.handle(CH.bookmarks.remove, async (_e, input: import('@shared/ipc.types').BookmarkRemoveInput) =>
    bookmarks.removeBookmark(input),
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
  ipcMain.handle(CH.terminal.create, async (e, input: { cwd: string }) => {
    const win = senderWindow(e)
    return terminal.createTerminal(() => (win && !win.isDestroyed() ? win : null), input)
  })
  ipcMain.handle(CH.terminal.write, async (_e, input: { sessionId: string; data: string }) =>
    terminal.writeTerminal(input),
  )
  ipcMain.handle(CH.terminal.dispose, async (_e, input: { sessionId: string }) =>
    terminal.disposeTerminal(input),
  )
}