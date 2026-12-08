# Leazy IDE

> 本地优先的桌面级 IDE + 文件管理器。既能像资源管理器一样查看、整理各种杂类文件，也能像专业 IDE 一样编辑代码、搜索、运行终端和使用 AI。

- 当前版本：`0.1.0`
- 发布目标：Windows x64（NSIS 安装包；macOS / Linux 尚未打包验证）
- 文档更新：2026-12-07
- 官网：`website/`，通过 GitHub Pages 自动部署

---

## 当前进度

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| 桌面 IDE 核心 | 可用 | 工作区、文件树、Monaco 编辑、搜索替换、多格式预览、Git、终端、工作流、多窗口 |
| AI 助手 | 可用 | Chat / Agent 双模式、代码上下文、应用修改、Ctrl+K 内联编辑、多会话、独立对话窗口、停靠式可调宽抽屉 |
| 官网与发布 | 已上线 | GitHub Pages + 下载占位；本地可生成 NSIS 安装包 |
| 工程质量 | 持续 | 双 tsconfig 类型检查、70 项单元测试、GitHub Actions CI、electron-builder |

现在可以完成的一条完整链路：

打开工作区 → 浏览 / 搜索文件 → 编辑与保存 → 预览图片、Markdown、PDF、音视频 → 使用终端和 Git → 让 AI 读取上下文、修改代码或执行 Agent 任务 → 把面板或对话拉到独立窗口。

当前最大的缺口在 **LSP 诊断 / 调试器**，以及 AI 的 **代码库语义检索、Tab 补全、MCP / 项目规则**。详细计划见 [TODO.md](TODO.md)。

---

## 功能一览

### 文件与工作区

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 打开工作区 | 完整 | 选择当前窗口或新窗口打开；一个窗口对应一个工作区 |
| 文件树 | 完整 | 展开 / 折叠 / 懒加载、外部变更自动刷新 |
| 文件操作 | 完整 | 新建文件 / 文件夹、重命名、删除（应用内回收站，可撤销）、移动、复制 |
| 多选与拖拽 | 完整 | Ctrl / Shift 多选；树内拖拽移动；Alt + 拖动可拖出到系统资源管理器 |
| 文件比较 | 完整 | 多选两个文件右键比较，支持交换左右、并排 / 内联切换 |
| 收藏 / 书签 | 完整 | 文件与文件夹收藏，侧栏定位打开，按工作区持久化 |
| 历史记录 | 完整 | 最近打开的文件与工作区，以主区域标签页展示 |
| 路径补全 | 完整 | 编辑器内基于工作区文件列表的路径补全（最多扫描 800 个文件、4 层目录） |

### 编辑器与预览

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| Monaco 编辑 | 完整 | 本地加载、多标签、语法高亮、语言自动检测、未保存标记、Ctrl+S 保存、全部保存 |
| 标签管理 | 完整 | 切换、关闭、拖拽排序、拖出为独立窗口；文件 / 文件夹 / 工作流 / 历史 / 比较统一为标签 |
| 编辑增强 | 完整 | 多光标（Alt+Click）、代码片段、Ctrl+H 查找替换、折叠与视图状态记忆 |
| 导航 | 完整 | 面包屑；F12 / Ctrl+Click 跨文件跳转定义；Shift+F12 查找引用（按文件分组、可折叠） |
| 设置项 | 部分接入 | 设置面板可保存字体大小、自动换行、小地图、缩进、显示隐藏文件；其中编辑器选项与隐藏文件开关尚未被 Monaco / 文件树读取，改动暂不生效 |
| 预览 | 完整 | 图片（缩放 / 拖拽）、Markdown（源码 / 预览 / 并排）、PDF 内嵌、音视频流式播放 |
| Office 预览 | 降级 | 展示文件信息卡片，调用系统默认程序打开 |

