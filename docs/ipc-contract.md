# Leazy IDE — IPC 通道契约（v0.2，已同步代码现状）

- 状态：**与代码同步**（2026-11-28 依据 `shared/channels.ts`、`shared/ipc.types.ts`、`shared/api.ts`、`electron/preload/index.ts`、`electron/main/ipc/registry.ts` 校准）
- 关联：`shared/ipc.types.ts`（契约类型落地位置）、`shared/channels.ts`（通道名单一来源）、`shared/api.ts`（渲染层可见 API）、`docs/design.md`
- 原则：**契约先行**。主进程与渲染层共同引用本契约类型，任一侧改动必须同步此文档。

> v0.1 → v0.2 主要变化：搜索从「流式事件 + 预览/应用两段替换」改为**单次 invoke 返回全量结果**；新增 `window` / `panel` / `history` 三个域与 `workspace:openFile`、`fs:readImage`；`AppCommand` 扩充；事件清单调整（移除 `search:result`/`search:done`，新增窗口与面板事件）。

---

## 1. 命名规范

| 类型 | 形式 | 示例 |
| --- | --- | --- |
| 请求/响应（invoke/handle） | `domain:action` | `fs:readText` |
| 主进程 → 渲染层事件 | `domain:event` | `watcher:change` |
| 域（domain） | 小写单词 | `app` / `workspace` / `fs` / `settings` / `search` / `window` / `panel` / `history` |

- 通道名常量集中在 `shared/channels.ts`（`CH` 为 invoke 通道、`EV` 为事件通道），禁止在业务代码里硬编码字符串。
- 渲染层仅通过 `window.leazy`（类型见 `shared/api.ts` 的 `LeazyApi`）访问，禁止直接 `ipcRenderer`。

---

## 2. 统一返回信封

所有 `invoke` 一律返回信封对象，不抛裸异常。辅助函数在 `shared/errors.ts`（`ok` / `fail` / `failFromError`）：

```ts
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export interface IpcError {
  code: IpcErrorCode
  message: string      // 面向用户、可脱敏（不含绝对路径等敏感细节）
  detail?: string      // 面向开发，仅开发模式透出
}

export type IpcErrorCode =
  | 'E_PATH_OUT_OF_SCOPE'   // 路径越界（不在授权工作区/文件内）
  | 'E_NOT_FOUND'
  | 'E_ALREADY_EXISTS'
  | 'E_PERMISSION'
  | 'E_TOO_LARGE'           // 超大文件阈值
  | 'E_ENCODING'            // 编码不被支持
  | 'E_CONFLICT'            // 外部变更与脏数据冲突
  | 'E_CANCELLED'
  | 'E_INTERNAL';
```

---

## 3. 通道清单（invoke / handle，均已注册）

> 下表为 `registry.ts` 中**实际注册**的 handler。`shared/channels.ts` 里另有个别声明但**尚未接线**的通道，见 §3.9。

### 3.1 app

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `app:ping` | `void` | `string`（`'pong'`） | 连通性自检 |
| `app:showInFolder` | `{ path: string }` | `void` | 系统资源管理器中显示 |
| `app:openExternal` | `{ url: string }` | `void` | 仅允许 `http(s)://`，正则白名单校验后交 `shell.openExternal` |

### 3.2 workspace

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `workspace:open` | `{ path?: string }` | `WorkspaceMeta \| null` | 打开工作区；无 path 时弹原生选择框；成功后自动启动 watcher；null 表示用户取消 |
| `workspace:openFile` | `void` | `string \| null` | 临时文件模式：弹文件选择框，返回单个文件路径（不建 watcher、不入工作区白名单） |
| `workspace:list` | `void` | `WorkspaceMeta[]` | 当前已打开工作区 |
| `workspace:close` | `{ id: string }` | `void` | 关闭（先 `watcher.stopWatching`，再移除授权） |
| `workspace:forget` | `{ id: string }` | `void` | 从历史移除，不删磁盘（同时停 watcher） |

### 3.3 fs

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `fs:listDir` | `{ path: string; includeHidden?: boolean }` | `DirEntry[]` | 目录列举（懒加载单层） |
| `fs:stat` | `{ path: string }` | `DirEntry` | 元信息 |
| `fs:readText` | `{ path: string }` | `ReadTextResult` | 读取文本（含编码 / 是否截断 / 是否建议只读） |
| `fs:writeFile` | `{ path: string; content: string }` | `{ mtime: number }` | 原子写 |
| `fs:createFile` | `{ dir: string; name: string }` | `DirEntry` | 新建文件 |
| `fs:createDir` | `{ dir: string; name: string }` | `DirEntry` | 新建文件夹 |
| `fs:rename` | `{ path: string; newName: string }` | `DirEntry` | 重命名 |
| `fs:move` | `{ from: string; toDir: string }` | `DirEntry` | 移动 |
| `fs:copy` | `{ from: string; toDir: string }` | `DirEntry` | 复制（递归） |
| `fs:delete` | `{ path: string }` | `void` | 删除到系统回收站 |
| `fs:readImage` | `{ path: string }` | `{ dataUrl: string; mime: string; size: number }` | 读取图片为 dataURL，供 PreviewPane 渲染 |

