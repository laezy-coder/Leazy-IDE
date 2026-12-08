import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CH, EV } from '@shared/channels'
import type { LeazyApi } from '@shared/api'
import type { AppCommand, DocSnapshot, FileHistoryItem, PanelConfig, SearchProgress, ReplaceResult, WatcherBatch, WorkspaceHistoryItem, FileLocation } from '@shared/ipc.types'

/** 订阅主进程事件，返回取消订阅函数，避免监听泄漏。 */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: LeazyApi = {
  ping: () => ipcRenderer.invoke(CH.app.ping),
  app: {
    showInFolder: (input) => ipcRenderer.invoke(CH.app.showInFolder, input),
    openExternal: (input) => ipcRenderer.invoke(CH.app.openExternal, input),
    openPath: (input) => ipcRenderer.invoke(CH.app.openPath, input),
    pickEverything: () => ipcRenderer.invoke(CH.app.pickEverything),
    installEverythingCli: () => ipcRenderer.invoke(CH.app.installEverythingCli),
    startEverything: (input) => ipcRenderer.invoke(CH.app.startEverything, input),
    rendererReady: (input) => ipcRenderer.send(CH.app.rendererReady, input),
  },
  logs: {
    report: (input) => ipcRenderer.send(CH.logs.report, input),
  },
  diagnostics: {
    export: () => ipcRenderer.invoke(CH.diagnostics.export) as Promise<import('@shared/ipc.types').IpcResult<string | null>>,
  },
  workspace: {
    pick: () => ipcRenderer.invoke(CH.workspace.pick),
    inspect: (input) => ipcRenderer.invoke(CH.workspace.inspect, input),
    open: (input) => ipcRenderer.invoke(CH.workspace.open, input),
    openInNewWindow: (input) => ipcRenderer.invoke(CH.workspace.openInNewWindow, input),
    openFile: () => ipcRenderer.invoke(CH.workspace.openFile),
    list: () => ipcRenderer.invoke(CH.workspace.list),
    close: (input) => ipcRenderer.invoke(CH.workspace.close, input),
    forget: (input) => ipcRenderer.invoke(CH.workspace.forget, input),
  },
  fs: {
    listDir: (input) => ipcRenderer.invoke(CH.fs.listDir, input),
    stat: (input) => ipcRenderer.invoke(CH.fs.stat, input),
    readText: (input) => ipcRenderer.invoke(CH.fs.readText, input),
    writeFile: (input) => ipcRenderer.invoke(CH.fs.writeFile, input),
    createFile: (input) => ipcRenderer.invoke(CH.fs.createFile, input),
    createDir: (input) => ipcRenderer.invoke(CH.fs.createDir, input),
    rename: (input) => ipcRenderer.invoke(CH.fs.rename, input),
    move: (input) => ipcRenderer.invoke(CH.fs.move, input),
    copy: (input) => ipcRenderer.invoke(CH.fs.copy, input),
    delete: (input) => ipcRenderer.invoke(CH.fs.delete, input),
    deleteMany: (input) => ipcRenderer.invoke(CH.fs.deleteMany, input) as Promise<import('@shared/ipc.types').IpcResult<import('@shared/ipc.types').BatchTrashResult>>,
    restore: (input) => ipcRenderer.invoke(CH.fs.restore, input),
    pickDirectory: (input) => ipcRenderer.invoke(CH.fs.pickDirectory, input) as Promise<import('@shared/ipc.types').IpcResult<string | null>>,
    startDrag: (paths) => ipcRenderer.send(CH.fs.startDrag, { paths }),
    readImage: (input) => ipcRenderer.invoke(CH.fs.readImage, input),
    readDataUrl: (input) => ipcRenderer.invoke(CH.fs.readDataUrl, input),
  },
  settings: {
    all: () => ipcRenderer.invoke(CH.settings.all),
    get: (input) => ipcRenderer.invoke(CH.settings.get, input),
    set: (input) => ipcRenderer.invoke(CH.settings.set, input),
  },
  search: {
    find: (input) => ipcRenderer.invoke(CH.search.find, input) as Promise<import('@shared/ipc.types').IpcResult<SearchProgress>>,
    replace: (input) => ipcRenderer.invoke(CH.search.replace, input) as Promise<import('@shared/ipc.types').IpcResult<ReplaceResult>>,
  },
  window: {
    minimize: () => ipcRenderer.invoke(CH.window.minimize),
    toggleMaximize: () => ipcRenderer.invoke(CH.window.toggleMaximize),
    close: () => ipcRenderer.invoke(CH.window.close),
    isMaximized: () => ipcRenderer.invoke(CH.window.isMaximized),
    isCursorOutside: () => ipcRenderer.invoke(CH.window.isCursorOutside),
  },
  doc: {
    publish: (input) => ipcRenderer.invoke(CH.doc.publish, input),
    get: (input) => ipcRenderer.invoke(CH.doc.get, input) as Promise<import('@shared/ipc.types').IpcResult<DocSnapshot | null>>,
  },
  panel: {
    create: (input) => ipcRenderer.invoke(CH.panel.create, input),
    getConfig: () => ipcRenderer.invoke(CH.panel.getConfig) as Promise<import('@shared/ipc.types').IpcResult<PanelConfig | null>>,
    openInMain: (input) => ipcRenderer.invoke(CH.panel.openInMain, input),
    merge: () => ipcRenderer.invoke(CH.panel.merge),
  },
  history: {
    workspaces: () => ipcRenderer.invoke(CH.history.workspaces) as Promise<import('@shared/ipc.types').IpcResult<WorkspaceHistoryItem[]>>,
    files: () => ipcRenderer.invoke(CH.history.files) as Promise<import('@shared/ipc.types').IpcResult<FileHistoryItem[]>>,
    addFile: (input) => ipcRenderer.invoke(CH.history.addFile, input),
    removeWorkspace: (input) => ipcRenderer.invoke(CH.history.removeWorkspace, input),
    removeFile: (input) => ipcRenderer.invoke(CH.history.removeFile, input),
  },
  bookmarks: {
    list: (input) => ipcRenderer.invoke(CH.bookmarks.list, input),
    add: (input) => ipcRenderer.invoke(CH.bookmarks.add, input),
    remove: (input) => ipcRenderer.invoke(CH.bookmarks.remove, input),
  },
  git: {
    status: (input) => ipcRenderer.invoke(CH.git.status, input),
    log: (input) => ipcRenderer.invoke(CH.git.log, input),
    diff: (input) => ipcRenderer.invoke(CH.git.diff, input),
    stage: (input) => ipcRenderer.invoke(CH.git.stage, input),
    unstage: (input) => ipcRenderer.invoke(CH.git.unstage, input),
    commit: (input) => ipcRenderer.invoke(CH.git.commit, input),
    branches: (input) => ipcRenderer.invoke(CH.git.branches, input),
    checkout: (input) => ipcRenderer.invoke(CH.git.checkout, input),
  },
  terminal: {
    create: (input) => ipcRenderer.invoke(CH.terminal.create, input),
    write: (input) => ipcRenderer.invoke(CH.terminal.write, input),
    dispose: (input) => ipcRenderer.invoke(CH.terminal.dispose, input),
  },
  symbols: {
    definition: (input) => ipcRenderer.invoke(CH.symbols.definition, input),
    references: (input) => ipcRenderer.invoke(CH.symbols.references, input),
  },
  secrets: {
    status: () => ipcRenderer.invoke(CH.secrets.status),
    save: (input) => ipcRenderer.invoke(CH.secrets.save, input),
    clear: () => ipcRenderer.invoke(CH.secrets.clear),
  },
  ai: {
    chat: (input) => ipcRenderer.invoke(CH.ai.chat, input),
    cancel: (requestId) => ipcRenderer.invoke(CH.ai.cancel, { requestId }),
    approve: (input) => ipcRenderer.invoke(CH.ai.approve, input),
  },
  agent: {
    rulesList: () => ipcRenderer.invoke(CH.agent.rulesList),
    rulesAdd: (input) => ipcRenderer.invoke(CH.agent.rulesAdd, input),
    rulesRemove: (id) => ipcRenderer.invoke(CH.agent.rulesRemove, { id }),
    runsList: (input) => ipcRenderer.invoke(CH.agent.runsList, input),
    rollbackPreview: (input) => ipcRenderer.invoke(CH.agent.rollbackPreview, input),
    rollbackRun: (input) => ipcRenderer.invoke(CH.agent.rollbackRun, input),
  },
  chat: {
    openWindow: (input) => ipcRenderer.invoke(CH.chat.openWindow, input),
  },
  events: {
    onWatcherChange: (cb) => subscribe<WatcherBatch>(EV.watcherChange, cb),
    onWatcherReady: (cb) => subscribe<{ workspaceId: string }>(EV.watcherReady, cb),
    onCommand: (cb) => subscribe<{ command: AppCommand }>(EV.appCommand, cb),
    onWindowMaximize: (cb) => subscribe<void>(EV.windowMaximize, cb as () => void),
    onWindowUnmaximize: (cb) => subscribe<void>(EV.windowUnmaximize, cb as () => void),
    onPanelOpenInMain: (cb) => subscribe<FileLocation>(EV.panelOpenInMain, cb),
    onPanelMerge: (cb) => subscribe<PanelConfig>(EV.panelMerge, cb),
    onDocUpdated: (cb) => subscribe<DocSnapshot>(EV.docUpdated, cb),
    onOpenPath: (cb) => subscribe<string>(EV.openPath, cb),
    onTerminalData: (cb) => subscribe<import('@shared/ipc.types').TerminalDataEvent>(EV.terminalData, cb),
    onTerminalExit: (cb) => subscribe<import('@shared/ipc.types').TerminalExitEvent>(EV.terminalExit, cb),
    onAiDelta: (cb) => subscribe<import('@shared/ipc.types').AiChatDeltaEvent>(EV.aiDelta, cb),
    onAiDone: (cb) => subscribe<import('@shared/ipc.types').AiChatDoneEvent>(EV.aiDone, cb),
    onAiError: (cb) => subscribe<import('@shared/ipc.types').AiChatErrorEvent>(EV.aiError, cb),
    onAiAgentStep: (cb) => subscribe<import('@shared/ipc.types').AiAgentStepEvent>(EV.aiAgentStep, cb),
  },
}

contextBridge.exposeInMainWorld('leazy', api)