// 契约类型定义（目标位置：shared/ipc.types.ts）。见 docs/ipc-contract.md。
// 主进程与渲染层共同引用此文件。

/* ---------- 统一返回信封 ---------- */

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export type IpcErrorCode =
  | 'E_PATH_OUT_OF_SCOPE'
  | 'E_NOT_FOUND'
  | 'E_ALREADY_EXISTS'
  | 'E_PERMISSION'
  | 'E_TOO_LARGE'
  | 'E_ENCODING'
  | 'E_CONFLICT'
  | 'E_CANCELLED'
  | 'E_INTERNAL'

export interface IpcError {
  code: IpcErrorCode
  message: string
  detail?: string
}

/* ---------- 基础 ---------- */

export type NodeType = 'file' | 'directory' | 'symlink' | 'other'

export interface DirEntry {
  name: string
  path: string
  type: NodeType
  size: number
  mtime: number
  hidden: boolean
}

/** 删除后返回的撤销记录：主进程把文件暂存到应用回收站。 */
export interface TrashResult {
  undoId: string
  name: string
  path: string
  type: NodeType
}

/** 批量删除结果：一次撤销记录可整体恢复。 */
export interface BatchTrashResult {
  undoId: string
  items: TrashResult[]
}

export interface RestoreResult {
  path: string
  name: string
  /** 批量恢复时实际恢复的条目。 */
  items?: Array<{ path: string; name: string }>
  /** 批量恢复时失败的条目（同名占用等）。 */
  failed?: Array<{ path: string; message: string }>
}

export interface WorkspaceMeta {
  id: string
  name: string
  path: string
  lastOpenedAt: number
}

/* ---------- 读取 ---------- */

export interface ReadTextResult {
  content: string
  encoding: 'utf8' | 'utf8-bom'
  size: number
  truncated: boolean
  readOnly: boolean
}

/* ---------- 事件 ---------- */

export type WatcherEventType = 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir'

export interface WatcherBatch {
  workspaceId: string
  changes: Array<{ type: WatcherEventType; path: string }>
}

export type AppCommand =
  | 'open-workspace'
  | 'open-file'
  | 'new-file'
  | 'new-folder'
  | 'save'
  | 'save-all'
  | 'close-tab'
  | 'next-tab'
  | 'prev-tab'
  | 'refresh'
  | 'find-in-files'
  | 'toggle-theme'
  | 'open-settings'
  | 'open-history'
/* ---------- 搜索 ---------- */

export interface SearchQuery {
  root: string
  pattern: string
  isRegex: boolean
  caseSensitive: boolean
  wholeWord: boolean
  /** 搜索目标：文件内容或文件名。默认为内容。 */
  mode?: 'content' | 'filename'
  /** 用户配置的 Everything 可执行文件路径（everything.exe 或 es.exe）。 */
  everythingPath?: string
  includeGlob?: string
  excludeGlob?: string
  maxResults?: number
}

export interface SearchMatch {
  line: number
  column: number
  length: number
  preview: string
  matchStart: number
  matchEnd: number
}

export interface SearchResultItem {
  path: string
  matches: SearchMatch[]
}

export interface SearchProgress {
  items: SearchResultItem[]
  scanned: number
  total: number
  done: boolean
  /** 实际使用的搜索引擎：Everything 索引、内存内容索引或本地扫描。 */
  engine?: 'everything' | 'filesystem' | 'index'
  /** 使用本地扫描而未能使用索引的原因。 */
  engineHint?: 'no-cli' | 'not-running' | 'unsupported' | 'error'
}

export interface ReplaceQuery {
  root: string
  pattern: string
  replacement: string
  isRegex: boolean
  caseSensitive: boolean
  wholeWord: boolean
  includeGlob?: string
  excludeGlob?: string
}

export interface ReplaceResult {
  replacedFiles: number
  replacedMatches: number
}
/* ---------- 面板窗口 ---------- */

export type PanelType = 'search' | 'workflow' | 'outline' | 'timeline' | 'editor'

export interface PanelConfig {
  type: PanelType
  workspacePath?: string
  workspaceName?: string
  filePath?: string
  fileName?: string
  title: string
}

/** 面板窗口位置/尺寸记忆。 */
export interface PanelBounds {
  x: number
  y: number
  width: number
  height: number
  maximized?: boolean
}

/** 跨窗口文档快照：用于大纲/编辑器面板实时同步。 */
export interface DocSnapshot {
  path: string
  content: string
  dirty: boolean
  updatedAt: number
}
/* ---------- 历史记录 ---------- */

export interface WorkspaceHistoryItem {
  id: string
  name: string
  path: string
  lastOpenedAt: number
}

export interface FileHistoryItem {
  id: string
  path: string
  workspaceId: string | null
  openedAt: number
}

/* ---------- 书签 ---------- */

export type BookmarkKind = 'file' | 'directory' | 'missing'

export interface BookmarkItem {
  id: string
  path: string
  label: string
  kind: BookmarkKind
  createdAt: number
}

export interface BookmarkRootInput {
  root: string
}

export interface BookmarkAddInput {
  root: string
  path: string
  label?: string
}

export interface BookmarkRemoveInput {
  root: string
  path: string
}
/* ---------- Git ---------- */

export interface GitFileChange {
  path: string
  indexStatus: string
  workStatus: string
  staged: boolean
}

export interface GitStatus {
  isRepo: boolean
  branch: string
  ahead: number
  behind: number
  files: GitFileChange[]
}

export interface GitCommit {
  hash: string
  shortHash: string
  author: string
  date: string
  message: string
}

export interface GitBranches {
  current: string
  all: string[]
}
/* ---------- 终端 ---------- */

export interface TerminalDataEvent {
  sessionId: string
  data: string
}

export interface TerminalExitEvent {
  sessionId: string
  code: number | null
}

/* ---------- 符号导航 ---------- */

export type SymbolLocationKind = 'definition' | 'reference'

export interface SymbolLocation {
  path: string
  /** 1-based */
  line: number
  /** 1-based */
  column: number
  length: number
  preview: string
  kind: SymbolLocationKind
}

export interface SymbolQuery {
  root: string
  name: string
  fromPath?: string
  /** 返回上限，默认 200。 */
  limit?: number
}

export interface SymbolSearchResult {
  name: string
  locations: SymbolLocation[]
  scannedFiles: number
  /** 达到返回上限，结果可能不完整。 */
  truncated: boolean
}

/** 在主/面板窗口之间传递的文件位置。 */
export interface FileLocation {
  path: string
  line?: number
  column?: number
}

/* ---------- API Key ---------- */

export type ApiProvider = 'anthropic' | 'openai' | 'custom'

export interface ApiKeyStatus {
  configured: boolean
  provider: ApiProvider | null
  baseUrl: string | null
  /** 用户指定的模型名；null 表示使用服务商默认模型。 */
  model: string | null
  updatedAt: number | null
  encryptionAvailable: boolean
}

export interface ApiKeySaveInput {
  provider: ApiProvider
  apiKey: string
  baseUrl?: string | null
  model?: string | null
}

/* ---------- AI 对话 ---------- */

export type AiChatRole = 'user' | 'assistant'

export interface AiChatMessage {
  role: AiChatRole
  content: string
}

export interface AiChatInput {
  requestId: string
  messages: AiChatMessage[]
}

export interface AiChatDeltaEvent {
  requestId: string
  text: string
}

export interface AiChatDoneEvent {
  requestId: string
  text: string
}

export interface AiChatErrorEvent {
  requestId: string
  message: string
  cancelled?: boolean
}