# Leazy IDE

> 一款**本地优先**的桌面级 IDE + 文件管理器，核心愿景是「**能查看并兼容大部分文件**」。

Leazy IDE 将「文件管理器 + 代码编辑器」合二为一：系统文件管理器看不了代码，专业 IDE 管不了杂类文件。Leazy IDE 同时覆盖两端——本地运行、离线可用、打开即用。

---

## 功能概览

| 模块 | 功能 | 状态 |
| --- | --- | --- |
| **文件管理** | 打开工作区、树形文件列表（展开/折叠/懒加载）、新建文件/文件夹、重命名、删除（应用内回收站）、多选批量删除/移动、树内拖拽移动、文件比较（diff）、收藏/书签、Alt+拖动拖出到系统资源管理器、文件变更监听自动刷新 | ✅ |
| **工作区** | 打开工作区时选择当前窗口或新窗口，空窗口直接打开 | ✅ |
| **代码编辑** | Monaco Editor 多标签页、语法高亮、未保存标记、Ctrl+S 保存、语言自动检测 | ✅ |
| **自定义标题栏** | 无边框窗口 + 自定义标题栏（菜单 + 工具按钮 + 窗口控制一体化），可拖拽移动 | ✅ |
| **模块拖出** | 搜索/工作流/大纲/时间线/编辑器可拖出为独立 Electron 窗口；支持点击或拖拽标题分离、窗口位置尺寸记忆、面板↔主窗口内容实时同步、一键合并回主窗口、跨窗口打开文件联动；面板按工作区归属主窗口，随主窗口最小化/关闭 | ✅ |
| **全局搜索** | 递归扫描 + 内容搜索 + 批量替换，支持正则/大小写/全词/glob 过滤；内存内容索引加速重复搜索，文件变更后自动失效 | ✅ |
| **文件预览** | 图片（缩放/拖拽）、Markdown（源码/预览/并排切换） | ✅ |
| **工作流视图** | 侧边栏流程列表（状态点/动作数/新建流程）+ 流程标签页画布编辑 | ✅ |
| **统一标签页** | 文件 / 文件夹 / 工作流 / 历史 / 文件比较均为独立标签，支持切换、关闭、拖拽排序与拖出 | ✅ |
| **原生菜单** | 文件 / 编辑 / 视图 / 历史 / 标签 / 帮助菜单，快捷键直达 | ✅ |
| **活动栏 + 侧边面板** | 活动栏入口：资源管理器（文件树 + 收藏 + 大纲 + 时间线）/ 查找 / 工作流 / 源代码管理 | ✅ |
| **大纲面板** | 从当前编辑器提取符号（函数/类/接口/常量），支持 TS/JS/Python/Go/Rust | ✅ |
| **时间线面板** | 按修改时间排序展示工作区最近 50 个文件 | ✅ |
| **设置面板** | 主题、自定义强调色、文件图标主题、字体大小、自动换行、小地图、缩进、显示隐藏文件，SQLite 持久化；内嵌模型 API Key 配置入口 | ✅ |
| **主题与外观** | 11 套主题预设（暖橙 / VS Code 蓝 / 纸感 / Darcula / IntelliJ / Solarized / One Dark），CSS 变量驱动，Monaco 与终端同步；支持自定义强调色与单色/彩色图标主题，SQLite 持久化 | ✅ |
| **临时文件模式** | 不挂载工作区直接打开单文件编辑 | ✅ |
| **SVG 图标** | 全量 SVG 图标组件库（30+ 图标），按文件扩展名显示类型图标，支持按类型着色的彩色图标主题 | ✅ |
| **命令面板** | Ctrl+Shift+P，模糊匹配 + 键盘导航，平台化快捷键提示（⌘/Ctrl），支持按快捷键查找 | ✅ |
| **Git 集成** | 分支切换、变更暂存/取消暂存、提交、历史查看 | ✅ |
| **内置终端** | xterm.js 渲染 + 主进程 shell 流式会话 | ✅ |
| **进阶预览** | PDF 内嵌查看、音视频流式播放、Office 系统打开降级 | ✅ |
| **编辑器增强** | 多光标、代码片段、工作区路径补全、Ctrl+H 查找替换、视图状态记忆、跨文件跳转定义（F12 / Ctrl+Click）、引用查找（Shift+F12，分组可折叠结果弹窗） | ✅ |
| **底部面板** | 终端（真实 xterm 会话）/ 调试 / 报错标签、收起展开、拖拽调高、Ctrl+` 切换、偏好持久化 | ✅ |
| **交互细节** | 撤销 Toast、统一焦点陷阱、32px 点击区域、空状态插画、加载骨架屏、动效 token 与 180ms 主题过渡 | ✅ |
| **导航与布局** | 编辑器面包屑（点击目录以标签页打开）；侧栏宽度拖拽调整（双击复位 + 键盘微调），SQLite 持久化 | ✅ |
| **模型接入** | Anthropic / OpenAI / 自定义兼容接口的 API Key 配置；内置 Laezy 对话窗口，流式回复、可停止/清空；主进程 safeStorage 加密存储，不向渲染层返回明文 | ✅ |
| **工程质量** | Vitest 单元测试（56 用例）、GitHub Actions CI、electron-builder 打包 | ✅ |

---

## 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 桌面外壳 | Electron 33 | 主进程 Node.js，无边框窗口 + 多窗口 |
| 前端框架 | Next.js 14 (App Router) + React 18 | 渲染层 UI，静态导出 |
| 语言 | TypeScript 5.6 | 全量 TS，IPC 契约强类型 |
| 样式 | Tailwind CSS 3.4 | 主题 token 驱动 11 套主题预设 + 自定义强调色 |
| 编辑器 | Monaco Editor（@monaco-editor/react 4.7） | VS Code 同款内核，本地加载 |
| 文件监听 | chokidar 6 | 工作区外部改动实时同步 |
| 持久化 | Prisma 5 + SQLite | 应用状态存储（工作区/设置/最近文件） |
| 构建 | esbuild | Electron 主进程/预加载打包 |
| 测试 | Vitest 2 | 纯函数与解析逻辑单元测试 |
| 打包 | electron-builder 26 | Windows NSIS 安装包 + 目录版 |

---

## 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│ 渲染进程 Renderer                                            │
│  Next.js + React + Tailwind + Monaco                         │
│  标题栏 · 活动栏 · 文件树 · 编辑器 · 大纲 · 时间线 · 搜索     │
│  ── 只经预加载桥调用能力，绝不直接触碰 Node / 文件系统 ──       │
└───────────────────────────▲─────────────────────────────────┘
                            │  contextBridge 暴露的强类型 API
┌───────────────────────────┴─────────────────────────────────┐
│ 预加载 Preload (contextIsolation: true, nodeIntegration: off)│
└───────────────────────────▲─────────────────────────────────┘
                            │  IPC (invoke / handle，契约化)
┌───────────────────────────┴─────────────────────────────────┐
│ 主进程 Main (Node.js)                                        │
│  · fs.service       读写 / 增删改移 / 回收站                  │
│  · watcher.service  chokidar 监听工作区（200ms 事件节流）      │
│  · workspace.service 工作区管理 + 路径授权                    │
│  · search.service   递归扫描 + 内存内容索引 + 批量替换            │
│  · persistence      Prisma + SQLite                           │
│  · doc-sync.service 多窗口文档快照同步（120ms 节流）          │
│  · panel-bounds     面板窗口位置/尺寸记忆                     │
│  · window           主窗口 + 面板子窗口（按工作区归属）       │
│  · 原生菜单 / 多窗口 / 窗口控制 IPC                           │
└─────────────────────────────────────────────────────────────┘
```

