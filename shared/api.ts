// 渲染层可见的 API 契约（由 preload 实现并暴露到 window.leazy）。
import type {
  AppCommand,
  DirEntry,
  FileHistoryItem,
  GitBranches,
  GitCommit,
  GitStatus,
  IpcResult,
  PanelConfig,
  PanelType,
  ReadTextResult,
  ReplaceQuery,
  ReplaceResult,
  SearchProgress,
  SearchQuery,
  TerminalDataEvent,
  TerminalExitEvent,
  WatcherBatch,
  WorkspaceHistoryItem,
  WorkspaceMeta,
} from './ipc.types'

export interface LeazyApi {
  ping(): Promise<IpcResult<string>>
  app: {
    showInFolder(input: { path: string }): Promise<IpcResult<void>>
    openExternal(input: { url: string }): Promise<IpcResult<void>>
    openPath(input: { path: string }): Promise<IpcResult<void>>
    /** 弹出文件选择框，让用户定位 everything.exe / es.exe。 */
    pickEverything(): Promise<IpcResult<string | null>>
    /** 下载 Everything 官方命令行工具 es.exe（一次性，约 500 KB）。 */
    installEverythingCli(): Promise<IpcResult<string>>
    /** 启动用户选择的 Everything（最小化），以便通过 IPC 查询索引。 */
    startEverything(input: { path?: string }): Promise<IpcResult<void>>
  }
  workspace: {
    open(input: { path?: string }): Promise<IpcResult<WorkspaceMeta | null>>
    openFile(): Promise<IpcResult<string | null>>
    list(): Promise<IpcResult<WorkspaceMeta[]>>
    close(input: { id: string }): Promise<IpcResult<void>>
    forget(input: { id: string }): Promise<IpcResult<void>>
  }
  fs: {
    listDir(input: { path: string; includeHidden?: boolean }): Promise<IpcResult<DirEntry[]>>
    stat(input: { path: string }): Promise<IpcResult<DirEntry>>
    readText(input: { path: string }): Promise<IpcResult<ReadTextResult>>
    writeFile(input: { path: string; content: string }): Promise<IpcResult<{ mtime: number }>>
    createFile(input: { dir: string; name: string }): Promise<IpcResult<DirEntry>>
    createDir(input: { dir: string; name: string }): Promise<IpcResult<DirEntry>>
    rename(input: { path: string; newName: string }): Promise<IpcResult<DirEntry>>
    move(input: { from: string; toDir: string }): Promise<IpcResult<DirEntry>>
    copy(input: { from: string; toDir: string }): Promise<IpcResult<DirEntry>>
    delete(input: { path: string }): Promise<IpcResult<void>>
    readImage(input: { path: string }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>>
    readDataUrl(input: { path: string; maxBytes?: number }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>>
  }
  settings: {
    all(): Promise<IpcResult<Record<string, string>>>
    get(input: { key: string }): Promise<IpcResult<string | null>>
    set(input: { key: string; value: string }): Promise<IpcResult<void>>
  }
  search: {
    find(input: SearchQuery): Promise<IpcResult<SearchProgress>>
    replace(input: ReplaceQuery): Promise<IpcResult<ReplaceResult>>
  }
  window: {
    minimize(): Promise<IpcResult<void>>
    toggleMaximize(): Promise<IpcResult<void>>
    close(): Promise<IpcResult<void>>
    isMaximized(): Promise<IpcResult<boolean>>
  }
  panel: {
    create(input: { type: PanelType; workspacePath?: string; workspaceName?: string; filePath?: string; fileName?: string }): Promise<IpcResult<void>>
    getConfig(): Promise<IpcResult<PanelConfig | null>>
    openInMain(path: string): Promise<IpcResult<void>>
  }
  history: {
    workspaces(): Promise<IpcResult<WorkspaceHistoryItem[]>>
    files(): Promise<IpcResult<FileHistoryItem[]>>
    addFile(input: { path: string; workspaceId?: string }): Promise<IpcResult<void>>
    removeWorkspace(input: { id: string }): Promise<IpcResult<void>>
    removeFile(input: { id: string }): Promise<IpcResult<void>>
  }
  git: {
    status(input: { cwd: string }): Promise<IpcResult<GitStatus>>
    log(input: { cwd: string; limit?: number }): Promise<IpcResult<GitCommit[]>>
    diff(input: { cwd: string; path?: string; staged?: boolean }): Promise<IpcResult<string>>
    stage(input: { cwd: string; paths: string[] }): Promise<IpcResult<void>>
    unstage(input: { cwd: string; paths: string[] }): Promise<IpcResult<void>>
    commit(input: { cwd: string; message: string }): Promise<IpcResult<void>>
    branches(input: { cwd: string }): Promise<IpcResult<GitBranches>>
    checkout(input: { cwd: string; branch: string }): Promise<IpcResult<void>>
  }
  terminal: {
    create(input: { cwd: string }): Promise<IpcResult<{ sessionId: string }>>
    write(input: { sessionId: string; data: string }): Promise<IpcResult<void>>
    dispose(input: { sessionId: string }): Promise<IpcResult<void>>
  }
  events: {
    onWatcherChange(cb: (batch: WatcherBatch) => void): () => void
    onWatcherReady(cb: (payload: { workspaceId: string }) => void): () => void
    onCommand(cb: (payload: { command: AppCommand }) => void): () => void
    onWindowMaximize(cb: () => void): () => void
    onWindowUnmaximize(cb: () => void): () => void
    onPanelOpenInMain(cb: (path: string) => void): () => void
    onOpenPath(cb: (path: string) => void): () => void
    onTerminalData(cb: (payload: TerminalDataEvent) => void): () => void
    onTerminalExit(cb: (payload: TerminalExitEvent) => void): () => void
  }
}

declare global {
  interface Window {
    leazy: LeazyApi
  }
}