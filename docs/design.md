# Leazy IDE — 详细技术设计（v0.1）

- 状态：草案（M1 启动前）
- 日期：2026-10-26
- 关联：`README.md`（范围与决策）、`docs/ipc-contract.md`（通道契约）、`prisma/schema.prisma`

> 本文档描述「怎么做」，与 README 的「做什么」互补。所有架构决策以 README §10 已确认项为准。

---

## 1. 概述

Leazy IDE 是一个 Electron 桌面应用：Electron 提供进程模型与系统集成，Next.js（App Router）负责渲染层 UI，Monaco 负责代码编辑，Prisma + SQLite 负责应用状态持久化，ripgrep 负责内容检索。

核心原则：**唯一可信边界在主进程**。文件系统与数据库只由主进程访问，渲染层通过预加载桥的强类型 API 间接调用。

---

## 2. 进程模型与职责边界

| 进程 | 职责 | 权限 |
| --- | --- | --- |
| **主进程 Main**（Node） | 窗口/菜单管理、文件系统、文件监听、搜索、持久化、预览资源协议、系统集成 | 完整 Node，唯一可信 |
| **预加载 Preload** | 用 `contextBridge` 暴露白名单 API；不含业务逻辑 | 受限 Node（仅做桥） |
| **渲染进程 Renderer** | UI、Monaco 编辑、Markdown/图片渲染、前端状态 | 无 Node（`nodeIntegration:false`） |

窗口安全配置（每个 BrowserWindow）：

```
nodeIntegration: false
contextIsolation: true
sandbox: true
webSecurity: true
```

- 所有主进程能力必须经 IPC 暴露，禁止在 preload 里 `require('fs')` 后直传给渲染层。
- 渲染层拿到的只是**普通数据**与**函数句柄**，永远不是 Node 对象。

---

## 3. 目录结构（精确版，以本文档为准）

```
Leazy_IDE/
├─ electron/                       # 桌面外壳（不参与 Next 编译）
│  ├─ main/
│  │  ├─ index.ts                  # 应用入口、生命周期、窗口管理
│  │  ├─ window.ts                 # BrowserWindow 创建与安全配置
│  │  ├─ menu.ts                   # 原生菜单 / 右键菜单
│  │  ├─ protocol.ts               # leazy-file:// 自定义协议注册
│  │  ├─ services/
│  │  │  ├─ fs.service.ts          # 文件系统（读写/增删改移/回收站/校验）
│  │  │  ├─ watcher.service.ts     # chokidar 监听
│  │  │  ├─ search.service.ts      # ripgrep 集成 + 兜底 + 取消
│  │  │  ├─ replace.service.ts     # 跨文件替换
│  │  │  └─ persistence.service.ts # Prisma 客户端封装
│  │  └─ ipc/
│  │     ├─ channels.ts            # 通道名常量（与 shared 同步）
│  │     └─ registry.ts            # ipcMain.handle / 事件推送注册
│  └─ preload/
│     └─ index.ts                  # contextBridge.exposeInMainWorld
├─ src/                            # 渲染层（Next.js）
│  ├─ app/                         # App Router 页面与布局
│  │  ├─ layout.tsx
│  │  └─ page.tsx
│  ├─ components/                  # 组件（PascalCase）
│  │  ├─ FileTree/
│  │  ├─ EditorTabs/
│  │  ├─ EditorPane/               # Monaco 封装
│  │  ├─ PreviewPane/              # 图片 / Markdown 预览
│  │  ├─ SearchPanel/
│  │  └─ StatusBar/
│  ├─ stores/                      # 前端状态（工作区/标签/设置）
│  ├─ hooks/                       # useIpc / useFileTree / useWatcher
│  └─ lib/                         # 工具、类型转换
├─ shared/                         # 主进程与渲染共享
│  ├─ ipc.types.ts                 # 契约类型（见 ipc-contract.md）
│  ├─ channels.ts                  # 通道名常量（单一来源）
│  └─ errors.ts                    # 错误码与错误类
├─ prisma/
│  ├─ schema.prisma
│  └─ migrations/
├─ docs/
│  ├─ design.md                    # 本文档
│  └─ ipc-contract.md
├─ public/
│  └─ icons/                       # kebab-case，24×24/currentColor/2px
├─ next.config.mjs                 # output: 'export'
├─ electron-builder.yml
├─ tsconfig.json
└─ package.json
```

> 说明：README §5 的简化结构已被本结构取代。`shared/` 同时被 Electron 与 Next 引用，需在 `tsconfig` 中配置路径别名避免重复构建。

---

## 4. 模块划分

### 4.1 主进程服务