### 搜索与导航

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 全局搜索 | 完整 | 内容 / 文件名双模式；正则、大小写、全词、include / exclude glob |
| 批量替换 | 完整 | 替换前确认，结果按文件分组，显示进度与引擎提示 |
| 搜索加速 | 完整 | 内存内容索引；文件变更或批量替换后自动失效 |
| 文件名搜索源 | 可选 | 检测到 Everything CLI 时可作为文件名搜索后端，否则回退到文件系统扫描 |
| 命令面板 | 完整 | Ctrl+Shift+P，模糊匹配、键盘导航、分类、平台化快捷键提示 |

### AI 助手（Laezy）

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 模型接入 | 完整 | Anthropic、OpenAI、OpenAI 兼容自定义服务（可填服务地址与模型名） |
| 密钥安全 | 完整 | Electron `safeStorage` 加密保存在 userData，明文只在主进程内使用，不返回渲染层 |
| 流式对话 | 完整 | 增量输出、停止生成、错误提示、清空对话；Enter 发送，Shift+Enter 换行 |
| Markdown 渲染 | 完整 | 标题、粗体 / 斜体 / 删除线、行内代码、代码块、有序 / 无序列表、引用、分割线、链接、图片；原始 HTML 会被转义，链接交给系统浏览器打开 |
| 多会话 | 完整 | 会话列表、首条消息自动生成标题、相对时间、消息数、删除；跨窗口通过 BroadcastChannel 同步 |
| 页面归属 | 完整 | 每条会话记录工作区 id / 路径 / 名称；抽屉只列当前工作区的会话，无工作区时归入全局会话 |
| 独立对话窗口 | 完整 | 任一会话可拉出为 `/chat` 独立窗口；同一会话再次拉出会聚焦已有窗口；窗口有独立标题栏，不提供「合并」 |
| 停靠式抽屉 | 完整 | 右侧停靠并占用布局宽度，编辑器和终端随窗口缩小而不是被遮挡；宽度 320–720 可拖拽 / 键盘调整，双击复位，持久化到 `ui.aiDrawerWidth` |
| 对话 / Agent 双模式 | 完整 | 输入框上方切换 Chat 与 Agent；每个会话记住自己的模式，切换时提示能力差异 |
| Chat 模式 | 完整 | 只发送历史消息与上下文，不调用工具、不修改文件、不执行命令 |
| Agent 模式 | 完整 | 多步工具循环，时间线展示每一步状态、参数、预览与输出；最多 8 轮 / 20 次工具调用 |
| Agent 工具 | 完整 | 列目录、读文件、全文搜索、写文件、运行命令、Git 状态 / 差异 |
| 执行确认 | 完整 | 写文件与运行命令需显式允许 / 拒绝；确认超时或请求取消会自动拒绝 |
| 路径约束 | 完整 | 工具路径限制在已授权工作区内，越界路径直接拒绝 |
| 代码上下文 | 完整 | 自动附带当前文件或选区，`@` 附加工作区文件，可逐项移除；12 项 / 单文件 4 万字符 / 合计 12 万字符上限 |
| 从对话应用修改 | 完整 | 代码块可复制、应用到编辑器或新建文件；应用前有 diff 预览，写入进入编辑器撤销栈 |
| 内联编辑 | 完整 | 编辑器右键或 Ctrl/Cmd+K 打开，选中代码 → 指令 → 流式生成 → diff 预览后替换 |
| 独立窗口工作区 | 完整 | 独立 `/chat` 窗口携带原会话的工作区路径，Agent 在授权范围内继续工作 |

Chat 模式仍然只读；Agent 的写文件和命令执行始终需要确认，暂不支持「自动批准」与 checkpoint / 一键回滚。DeepSeek 预设、代码库语义检索、Tab 补全、MCP 与项目规则尚未实现，见 [TODO.md](TODO.md) 的 P0。