### 3.4 settings

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `settings:all` | `void` | `Record<string, string>` | 全部设置 |
| `settings:get` | `{ key: string }` | `string \| null` | 取单项 |
| `settings:set` | `{ key: string; value: string }` | `void` | 写单项 |

### 3.5 search / replace（单次调用，非流式）

> 与 v0.1 的关键差异：**没有** `searchId`、**没有**流式事件推送，也**没有**「预览→确认→应用」的两段替换。检索与替换都是一次 `invoke` 返回完整结果。

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `search:find` | `SearchQuery` | `SearchProgress` | 内容检索；同步遍历后一次性返回 `{ items, scanned, total, done: true }` |
| `search:replace` | `ReplaceQuery` | `ReplaceResult` | 跨文件替换并直接落盘，返回 `{ replacedFiles, replacedMatches }` |

实现要点（`search.service.ts`）：默认排除 `node_modules`/`.git`/`.next`/`dist`/`dist-electron`/`.cache`/`out`；仅扫描已知文本扩展名；单文件上限 2MB、单文件最多 200 条匹配、默认 `maxResults` 1000；`includeGlob`/`excludeGlob` 为逗号分隔字符串。

### 3.6 window（无边框窗口控制）

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `window:minimize` | `void` | `void` | 最小化主窗口 |
| `window:toggleMaximize` | `void` | `void` | 切换最大化 / 还原 |
| `window:close` | `void` | `void` | 关闭窗口 |
| `window:isMaximized` | `void` | `boolean` | 查询是否最大化 |

### 3.7 panel（独立面板窗口）

面板是独立的 `BrowserWindow`，加载 `/panel` 路由；配置按 `webContents.id` 存于主进程内存。

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `panel:create` | `{ type; workspacePath?; workspaceName?; filePath?; fileName? }` | `void` | 创建面板窗口（`PanelType = 'search' \| 'workflow' \| 'outline' \| 'timeline' \| 'editor'`） |
| `panel:getConfig` | `void`（以 sender 识别） | `PanelConfig \| null` | 面板窗口自身取回配置 |
| `panel:openInMain` | `path: string`（作为裸参数） | `void` | 面板把某路径送到主窗口打开（经事件 `panel:openInMain` 转发） |

### 3.8 history（最近工作区 / 最近文件）

底层为 Prisma 的 `Workspace` 与 `RecentFile` 表（经 `persistence.service.ts`）。

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `history:workspaces` | `void` | `WorkspaceHistoryItem[]` | 最近工作区（默认 limit 20，按 `lastOpenedAt` 倒序） |
| `history:files` | `void` | `FileHistoryItem[]` | 最近文件（默认 limit 50，按 `openedAt` 倒序） |
| `history:addFile` | `{ path: string; workspaceId?: string }` | `void` | 记录打开的文件 |
| `history:removeWorkspace` | `{ id: string }` | `void` | 删除一条工作区历史 |
| `history:removeFile` | `{ id: string }` | `void` | 删除一条文件历史 |

### 3.9 ai（流式对话）

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `ai:chat` | `AiChatInput` | `{ requestId: string }` | 立即返回；正文通过 `ai:delta` / `ai:done` / `ai:error` 推送。API Key 只在主进程解密使用 |
| `ai:cancel` | `{ requestId: string }` | `void` | 中止一次进行中的请求 |

> 服务商与模型来自 `secrets` 域保存的配置：Anthropic 走 Messages API，OpenAI / 自定义走 OpenAI 兼容的 `/chat/completions`。

---

## 4. 事件清单（main → renderer）

订阅由 preload 的 `subscribe` 包装，返回取消订阅函数，防止监听泄漏。

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `watcher:change` | `WatcherBatch` | 文件增/改/删批量事件（已节流） |
| `watcher:ready` | `{ workspaceId: string }` | watcher 就绪 |
| `app:command` | `{ command: AppCommand }` | 菜单/快捷键命令下发 |
| `window:maximize` | `void` | 窗口已最大化（含主窗口与面板窗口） |
| `window:unmaximize` | `void` | 窗口已还原 |
| `panel:openInMain` | `string`（路径） | 面板请求主窗口打开某路径 |
| `app:openPath` | `string`（路径） | 启动参数 / 二次启动带入的待打开路径 |
| `ai:delta` | `AiChatDeltaEvent` | 一段增量文本 |
| `ai:done` | `AiChatDoneEvent` | 回复完成，携带完整文本 |
| `ai:error` | `AiChatErrorEvent` | 请求失败或被取消 |