- **fs.service**：原子读写、目录列举（含排序与类型）、增删改移、回收站删除、路径校验、编码识别、大文件判定。
- **watcher.service**：按工作区 root 建立 chokidar 监听，合并事件后节流推送到渲染层。
- **search.service**：优先调用打包的 `rg`，不可用时退化为 Node 流式扫描；支持取消与分页。
- **replace.service**：先产出「预览 diff」，经用户确认后逐文件应用，记录可撤销清单。
- **persistence.service**：单例 PrismaClient；数据库文件位于 `app.getPath('userData')`。

### 4.2 预加载桥

- 按域分组暴露：`window.leazy.workspace / fs / search / settings / recent / events`。
- 每个方法仅是 `ipcRenderer.invoke` 的薄封装；事件订阅返回取消订阅函数。

### 4.3 渲染层

- **stores**：`workspaceStore`（工作区列表与活动工作区）、`tabsStore`（标签、脏标记、光标）、`settingsStore`（主题、字体、行为）。
- **组件**：FileTree（虚拟化）、EditorTabs、EditorPane（Monaco 生命周期封装）、PreviewPane（图片/Markdown）、SearchPanel、StatusBar。

---

## 5. 关键数据流

### 5.1 打开工作区

1. 渲染层调用 `workspace:open`。
2. 主进程弹出原生目录选择框 → 规范化为绝对真实路径 → 写入 Prisma（Workspace 表）。
3. 主进程建立 watcher，返回工作区元数据。
4. 渲染层文件树调用 `fs:listDir(root)` 渲染根层，其余层级懒加载。

### 5.2 打开文件（编辑 / 预览）

1. 渲染层根据扩展名决定路由：可编辑文本 → EditorPane；图片 → PreviewPane(img)；Markdown → 默认预览、可切源码。
2. 文本经 `fs:readText` 读取（主进程做编码识别与大小判定）；图片由 `leazy-file://` 协议直接加载。
3. 大文件（> 阈值）走只读 + 关闭高亮路径。

### 5.3 编辑与保存

1. Monaco 内容变更 → `tabsStore` 标记 dirty。
2. 保存：`fs:writeFile`（主进程原子写：写临时文件后 rename）。
3. 成功 → 清除 dirty；失败 → 保留 dirty 并提示。

### 5.4 外部变更

1. watcher 捕获 add/change/unlink。
2. 主进程节流（默认 200ms 合并窗口）后推送 `watcher:change`。
3. 渲染层：文件树对应节点刷新；已打开且**非 dirty** 的标签静默重载；dirty 标签提示冲突，不自动覆盖。

### 5.5 搜索 / 替换

1. `search:content` 传入关键词、选项（大小写、正则、include/exclude）、工作区 root。
2. 主进程调用 ripgrep，流式/分批返回结果；支持 `search:cancel`。
3. 替换走 `replace:preview` → 用户确认 → `replace:apply`。

### 5.6 预览

- 图片：主进程注册 `leazy-file://<token>` 自定义协议，仅允许已授权工作区内的文件，防目录穿越。
- Markdown：主进程返回文本，渲染层用 Markdown 渲染库 + 安全过滤（禁用裸 HTML / 脚本）。

---

## 6. IPC 设计原则

详见 `docs/ipc-contract.md`。要点：

- 通道命名 `domain:action`；事件 `domain:event`。
- 统一返回信封：`{ ok: true, data } | { ok: false, error }`，避免抛异常穿过 IPC 丢失信息。
- 所有入参在主进程**校验**（路径、类型、边界）。
- 事件订阅在 preload 侧包一层，返回取消订阅函数，防止监听泄漏。

---

## 7. 文件系统服务细节

- **路径校验（关键安全点）**：对入参 `resolve` 后用 `fs.realpath` 规范化（解析符号链接），再判断是否等于或位于某个已授权工作区根之下；拒绝所有越界路径。
- **授权范围**：工作区根集合 + 临时文件模式中用户显式选择的单个文件路径。两者都记于主进程内存白名单。
- **删除**：一律用 `shell.trashItem`（进系统回收站），不提供永久删除的默认入口。
- **原子写**：写同目录临时文件 → `fsync` → `rename` 覆盖，避免半写坏文件。
- **编码**：默认 UTF-8；检测到 BOM 或非 UTF-8 时提示，MVP 先支持 UTF-8 与 UTF-8 BOM。
- **大文件阈值**：默认 > 5MB 关闭语法高亮并提示；> 20MB 仅只读首屏（可配置）。
- **目录列举**：返回 `{ name, path, type, size, mtime }`，目录在前、按名称排序；隐藏文件按设置过滤。