### Git 与终端

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| Git 状态 | 完整 | 当前分支、ahead / behind、变更文件列表 |
| 分支 | 完整 | 分支列表与切换 |
| 变更操作 | 完整 | 暂存 / 取消暂存、提交、查看单个文件 diff（已暂存 / 未暂存） |
| 历史 | 完整 | 最近 20 条提交 |
| 推送 / 拉取 | 未实现 | 当前不含 push / pull / fetch、合并与冲突界面 |
| 终端 | 完整 | xterm.js + 主进程 shell 流式会话；底部面板承载，可拖拽调高、Ctrl+` 收起展开、偏好持久化 |
| 调试 / 报错面板 | 占位 | 目前只有说明界面，尚未接入调试器与 LSP 诊断 |

### 工作流

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 工作流列表 | 完整 | 侧栏展示子工作区流程，含状态点、动作数、新建与刷新 |
| 画布编辑 | 完整 | 节点 / 连线编辑、属性面板、节点动作（如打开文件）、状态标记 |
| 文件落盘 | 完整 | 每个子工作区保存为 `workflow.json`，属于用户项目文件 |
| 双向定位 | 完整 | 点击文件标签可定位到所属流程节点；流程节点可打开对应文件 |

### 多窗口与面板

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 无边框窗口 | 完整 | 自定义标题栏、菜单、工具按钮、窗口控制与拖拽区域 |
| 面板独立窗口 | 完整 | 大纲 / 时间线 / 搜索 / 工作流 / 编辑器可弹出为独立窗口 |
| 拖出与合并 | 完整 | 拖拽面板标题分离；一键合并回主窗口，编辑器面板携带未保存内容 |
| 窗口记忆 | 完整 | 面板窗口位置与尺寸跨重启恢复，并按显示器工作区钳制 |
| 文档同步 | 完整 | 面板与主窗口的未保存内容实时同步（120ms 节流） |
| 归属关系 | 完整 | 面板子窗口按工作区归属主窗口，随主窗口最小化 / 关闭；合并与打开只路由到所属主窗口 |
| 对话窗口 | 完整 | 独立 `/chat` 窗口按会话去重，并在标题栏展示会话名 |

### 外观与设置

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 主题预设 | 完整 | 11 套：暖色暗 / 暖色亮、VS Code 蓝暗 / 蓝亮、纸感亮、Darcula 暗 / 亮、Solarized 暗 / 亮、One Dark / One Light |
| 强调色 | 完整 | 跟随主题或自定义取色，作用于应用外壳 |
| 图标主题 | 完整 | 单色 / 按文件类型着色的彩色图标 |
| 布局偏好 | 完整 | 侧栏宽度、底部面板高度与标签、AI 抽屉宽度均持久化 |
| 细节 | 完整 | 撤销 Toast、焦点陷阱、空状态、加载骨架、180ms 主题过渡 |

### 工程质量

- 全量 TypeScript，渲染层与 Electron 主进程分别类型检查。
- Vitest 单元测试：8 个测试文件、70 个用例（Markdown、AI 上下文、代码片段、Git 解析、符号搜索、流程图、对话线程、AI 文件名）。
- GitHub Actions：push / PR 时执行 install、Prisma generate、typecheck、test、build。
- electron-builder：Windows NSIS 安装包 + 免安装目录版。
- GitHub Pages：`website/` 变更后自动部署官网。

---

## 尚未实现 / 已知占位

| 项目 | 现状 | 影响 |
| --- | --- | --- |
| 报错面板 | 占位界面 | 没有 LSP 诊断汇总、错误跳转与状态栏问题计数 |
| 调试面板 | 占位界面 | 没有断点、调用栈、变量监视、调试控制台 |
| 设置项接入 | 部分未接线 | `editor.fontSize` / `editor.wordWrap` / `editor.minimap` / `editor.tabSize` / `file.showHidden` 已能在设置面板保存，但 Monaco 与文件树仍使用硬编码值 |
| AI 代码上下文 | 完整 | 自动附带当前文件 / 选区，`@` 附加工作区文件 |
| AI 应用修改 | 完整 | 代码块可应用或新建文件，带 diff 预览 |
| AI 内联编辑 | 完整 | Ctrl/Cmd+K 对选区生成修改，diff 确认后替换 |
| AI 补全 | 未实现 | 没有光标处 ghost text 补全 |
| AI Agent 回滚 | 未实现 | Agent 已支持工具调用与逐步确认，但没有 checkpoint / 一键回滚与自动批准 |
| 代码库语义检索 | 未实现 | 只有全文 / 符号检索，没有向量索引与 `@codebase` |
| MCP / 项目规则 | 未实现 | 不能接入外部工具，也没有 `AGENTS.md` 式规则与长期记忆 |
| 自动更新 / 签名 | 未配置 | 安装包未签名，更新需手动下载 |
| 官网下载 | 占位 | 下载按钮只提示「安装包即将提供」，未接 GitHub Releases |
| E2E / i18n | 未实现 | 没有端到端测试，界面仅中文 |

---

## 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 桌面外壳 | Electron 33 | 主进程 Node.js，无边框窗口与多窗口 |
| 前端框架 | Next.js 14（App Router）+ React 18 | 静态导出 `out/`，由 Electron 加载 |
| 语言 | TypeScript 5.6 | 全量 TS，IPC 契约强类型 |
| 样式 | Tailwind CSS 3.4 | CSS 变量驱动的主题 token 与 11 套预设 |
| 编辑器 | Monaco Editor 4.7 | VS Code 同款内核，本地加载 `public/monaco-editor` |
| 终端 | xterm.js 6 + fit addon | 渲染层终端，主进程真实 shell |
| 文件监听 | chokidar 6 | 工作区外部改动实时同步（200ms 节流） |
| 持久化 | Prisma 5 + SQLite | 工作区、设置、收藏、对话等应用状态 |
| 构建 | esbuild | Electron 主进程 / preload 打包 |
| 测试 | Vitest 2 | 纯函数与解析逻辑单元测试 |
| 打包 | electron-builder 26 | Windows NSIS 安装包 + 目录版 |

---

## 系统架构

```
┌──────────────────────────────────────────────────────────────┐
│ 渲染进程 Renderer                                             │
│ Next.js + React + Tailwind + Monaco + xterm                   │
│                                                              │
│  /        主窗口：标题栏 / 活动栏 / 文件树 / 编辑器 / 底部面板  │
│  /panel   面板窗口：大纲 / 时间线 / 搜索 / 工作流 / 编辑器      │
│  /chat    对话窗口：单个 AI 会话                               │
│                                                              │
│ ── 只经 preload 暴露的强类型 API 调用能力，不直接触碰 Node ──  │
└────────────────────────────▲─────────────────────────────────┘
                             │ contextBridge
