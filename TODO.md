# TODO

## 已完成

### M1 骨架
- [x] Electron + Next.js + Prisma + SQLite 项目初始化
- [x] IPC 骨架（contextBridge 强类型 API）
- [x] 基础布局（AppShell + ActivityBar + 侧边栏 + 主区域 + 状态栏）

### M2 文件管理
- [x] watcher.service（chokidar 监听 + 200ms 事件节流）
- [x] FileTree 树形组件（展开/折叠/懒加载）
- [x] 右键菜单（新建/重命名/删除/在资源管理器中显示）
- [x] 文件操作（创建/删除进回收站/重命名/移动/复制）

### M3 编辑
- [x] Monaco Editor 多标签页
- [x] 语法高亮 + 语言自动检测
- [x] 原生菜单（文件/编辑/视图/标签/帮助）
- [x] Ctrl+S 保存 + 未保存标记

### 活动栏 + 面板
- [x] ActivityBar 图标栏
- [x] 资源管理器 / 大纲 / 时间线三面板切换
- [x] OutlinePanel 符号提取（TS/JS/Python/Go/Rust）
- [x] TimelinePanel 最近文件排序

### M4 搜索
- [x] search.service（递归扫描 + 内容搜索 + 批量替换）
- [x] SearchPanel（双模式 + glob 过滤 + 替换确认）

### M5 预览
- [x] ImagePreview（缩放 + 拖拽）
- [x] MarkdownPreview（源码/预览/并排切换）
- [x] 轻量 Markdown 解析器

### M6 收尾
- [x] 临时文件模式（open-file IPC + 菜单）
- [x] 主题切换（CSS 变量 + 亮/暗 + 持久化 + Monaco 同步）
- [x] SVG 图标组件库（30+ 图标 + FileIcon 文件类型图标 + 彩色图标主题）
- [x] 全量 emoji 替换为 SVG 图标

### 主题预设
- [x] 11 套主题预设（暖橙 / VS Code 蓝 / 纸感 / Darcula / IntelliJ / Solarized / One Dark）
- [x] 外壳、Monaco、终端主题同步
- [x] 自定义强调色（取色器 + 预设色板 + 跟随主题，持久化到 ui.accentColor）
- [x] 图标主题切换（单色 / 彩色，按文件类型着色，持久化到 ui.iconTheme）

### 工作流/流程图
- [x] FlowchartView（SVG 节点 + 箭头）
- [x] WorkflowOverview（子工作区卡片网格 + 详情跳转）

### 自定义标题栏
- [x] Electron 无边框窗口（frame: false）
- [x] TitleBar 组件（菜单下拉 + 工具按钮 + 窗口控制）
- [x] 可拖拽区域（-webkit-app-region: drag）
- [x] 窗口控制 IPC（minimize/toggleMaximize/close/isMaximized）
- [x] maximize/unmaximize 事件通知

### 模块拖出独立窗口
- [x] PanelType + PanelConfig 类型定义
- [x] createPanelWindow（按类型设置窗口尺寸）
- [x] panel IPC（create/getConfig/openInMain）
- [x] /panel 路由页面（根据 config.type 渲染对应组件）
- [x] PanelTitleBar（简化版标题栏）
- [x] 弹出按钮（大纲/时间线/搜索/工作流/编辑器）
- [x] 跨窗口打开文件联动（panel → main → 主窗口）

### 性能优化
- [x] Monaco Editor 改为本地加载（从 CDN 切换到 /monaco-editor/min/vs）

### M7 拓展
- [x] 命令面板（Ctrl+Shift+P，模糊匹配 + 键盘导航）
- [x] Git 集成（分支切换 / 变更暂存与取消暂存 / 提交 / 历史查看）
- [x] 内置终端（xterm.js 渲染 + 主进程 shell 流式会话）
- [x] PDF 预览（内嵌 PDF viewer + 系统程序打开降级）
- [x] 音视频预览（leazy-media 自定义协议流式加载）
- [x] Office 文件预览（文件信息卡片 + 系统默认程序打开）

### 工程质量
- [x] 单元测试（Vitest，50 用例：Git 解析 / 流程图 / Markdown / 编辑器片段）
- [x] CI 配置（GitHub Actions：typecheck + test + build）
- [x] electron-builder 打包配置（Windows NSIS + 目录版）
- [x] 打包产物启动兜底（兼容 ELECTRON_RUN_AS_NODE 环境）