> v0.1 的 `search:result` / `search:done` / `workspace:removed` 事件在当前代码中**未使用**（检索改为单次 invoke），对应常量已从 `EV` 中移除。

---

## 5. 类型定义（落地在 `shared/ipc.types.ts`）

```ts
/* ---------- 基础 ---------- */
export type NodeType = 'file' | 'directory' | 'symlink' | 'other';

export interface DirEntry {
  name: string;
  path: string;
  type: NodeType;
  size: number;       // bytes
  mtime: number;      // epoch ms
  hidden: boolean;
}

export interface WorkspaceMeta {
  id: string;
  name: string;
  path: string;       // 绝对真实路径
  lastOpenedAt: number;
}

export interface RecentFileMeta {
  path: string;
  workspaceId?: string;
  openedAt: number;
}

/* ---------- AI 对话 ---------- */

export type AiChatRole = 'user' | 'assistant';

export interface AiChatMessage {
  role: AiChatRole;
  content: string;
}

export interface AiChatInput {
  requestId: string;
  messages: AiChatMessage[];
}

export interface AiChatDeltaEvent { requestId: string; text: string }
export interface AiChatDoneEvent { requestId: string; text: string }
export interface AiChatErrorEvent { requestId: string; message: string; cancelled?: boolean }


/* ---------- 读取 ---------- */
export interface ReadTextResult {
  content: string;
  encoding: 'utf8' | 'utf8-bom';
  size: number;
  truncated: boolean;  // 是否因超阈值被截断
  readOnly: boolean;   // 是否建议只读（大文件等）
}

/* ---------- 搜索（单次返回） ---------- */
export interface SearchQuery {
  root: string;
  pattern: string;          // v0.1 为 keyword
  isRegex: boolean;         // 现为必填
  caseSensitive: boolean;   // 现为必填
  wholeWord: boolean;       // 现为必填
  includeGlob?: string;     // 逗号分隔（v0.1 为 glob 数组）
  excludeGlob?: string;     // 逗号分隔（v0.1 为 glob 数组）
  maxResults?: number;
}

export interface SearchMatch {
  line: number;         // 1-based
  column: number;       // 1-based
  length: number;
  preview: string;
  matchStart: number;   // 行内偏移
  matchEnd: number;
}

export interface SearchResultItem {
  path: string;
  matches: SearchMatch[];
}

export interface SearchProgress {
  items: SearchResultItem[];
  scanned: number;
  total: number;
  done: boolean;        // 当前实现恒为 true（一次性返回）
}

export interface ReplaceQuery {
  root: string;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  includeGlob?: string;
  excludeGlob?: string;
}

export interface ReplaceResult {
  replacedFiles: number;
  replacedMatches: number;
}

/* ---------- 面板窗口 ---------- */
export type PanelType = 'search' | 'workflow' | 'outline' | 'timeline' | 'editor';

export interface PanelConfig {
  type: PanelType;
  workspacePath?: string;
  workspaceName?: string;
  filePath?: string;
  fileName?: string;
  title: string;
}

/* ---------- 历史记录 ---------- */
export interface WorkspaceHistoryItem {
  id: string;
  name: string;
  path: string;
  lastOpenedAt: number;
}

export interface FileHistoryItem {
  id: string;
  path: string;
  workspaceId: string | null;
  openedAt: number;
}

/* ---------- 监听事件 ---------- */
export type WatcherEventType = 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir';

export interface WatcherBatch {
  workspaceId: string;
  changes: Array<{ type: WatcherEventType; path: string }>;
}

/* ---------- 命令 ---------- */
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
  | 'open-settings';
```

---

## 6. preload 暴露面（`window.leazy`，落地在 `shared/api.ts`）