---

## 8. 搜索服务细节

- **优先 ripgrep**：随应用打包各平台二进制，`asarUnpack` 使其可执行。参数如：`--json`、`--hidden`（按设置）、`--max-filesize`、`-S`/`-i` 等。
- **兜底**：无 rg 时用 Node 递归 + 逐行扫描，限制并发与文件大小。
- **取消**：保留子进程句柄，`search:cancel` 时 kill。
- **分页/限流**：结果分批推送（如每 500 条一批），避免一次性大数组。
- **文件名检索**：可先用固定索引或直接遍历，MVP 用遍历 + 缓存。

---

## 9. 文件监听细节

- 每个工作区 root 一个 chokidar 实例，`ignoreInitial: true`，忽略 `.git`、`node_modules`（可按设置调整）。
- 事件合并：`add`/`change`/`unlink` 在 200ms 窗口内合并为一次批量事件推送。
- 与编辑器协调：见 5.4，**dirty 标签绝不自动覆盖**。
- 关窗 / 关闭工作区时销毁 watcher。

---

## 10. 持久化

- Prisma 使用 SQLite；数据库文件路径在运行时指向 `path.join(app.getPath('userData'), 'leazy.db')`。
- `DATABASE_URL` 于主进程启动早期设置（在 `new PrismaClient()` 之前）。
- 首次启动执行迁移（`prisma migrate deploy` 或以 `db push` 适配），随包分发 `migrations/`。
- 时间字段统一 UTC；本地化在渲染层处理。

---

## 11. 打包与分发

- Next.js 用 `output: 'export'` 生成静态资源，由 Electron 以 `file://` 或自定义协议加载（`app://`）。
- electron-builder 打包；ripgrep 二进制与 Prisma query engine 需 `asarUnpack`。
- **已知风险**：Prisma 在 Electron 打包后 query engine 路径问题；备选方案：改用 `better-sqlite3` 或轻量 Kysely（列为备选，不改变 schema 语义）。
- 目标平台：Windows 优先，macOS / Linux 后续。

---

## 12. 安全模型

- 渲染层无 Node；`contextIsolation` 开、`sandbox` 开。
- 自定义协议仅服务白名单内路径，防目录穿越。
- Markdown 渲染禁用脚本与危险 HTML。
- 无远程内容；不加载外部脚本（CSP 收紧）。
- IPC 入参全量校验；错误信息不泄露本机绝对路径细节给 UI（可脱敏）。

---

## 13. 性能策略

- 文件树与搜索结果**虚拟滚动**。
- 目录懒加载，仅加载展开层。
- 搜索 / 大文件处理放主进程（不阻塞渲染）；重任务可考虑 `utilityProcess`。
- watcher 事件节流合并。
- Monaco 按需加载语言与 worker（避免全语言打包）。

---

## 14. 测试策略

- **单元**：主进程服务（fs 校验、原子写、路径边界）用 Vitest。
- **集成**：IPC 契约（通道入参校验、返回信封）用内存 IPC 模拟。
- **E2E**：Playwright + Electron 启动真实应用，覆盖 M2–M6 验收项。
- 验收以 README §9 清单为准，逐条映射自动化用例。

---

## 15. 里程碑到模块映射

| 里程碑 | 主要产物 |
| --- | --- |
| M1 骨架 | `electron/main/index.ts`、`window.ts`、preload 桥、`registry.ts`、Prisma 初始化、`next.config.mjs`、构建脚本 |
| M2 文件管理 | `fs.service`、`watcher.service`、FileTree、原生菜单/右键 |
| M3 编辑 | `EditorTabs`、`EditorPane`（Monaco）、`fs:readText/writeFile` |
| M4 搜索 | `search.service`、`replace.service`、SearchPanel |
| M5 预览 | `protocol.ts`、PreviewPane（图片/Markdown）、安全过滤 |
| M6 收尾 | 临时文件模式、`settingsStore`、主题 |
| M7+ | 进阶预览、终端、Git、命令面板 |

---

## 16. 风险与备选

| 风险 | 影响 | 备选 |
| --- | --- | --- |
| Prisma 在 Electron 打包后的引擎路径 | 打包失败/运行时找不到 engine | 换 better-sqlite3 / Kysely，schema 语义不变 |
| ripgrep 二进制跨平台打包 | Windows/mac/Linux 需各自二进制 | 无 rg 时走 Node 兜底 |
| Next.js 静态导出与 Electron 协议 | 资源路径、刷新、路由 | 自定义 `app://` 协议 + rewrite |
| 超大目录性能 | 文件树卡顿 | 虚拟滚动 + 懒加载 + 索引缓存 |