### 安全底线

- 渲染进程 `nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`
- 所有文件路径在主进程侧做**路径规整与工作区边界校验**，防止越权访问
- 删除操作进入应用内回收站，可撤销/还原

---

## 目录结构

```
Leazy_IDE/
├─ electron/                  # Electron 主进程 + 预加载
│  ├─ main/
│  │  ├─ index.ts             # 应用入口
│  │  ├─ window.ts            # 主窗口 + 面板窗口创建
│  │  ├─ menu.ts              # 原生菜单
│  │  ├─ services/            # fs / watcher / workspace / persistence / search / doc-sync / symbol / secret / ai / bookmark / panel-bounds
│  │  └─ ipc/registry.ts      # IPC handler 注册
│  └─ preload/index.ts        # contextBridge 桥
├─ src/                       # 渲染层 (Next.js)
│  ├─ app/
│  │  ├─ page.tsx             # 主页面
│  │  ├─ panel/page.tsx       # 面板独立窗口页面
│  │  └─ globals.css          # 全局样式 + 主题变量
│  ├─ components/
│  │  ├─ AppShell.tsx         # 主布局
│  │  ├─ TitleBar.tsx         # 自定义标题栏（菜单+工具+窗口控制）
│  │  ├─ PanelTitleBar.tsx    # 面板窗口简化标题栏
│  │  ├─ ActivityBar.tsx      # 活动栏
│  │  ├─ FileTree.tsx         # 文件树
│  │  ├─ EditorPane.tsx       # Monaco 封装
│  │  ├─ EditorTabs.tsx       # 标签栏
│  │  ├─ DiffView.tsx         # 文件比较（Monaco DiffEditor）
│  │  ├─ BookmarkPanel.tsx    # 收藏/书签侧栏
│  │  ├─ Icon.tsx             # SVG 图标组件库 + FileIcon 文件类型图标
│  │  ├─ Breadcrumbs.tsx      # 编辑器面包屑导航
│  │  ├─ EmptyState.tsx       # 空状态插画组件
│  │  ├─ Skeleton.tsx         # 编辑器/文件树加载骨架
│  │  ├─ LocationListDialog.tsx # 定义/引用结果弹窗
│  │  ├─ ApiKeyDialog.tsx     # 可收起的 API Key 配置对话框
│  │  ├─ AiChatDialog.tsx     # Laezy AI 对话抽屉（右侧滑出，流式回复）
│  │  ├─ SearchPanel.tsx      # 全局搜索/替换
│  │  ├─ WorkflowOverview.tsx # 工作流概览
│  │  ├─ FlowchartView.tsx    # SVG 流程图渲染
│  │  ├─ ImagePreview.tsx     # 图片预览
│  │  ├─ MarkdownPreview.tsx  # Markdown 预览
│  │  ├─ OutlinePanel.tsx     # 大纲面板
│  │  ├─ TimelinePanel.tsx    # 时间线面板
│  │  ├─ SettingsPanel.tsx    # 设置面板
│  │  ├─ ContextMenu.tsx      # 右键菜单
│  │  └─ StatusBar.tsx        # 状态栏
│  ├─ hooks/                  # useFileTree / useEditorTabs / useBookmarks / useDetachDrag
│  └─ lib/                    # monaco-config / markdown / leazy / doc-sync / accent-color / icon-theme
├─ shared/                    # 主进程与渲染共享类型
│  ├─ channels.ts             # IPC 通道名常量
│  ├─ ipc.types.ts            # 契约类型
│  ├─ symbol-search.ts        # 跨文件符号提取（定义/引用，纯函数）
│  └─ api.ts                  # LeazyApi 接口
├─ prisma/schema.prisma       # 数据模型
├─ public/monaco-editor/      # Monaco Editor 本地文件
├─ scripts/                   # dev / build / smoke 脚本
├─ electron-shim.cjs          # Electron 导出显式复制（esbuild 兼容）
└─ package.json
```

