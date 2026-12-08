// 渲染层可见的 API 契约（由 preload 实现并暴露到 window.leazy）。
import type {
  AgentApprovalRuleInput,
  AgentAutoApproveRule,
  AgentRollbackPreview,
  AgentRollbackResult,
  AgentRunRecord,
  AiAgentApprovalInput,
  AiAgentStepEvent,
  AiChatDeltaEvent,
  AiChatDoneEvent,
  AiChatErrorEvent,
  AiChatInput,
  ApiKeySaveInput,
  ApiKeyStatus,
  AppCommand,
  BatchTrashResult,
  BookmarkAddInput,
  BookmarkItem,
  BookmarkRemoveInput,
  BookmarkRootInput,
  ChatWindowInput,
  DirEntry,
  DocSnapshot,
  FileHistoryItem,
  FileLocation,
  GitBranches,
  GitCommit,
  GitStatus,
  IpcResult,
  PanelConfig,
  PanelType,
  ReadTextResult,
  RendererLogInput,
  RendererReadyInput,
  ReplaceQuery,
  ReplaceResult,
  RestoreResult,
  SearchProgress,
  SearchQuery,
  SymbolQuery,
  SymbolSearchResult,
  TerminalDataEvent,
  TerminalExitEvent,
  TrashResult,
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
    /** 渲染层完成首帧、进入可交互状态（用于启动耗时基线）。 */
    rendererReady(input: RendererReadyInput): void
  }
  logs: {
    /** 把渲染层错误/未处理 rejection 汇总到主进程本地日志（自动脱敏）。 */
    report(input: RendererLogInput): void
  }
  diagnostics: {
    /** 弹出保存对话框并导出本地诊断 zip；取消返回 null。 */
    export(): Promise<IpcResult<string | null>>
  }
  workspace: {
    /** 弹出目录选择框，只返回路径，不打开工作区。 */
    pick(): Promise<IpcResult<string | null>>
    /** 判断路径是目录还是文件，用于决定“打开工作区”还是“打开文件”，不做授权。 */
    inspect(input: { path: string }): Promise<IpcResult<{ path: string; name: string; type: 'directory' | 'file' | 'other' }>>
    open(input: { path?: string }): Promise<IpcResult<WorkspaceMeta | null>>
    /** 在一个新窗口中打开指定工作区，当前窗口保持不变。 */
    openInNewWindow(input: { path: string }): Promise<IpcResult<void>>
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
    delete(input: { path: string }): Promise<IpcResult<TrashResult>>
    /** 批量删除：一次撤销记录可整体恢复。 */
    deleteMany(input: { paths: string[] }): Promise<IpcResult<BatchTrashResult>>
    restore(input: { undoId: string }): Promise<IpcResult<RestoreResult>>
    /** 弹出目录选择框，返回移动目标。 */
    pickDirectory(input?: { defaultPath?: string }): Promise<IpcResult<string | null>>
    /** 触发原生文件拖放，支持把文件/文件夹拖到资源管理器。 */
    startDrag(paths: string[]): void
    readImage(input: { path: string }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>>
    readDataUrl(input: { path: string; maxBytes?: number }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>>
  }
  settings: {
    all(): Promise<IpcResult<Record<string, string>>>
    get(input: { key: string }): Promise<IpcResult<string | null>>
    set(input: { key: string; value: string }): Promise<IpcResult<void>>
  }
  symbols: {
    /** 跨文件查找符号定义。 */
    definition(input: SymbolQuery): Promise<IpcResult<SymbolSearchResult>>
    /** 跨文件查找符号引用。 */
    references(input: SymbolQuery): Promise<IpcResult<SymbolSearchResult>>
  }
  secrets: {
    status(): Promise<IpcResult<ApiKeyStatus>>
    /** 使用系统安全存储加密保存 API Key，明文不回传渲染层。 */
    save(input: ApiKeySaveInput): Promise<IpcResult<ApiKeyStatus>>
    clear(): Promise<IpcResult<ApiKeyStatus>>
  }
  ai: {
    /** 发起一次对话；返回后由 ai:delta / ai:done / ai:error 事件流式推送。 */
    chat(input: AiChatInput): Promise<IpcResult<{ requestId: string }>>
    cancel(requestId: string): Promise<IpcResult<void>>
    /** Agent 模式：确认或拒绝一次需要审批的工具调用。 */
    approve(input: AiAgentApprovalInput): Promise<IpcResult<void>>
  }
  chat: {
    /** 把指定会话拉出为独立窗口；同一会话已打开时聚焦已有窗口。 */
    openWindow(input: ChatWindowInput): Promise<IpcResult<void>>
  }
  agent: {
    /** Agent 自动批准规则（持久化 + 本次会话）。 */
    rulesList(): Promise<IpcResult<AgentAutoApproveRule[]>>
    rulesAdd(input: AgentApprovalRuleInput): Promise<IpcResult<AgentAutoApproveRule>>
    rulesRemove(id: string): Promise<IpcResult<void>>
    /** 最近的 Agent 运行记录；可按工作区过滤。 */
    runsList(input?: { workspacePath?: string | null }): Promise<IpcResult<AgentRunRecord[]>>
    /** 回滚前预览将被恢复/删除的文件。 */
    rollbackPreview(input: { runId: string }): Promise<IpcResult<AgentRollbackPreview>>
    /** 回滚指定 Agent 运行对工作区文件所做的改动。 */
    rollbackRun(input: { runId: string }): Promise<IpcResult<AgentRollbackResult>>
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
    /** 光标是否已离开本窗口（拖拽分离用）。 */
    isCursorOutside(): Promise<IpcResult<boolean>>
  }
  doc: {
    /** 发布文档最新内容，主进程转发给其他窗口。 */
    publish(input: { path: string; content: string; dirty: boolean }): Promise<IpcResult<void>>
    /** 读取其他窗口留下的未保存快照。 */
    get(input: { path: string }): Promise<IpcResult<DocSnapshot | null>>
  }
  panel: {
    create(input: { type: PanelType; workspacePath?: string; workspaceName?: string; filePath?: string; fileName?: string }): Promise<IpcResult<void>>
    getConfig(): Promise<IpcResult<PanelConfig | null>>
    openInMain(input: FileLocation): Promise<IpcResult<void>>
    /** 把当前面板窗口合并回所属主窗口。 */
    merge(): Promise<IpcResult<void>>
  }
  history: {
    workspaces(): Promise<IpcResult<WorkspaceHistoryItem[]>>
    files(): Promise<IpcResult<FileHistoryItem[]>>
    addFile(input: { path: string; workspaceId?: string }): Promise<IpcResult<void>>
    removeWorkspace(input: { id: string }): Promise<IpcResult<void>>
    removeFile(input: { id: string }): Promise<IpcResult<void>>
  }
  bookmarks: {
    list(input: BookmarkRootInput): Promise<IpcResult<BookmarkItem[]>>
    add(input: BookmarkAddInput): Promise<IpcResult<void>>
    remove(input: BookmarkRemoveInput): Promise<IpcResult<void>>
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
    onPanelOpenInMain(cb: (location: FileLocation) => void): () => void
    onPanelMerge(cb: (config: PanelConfig) => void): () => void
    onDocUpdated(cb: (snapshot: DocSnapshot) => void): () => void
    onOpenPath(cb: (path: string) => void): () => void
    onTerminalData(cb: (payload: TerminalDataEvent) => void): () => void
    onTerminalExit(cb: (payload: TerminalExitEvent) => void): () => void
    onAiDelta(cb: (payload: AiChatDeltaEvent) => void): () => void
    onAiDone(cb: (payload: AiChatDoneEvent) => void): () => void
    onAiError(cb: (payload: AiChatErrorEvent) => void): () => void
    onAiAgentStep(cb: (payload: AiAgentStepEvent) => void): () => void
  }
}

declare global {
  interface Window {
    leazy: LeazyApi
  }
}