┌────────────────────────────┴─────────────────────────────────┐
│ Preload  contextIsolation: true · nodeIntegration: false      │
└────────────────────────────▲─────────────────────────────────┘
                             │ IPC（invoke / handle + 事件流）
┌────────────────────────────┴─────────────────────────────────┐
│ 主进程 Main (Node.js)                                         │
│  fs / watcher / workspace        文件读写、监听、路径授权       │
│  search / symbol / everything    全文检索、符号检索、文件名后端 │
│  git / terminal                  版本控制、shell 会话           │
│  doc-sync / panel-bounds         多窗口文档同步、窗口记忆       │
│  persistence                      Prisma + SQLite              │
│  secret / ai                     safeStorage 密钥、流式模型调用 │
│  window / menu / tray            主窗口、面板窗口、对话窗口      │
└──────────────────────────────────────────────────────────────┘
```

### 安全设计

- 渲染进程开启 `contextIsolation` 与 `sandbox`，关闭 `nodeIntegration`。
- 所有文件路径在主进程侧规整并校验工作区边界，越权路径直接拒绝。
- 删除进入应用内回收站，支持撤销与还原。
- 模型 API Key 使用 Electron `safeStorage` 加密，仅主进程解密使用。
- Markdown 渲染先转义 HTML 再生成结构；外部链接与 Office 文件交给系统打开。

---

## 目录结构

```
Leazy_IDE/
├─ electron/                    # Electron 主进程 + preload
│  ├─ main/
│  │  ├─ index.ts               # 应用入口
│  │  ├─ window.ts              # 主窗口 / 面板窗口 / 对话窗口
│  │  ├─ menu.ts                # 原生菜单
│  │  ├─ services/              # fs、watcher、workspace、search、symbol、
│  │  │                         # git、terminal、doc-sync、secret、ai 等
│  │  └─ ipc/registry.ts        # IPC handler 注册
│  └─ preload/index.ts          # contextBridge 桥
├─ src/                         # 渲染层（Next.js）
│  ├─ app/
│  │  ├─ page.tsx               # 主窗口
│  │  ├─ panel/page.tsx         # 面板独立窗口
│  │  ├─ chat/page.tsx          # AI 对话独立窗口
│  │  └─ globals.css            # 全局样式、主题变量、Markdown 样式
│  ├─ components/               # AppShell、TitleBar、EditorPane、AiChatDialog、
│  │                           # SearchPanel、GitPanel、BottomPanel、工作流组件等
│  ├─ hooks/                    # useFileTree、useEditorTabs、useBookmarks 等
│  └─ lib/                      # 主题、Markdown、对话线程、IPC 封装等
├─ shared/                      # 主进程与渲染共享
│  ├─ channels.ts               # IPC 通道名
│  ├─ ipc.types.ts              # 契约类型
│  ├─ api.ts                    # LeazyApi 接口
│  ├─ symbol-search.ts          # 跨文件符号提取
│  └─ git-parse.ts              # git status 解析
├─ prisma/schema.prisma         # 数据模型
├─ public/monaco-editor/        # Monaco 本地文件
├─ test/                        # Vitest 单元测试
├─ website/                     # 官网静态页面（GitHub Pages）
├─ docs/                        # 设计与交互文档
├─ scripts/                     # dev / build / smoke 脚本
└─ package.json
```

---

## 快速开始

### 环境要求

- Node.js ≥ 20
- npm ≥ 10
- Windows 10 / 11（当前主要发布平台）

### 安装

```bash
npm install
npm run prisma:generate
```

### 开发模式

```bash
npm run dev
```

同时启动 Next.js 开发服务器（端口 3000）与 Electron 开发壳，Electron 会在 Next.js 就绪后启动。

> **Windows 注意**：如果终端里存在 `ELECTRON_RUN_AS_NODE=1`（VS Code 终端常见），Electron 会被当作 Node 启动。开发脚本会自动清除该变量；手动启动打包版前可执行 `set ELECTRON_RUN_AS_NODE=`（cmd）或 `Remove-Item Env:ELECTRON_RUN_AS_NODE`（PowerShell）。

### 生产构建

```bash
npm run build
npm start
```

### 验证

```bash
npm run typecheck
npm run test:run
npm run build:next
npm run build:electron
```

> 修改了主进程 / preload 后需要重启桌面应用；修改了 `/chat` 等路由后需要重新导出 `out/`。

### 打包

```bash
npm run pack    # 目录版：release/win-unpacked
npm run dist    # NSIS 安装包：release/Leazy IDE Setup 0.1.0.exe
```

---

## 数据存储

应用状态保存在 Electron userData 目录下的 SQLite 数据库：

- Windows：`%APPDATA%/leazy-ide/leazy.db`
- macOS：`~/Library/Application Support/leazy-ide/leazy.db`
- Linux：`~/.config/leazy-ide/leazy.db`

数据库只保存应用状态，例如：

- 工作区记录、最近文件、收藏
- 设置：主题、强调色、图标主题、编辑器选项、侧栏宽度、底部面板、AI 抽屉宽度
- AI 会话：键 `ai.threads.v1`，包含标题、工作区归属、消息与更新时间

项目文件内容始终以磁盘为准，不写入数据库。模型 API Key 单独保存在 userData 的 `api-secret.json`，使用 `safeStorage` 加密；搜索索引与符号索引仅存在于内存。

---

## npm 脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 并行启动 Next.js 与 Electron 开发壳 |
| `npm run build` | 构建 Next.js 静态导出与 Electron 主进程 |
| `npm start` | 使用已构建产物启动 Electron |
| `npm run typecheck` | 渲染层与主进程双 tsconfig 类型检查 |
| `npm run test` | Vitest 监听模式 |
| `npm run test:run` | Vitest 单次运行 |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run prisma:generate` | 生成 Prisma Client |
| `npm run prisma:migrate` | 执行数据库迁移 |
| `npm run pack` | 生成 Windows 免安装目录版 |
| `npm run dist` | 生成 Windows NSIS 安装包 |