---

## 快速开始

### 环境要求

- Node.js ≥ 20
- npm ≥ 10
- Windows / macOS / Linux

### 安装

```bash
npm install
npm run prisma:generate
```

### 开发模式

```bash
npm run dev
```

同时启动 Next.js 开发服务器（端口 3000）和 Electron 开发壳。Electron 会在 Next.js 就绪后自动启动。

> **Windows 注意**：若环境中设置了 `ELECTRON_RUN_AS_NODE=1`（常见于 VS Code 终端），从终端启动时 Electron 会被当作 Node 运行。开发脚本会自动清除该变量；打包版请直接双击 exe，或先在终端清除变量（cmd：`set ELECTRON_RUN_AS_NODE=`，PowerShell：`Remove-Item Env:ELECTRON_RUN_AS_NODE`）再启动。

### 生产构建

```bash
npm run build
npm start
```

### 验证

```bash
npm run typecheck       # TypeScript 类型检查
npm run test:run        # Vitest 单元测试
npm run build:electron  # 仅构建 Electron 主进程
node scripts/smoke-run.mjs  # 冒烟测试
```

### 打包

```bash
npm run pack    # 生成目录版 release/win-unpacked（免安装，可直接运行）
npm run dist    # 生成 NSIS 安装包 release/Leazy IDE Setup x.y.z.exe
```