### 底部面板
- [x] BottomPanel 容器（终端/调试/报错标签 + 收起展开 + 拖拽调高）
- [x] 底部终端接入真实 xterm 会话（复用 terminal IPC：create/write/dispose + 事件流）
- [x] 调试 / 报错占位子面板
- [x] Ctrl+` 快捷键 + 命令面板入口
- [x] 偏好持久化（Prisma settings：ui.bottomPanel）

### 活动栏与侧边面板
- [x] 资源管理器合并文件树 + 大纲 + 时间线（折叠子分组）
- [x] 查找、Git 独立活动栏入口与独立侧边面板
- [x] 移除活动栏终端/大纲/时间线按钮（终端由底部面板承载）
- [x] 历史记录移入顶部菜单「历史」，以 main 标签页打开

### 工作流侧边栏 + 标签页化
- [x] 侧边栏工作流分组（列表 / 状态点 / 新建流程 / 刷新 / 弹出）
- [x] 新建流程目录 + 空骨架 workflow.json 落盘并自动打开标签
- [x] 文件/文件夹/工作流统一标签模型（id + kind；复用、切换、关闭、排序）
- [x] main 不再被搜索/大纲/时间线/流程整页占据；空态引导

### 编辑器增强
- [x] 多光标（Alt+Click）
- [x] 代码片段（snippets：TS/JS/Python/Go/Rust）
- [x] 自动补全增强（基于工作区文件路径）
- [x] 查找替换（Ctrl+H）
- [x] 折叠/视图状态记忆（切换文件后恢复）
- [x] 标签栏拖拽排序
- [x] 跳转定义（跨文件，F12 / Ctrl+Click，工作区符号索引 + 结果排序）
- [x] 引用查找（Shift+F12，按文件分组、可折叠、键盘导航的结果弹窗）

### 多窗口与文件管理增强
- [x] 文件树多选（Ctrl/Cmd 点选、Shift 范围选择）
- [x] 批量删除 / 批量移动到指定目录（合并为一条撤销记录）
- [x] 拖拽面板标题分离为独立窗口（光标在窗口外时触发）
- [x] 面板窗口位置/尺寸记忆（跨重启恢复 + 显示器工作区钳制）
- [x] 文件/文件夹拖出到系统资源管理器（单选/多选；现为 Alt + 拖动，普通拖动用于树内移动）
- [x] 面板与主窗口文档实时同步（120ms 节流，冲突时保留本地改动）
- [x] 面板窗口合并回主窗口（编辑器面板携带未保存内容）
- [x] 面板子窗口按工作区归属对应主窗口（owned window，随主窗口最小化/关闭）
- [x] 合并/打开只路由到所属主窗口，避免跨工作区误投
- [x] Windows 任务栏统一 AppUserModelID 分组
- [x] 启动时等待持久化就绪，避免读取空设置

### 文件管理增强
- [x] 文件比较（diff 视图：多选两个文件右键比较，支持交换左右与并排/内联切换）
- [x] 文件树内拖拽移动（拖到文件夹或根目录，多选移动，Alt 拖出仍在）
- [x] 收藏/书签文件夹与文件（侧边栏收藏分组、右键收藏、SQLite 持久化、点击定位/打开）
- [x] 文件内容索引（内存全文索引加速搜索，文件变更/批量替换后自动失效）

### 工作区与交互细节
- [x] 打开工作区时选择「当前窗口 / 新窗口」（空窗口直接打开）
- [x] 撤销 Toast、统一焦点陷阱、32px 点击区域、空状态文案
- [x] 动效 token 与 180ms 颜色过渡

### 模型接入
- [x] 可收起的 API Key 配置对话框（Anthropic / OpenAI / 自定义服务地址）
- [x] 系统安全存储加密（Electron safeStorage），明文不进渲染层、不落盘
- [x] 状态展示 / 替换 / 清除，设置面板与命令面板入口

### UI/UX 改进
- [x] 命令面板快捷键提示（平台化显示 ⌘/Ctrl、aria-keyshortcuts、按快捷键查找）
- [x] 侧栏宽度拖拽调整（220–480px，双击复位，键盘微调，持久化 ui.sidebarWidth）
- [x] 编辑器面包屑导航（工作区 / 目录 / 文件，点击目录以标签页打开）
- [x] 空状态插画（文件 / 文件夹 / 搜索 / Git，随主题着色）
- [x] 加载骨架屏（编辑器文件加载 + 文件树根目录加载）

---

## 待完成

### 工程/质量
- [ ] E2E 测试（Playwright）
- [ ] 自动更新（electron-updater）
- [ ] 国际化（i18n）