---

## 官网、CI 与发布

- `website/` 是纯静态官网，`website/index.html` 可直接打开。
- `.github/workflows/pages.yml` 在 `website/**` 变更后上传并部署到 GitHub Pages。
- 官网的下载按钮目前是占位行为：只提示「安装包即将提供」，没有连接 GitHub Releases 或自动更新。
- `.github/workflows/ci.yml` 在 push / PR 时执行 Prisma generate、typecheck、单元测试和生产构建。
- 本地 `release/` 可生成 NSIS 安装包与免安装目录版，但尚未发布到 Releases。

---

## 已知限制

- **单窗口单工作区**：一个窗口对应一个工作区；多工作区请开多个窗口。
- **AI 上下文有上限**：自动上下文与附件合计最多 12 项、单文件 4 万字符、合计 12 万字符；对话历史最多 60 条 / 40 万字符，输出上限 16k tokens。
- **Markdown 子集**：支持标题、列表、引用、代码块、粗斜体、删除线、链接与图片；不支持表格、任务列表和脚注。
- **调试 / 报错面板为占位**：没有 LSP 诊断和调试器能力。
- **部分设置项尚未生效**：字体大小、换行、小地图、缩进、显示隐藏文件可以保存，但编辑器与文件树还没有读取这些值。
- **Git 不含网络操作**：没有 push / pull / fetch / 合并与冲突界面。
- **文件名搜索后端可选**：未安装 Everything 时使用文件系统扫描，大目录会慢一些。
- **路径补全有上限**：为避免卡顿，工作区文件扫描最多 800 个文件、4 层目录。
- **发布工程未完成**：没有代码签名、自动更新和崩溃恢复。
- **界面仅中文**：未做国际化。