---

## 数据存储

应用状态存储在 SQLite 数据库中，位于 Electron userData 目录：

- **Windows**: `%APPDATA%/leazy-ide/leazy.db`
- **macOS**: `~/Library/Application Support/leazy-ide/leazy.db`
- **Linux**: `~/.config/leazy-ide/leazy.db`

存储内容包括：工作区记录、最近文件、书签、设置（主题/字体等）。**不把用户文件内容写入数据库**——文件始终以磁盘真实状态为准。

模型 API Key 单独保存在 userData 目录的 `api-secret.json`，使用 Electron `safeStorage` 加密后以 base64 落盘；明文只在主进程内短暂存在，不通过 IPC 返回渲染层。符号索引与全文内容索引仅在内存中缓存（文件变更后失效），不写入磁盘。

---

## npm 脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 并行启动 Next.js + Electron 开发壳 |
| `npm run build` | 构建生产产物（Next.js + Electron） |
| `npm start` | 启动 Electron（使用已构建产物） |
| `npm run typecheck` | 两个 tsconfig 全量类型检查 |
| `npm run lint` | ESLint 检查 |
| `npm run format` | Prettier 格式化 |
| `npm run prisma:generate` | 生成 Prisma Client |
| `npm run prisma:migrate` | 执行数据库迁移 |

---

## 设计规范

- **视觉基调**：中性灰阶 + 单一强调色，暗色优先，正文/背景对比度 ≥ 4.5:1
- **字体**：UI 无衬线（Geist/系统栈），代码等宽（JetBrains Mono/Cascadia）
- **图标**：全量 SVG 图标组件库，`currentColor` 单色，2px 描边；文件图标可按类型着色（彩色图标主题）；禁止使用 emoji
- **动效**：克制，仅在关键状态切换做简短过渡；空状态插画与加载骨架随主题着色
- **强调色**：主题预设提供默认强调色，可在设置中覆盖（取色器 + 预设色板）；自定义色作用于应用外壳，Monaco/终端按主题预设配色
- **壳层与编辑器解耦**：应用外壳与代码编辑区可分别切换主题

---

## 路线图

| 阶段 | 目标 | 状态 |
| --- | --- | --- |
| M1 骨架 | 桌面壳 + IPC + Prisma 初始化 | ✅ |
| M2 文件管理 | 文件树增删改移 + 变更监听 | ✅ |
| M3 编辑 | Monaco 多标签编辑 + 原生菜单 | ✅ |
| 活动栏 + 面板 | 资源管理器/大纲/时间线切换 | ✅ |
| M4 搜索 | 全局搜索/替换 + glob 过滤 | ✅ |
| M5 预览 | 图片/Markdown 预览 | ✅ |
| M6 收尾 | 临时文件模式、主题切换、SVG 图标 | ✅ |
| 自定义标题栏 | 无边框窗口 + 菜单/工具/窗口控制一体化 | ✅ |
| 模块拖出 | 面板独立窗口 + 跨窗口联动 | ✅ |
| 多窗口增强 | 拖拽分离、窗口尺寸记忆、实时同步、合并回主窗口、文件拖出、按工作区归属主窗口 | ✅ |
| M7 拓展 | 命令面板、Git 集成、内置终端、进阶预览 | ✅ |
| 工程质量 | Vitest 单元测试、GitHub Actions CI、electron-builder 打包 | ✅ |
| 编辑器增强 | 多光标、代码片段、路径补全、Ctrl+H、视图状态记忆、标签拖拽排序 | ✅ |
| 文件管理增强 | 多选、批量删除/移动、Alt+拖动拖出到资源管理器、树内拖拽移动、文件比较、收藏/书签 | ✅ |
| 交互细节 | 撤销 Toast、焦点陷阱、点击区域、空状态、动效 | ✅ |
| UI/UX 与外观 | 面包屑、侧栏拖拽、空状态插画、加载骨架、自定义强调色、图标主题、Solarized/One Dark | ✅ |

---

## License

Private