```ts
export interface LeazyApi {
  ping(): Promise<IpcResult<string>>;
  app: {
    showInFolder(input: { path: string }): Promise<IpcResult<void>>;
    openExternal(input: { url: string }): Promise<IpcResult<void>>;
  };
  workspace: {
    open(input: { path?: string }): Promise<IpcResult<WorkspaceMeta | null>>;
    openFile(): Promise<IpcResult<string | null>>;
    list(): Promise<IpcResult<WorkspaceMeta[]>>;
    close(input: { id: string }): Promise<IpcResult<void>>;
    forget(input: { id: string }): Promise<IpcResult<void>>;
  };
  fs: {
    listDir(input: { path: string; includeHidden?: boolean }): Promise<IpcResult<DirEntry[]>>;
    stat(input: { path: string }): Promise<IpcResult<DirEntry>>;
    readText(input: { path: string }): Promise<IpcResult<ReadTextResult>>;
    writeFile(input: { path: string; content: string }): Promise<IpcResult<{ mtime: number }>>;
    createFile(input: { dir: string; name: string }): Promise<IpcResult<DirEntry>>;
    createDir(input: { dir: string; name: string }): Promise<IpcResult<DirEntry>>;
    rename(input: { path: string; newName: string }): Promise<IpcResult<DirEntry>>;
    move(input: { from: string; toDir: string }): Promise<IpcResult<DirEntry>>;
    copy(input: { from: string; toDir: string }): Promise<IpcResult<DirEntry>>;
    delete(input: { path: string }): Promise<IpcResult<void>>;
    readImage(input: { path: string }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>>;
  };
  settings: {
    all(): Promise<IpcResult<Record<string, string>>>;
    get(input: { key: string }): Promise<IpcResult<string | null>>;
    set(input: { key: string; value: string }): Promise<IpcResult<void>>;
  };
  search: {
    find(input: SearchQuery): Promise<IpcResult<SearchProgress>>;
    replace(input: ReplaceQuery): Promise<IpcResult<ReplaceResult>>;
  };
  window: {
    minimize(): Promise<IpcResult<void>>;
    toggleMaximize(): Promise<IpcResult<void>>;
    close(): Promise<IpcResult<void>>;
    isMaximized(): Promise<IpcResult<boolean>>;
  };
  panel: {
    create(input: { type: PanelType; workspacePath?: string; workspaceName?: string; filePath?: string; fileName?: string }): Promise<IpcResult<void>>;
    getConfig(): Promise<IpcResult<PanelConfig | null>>;
    openInMain(path: string): Promise<IpcResult<void>>;
  };
  history: {
    workspaces(): Promise<IpcResult<WorkspaceHistoryItem[]>>;
    files(): Promise<IpcResult<FileHistoryItem[]>>;
    addFile(input: { path: string; workspaceId?: string }): Promise<IpcResult<void>>;
    removeWorkspace(input: { id: string }): Promise<IpcResult<void>>;
    removeFile(input: { id: string }): Promise<IpcResult<void>>;
  };
  events: {
    onWatcherChange(cb: (batch: WatcherBatch) => void): () => void;
    onWatcherReady(cb: (payload: { workspaceId: string }) => void): () => void;
    onCommand(cb: (payload: { command: AppCommand }) => void): () => void;
    onWindowMaximize(cb: () => void): () => void;
    onWindowUnmaximize(cb: () => void): () => void;
    onPanelOpenInMain(cb: (path: string) => void): () => void;
    onOpenPath(cb: (path: string) => void): () => void;
  };
}

declare global {
  interface Window { leazy: LeazyApi }
}
```

---

## 7. 交互时序示例

**打开工作区**

```
Renderer            Preload            Main
  |-- workspace.open -->|                 |
  |                      |-- invoke ----->|  弹选择框 / realpath / 校验
  |                      |                |  Prisma upsert Workspace
  |                      |                |  建立 watcher
  |                      |<-- IpcResult --|  { WorkspaceMeta }
  |<-- WorkspaceMeta ----|                 |
  |-- fs.listDir(root) ------------------->|  返回一层 DirEntry[]
```

**检索（单次返回）**

```
Renderer -- search.find(SearchQuery) --> Main: 校验授权 → 同步遍历 → 返回 { ok, data: SearchProgress }
（无中间事件；大工作区时此调用为一次性长任务，UI 需自行处理等待态）
```

**面板把路径送回主窗口**

```
Panel -- panel.openInMain(path) --> Main: 找到主窗口 → send(EV.panelOpenInMain, path)
Main  -- panel:openInMain --------> Renderer(主窗口): 打开该文件
```

---

## 8. 兼容性与演进

- 契约字段**只增不改语义**；破坏性变更需升级 `v` 号并同步文档（本次 v0.1 → v0.2 即为一次破坏性变更：搜索模型重做）。
- 新增通道须同时更新：`shared/channels.ts`、`shared/ipc.types.ts`、`shared/api.ts`、本文件、`electron/preload/index.ts`、`electron/main/ipc/registry.ts`。
- 渲染层仅通过 `window.leazy` 访问，禁止直接 `ipcRenderer`。