---

## 路线图

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| M1 骨架 | Electron + Next.js + Prisma + IPC + 基础布局 | 完成 |
| M2 文件管理 | 文件树、增删改移、回收站、变更监听 | 完成 |
| M3 编辑 | Monaco 多标签、保存、原生菜单 | 完成 |
| 活动栏与面板 | 资源管理器 / 大纲 / 时间线 / 查找 / 工作流 / Git | 完成 |
| M4 搜索 | 全文与文件名搜索、批量替换、glob 过滤 | 完成 |
| M5 预览 | 图片、Markdown、PDF、音视频、Office 降级 | 完成 |
| M6 收尾 | 临时文件模式、主题、SVG 图标、自定义标题栏 | 完成 |
| M7 拓展 | 命令面板、Git、终端、工作流画布、文件比较 | 完成 |
| 多窗口 | 面板独立窗口、拖出 / 合并、文档同步、窗口记忆 | 完成 |
| AI 基础 | 双协议流式对话、Markdown、多会话、独立窗口、停靠抽屉 | 完成 |
| AI 深度集成 | 代码上下文、应用修改、内联编辑、Agent | 完成 |
| AI 进阶 | 补全、代码库检索、MCP、DeepSeek 预设、Agent 回滚 | 下一步 |
| IDE 基础 | LSP 诊断、调试器、崩溃恢复、Git 网络操作 | 待排期 |
| 发布工程 | 自动更新、签名、E2E、国际化 | 待排期 |

---

## License

Private
