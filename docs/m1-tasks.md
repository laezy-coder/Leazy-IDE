# Leazy IDE — M1 骨架任务拆分

- 状态：草案（待确认后开工）
- 关联：`README.md` §8（里程碑）、`docs/design.md`、`docs/ipc-contract.md`
- M1 交付标志（来自 README）：**应用能启动，渲染层可读取一次目录列表**

> 复杂度标记：S / M / L（相对工作量，非时间承诺）。所有任务以「可验证」为准，每条都有验收标准。

---

## 1. M1 目标（Definition of Done）

1. 一条命令可启动开发环境：Next.js 渲染层 + Electron 窗口，窗口加载 Next 页面。
2. 主进程/preload/渲染层三层安全模型与 IPC 骨架跑通，含统一 `IpcResult` 信封。
3. 实现 `workspace:open`（原生目录选择 + 授权白名单）与 `fs:listDir` 最小闭环。
4. 渲染层能显示「所选目录的一层条目」（name / type / size）。
5. Prisma + SQLite 初始化成功，能写入并读回一条设置（验证运行时 engine 可用）。
6. 基础 IDE 外壳布局 + 暗色主题 token 到位。
7. 生产构建脚本可用（安装包打包可延后，见 §6）。

---

## 2. 前置条件

- Node.js LTS（建议 20+）、npm（用户偏好 npm）。
- 目标开发平台：Windows 优先。
- 无需任何业务数据；M1 只搭骨架。
- 契约与设计以 `docs/design.md`、`docs/ipc-contract.md` 为准，冲突时先改文档再改代码。

---

## 3. 依赖概览

```
M1-0 ──▶ M1-1 ──▶ M1-2 ──▶ M1-3 ──▶ M1-4 ──▶ M1-5 ──▶ M1-6 ──▶ M1-8 ──▶ M1-9
                    │                                       ▲
                    └──────────────▶ M1-7 ──────────────────┘
```

- M1-7（Prisma）仅依赖 M1-2，可与 M1-5/M1-6 **并行**。
- 建议先做 M1-7 的「能否在 Electron 运行时用起来」验证，因为它是最大不确定性。

---

## 4. 任务清单

### M1-0 项目初始化与工具链　`S`
- **目标**：可编译的空白 TS 工程骨架。
- **产出**：`package.json`、`tsconfig.json`（渲染层 + Node/Electron 两个配置）、`.eslintrc`、`.prettierrc`、`.gitignore`、目录骨架（`electron/`、`src/`、`shared/`、`prisma/`、`docs/`、`public/icons/`）。
- **依赖**：无。
- **验收**：
  - `npm run typecheck` 通过（空工程）。
  - 目录结构与 `docs/design.md` §3 一致。
  - `shared/` 配置了路径别名，Electron 与 Next 均可引用。

### M1-1 Next.js 渲染层初始化　`M`
- **目标**：渲染层能渲染 IDE 外壳的空白页面。
- **产出**：`src/app/layout.tsx`、`src/app/page.tsx`、`next.config.mjs`（`output: 'export'`）、Tailwind 配置 + 主题 token（中性灰阶 + 单一强调色，暗色优先）、`src/components/` 占位。
- **依赖**：M1-0。
- **验收**：
  - `npm run next:dev` 打开页面，无框架报错。
  - Tailwind 主题 token 生效（暗色优先），符合 README §7 风格。
  - `next build` 能产出静态导出（`out/`）。

### M1-2 Electron 主进程与窗口　`M`
- **目标**：Electron 窗口加载 Next 页面。
- **产出**：`electron/main/index.ts`（生命周期）、`electron/main/window.ts`（`nodeIntegration:false`、`contextIsolation:true`、`sandbox:true`）、开发加载 `http://localhost:3000`、生产加载 `out/`。
- **依赖**：M1-0、M1-1。
- **验收**：
  - `npm run dev` 启动后弹出 Electron 窗口并显示 Next 页面。
  - 窗口安全配置与 `docs/design.md` §2 一致；渲染层 `typeof require === 'undefined'`。
  - 关闭窗口进程干净退出。

### M1-3 构建与脚本　`M`
- **目标**：一键开发 + 可运行的生产产物。
- **产出**：主进程/preload 编译脚本（esbuild 或 tsc → `dist-electron/`）、`scripts`：`dev`（并行 next dev + electron）、`build`（next export + 编译）、`typecheck`、`lint`。
- **依赖**：M1-2。
- **验收**：
  - `npm run dev` 单命令完成启动。
  - `npm run build` 产出 `out/` 与 `dist-electron/`，且能手动运行以验证加载。
  - `npm run typecheck` / `npm run lint` 通过。

### M1-4 IPC 骨架与契约落地　`M`
- **目标**：三层 IPC 打通，契约类型全链路。
- **产出**：`shared/channels.ts`、`shared/ipc.types.ts`、`shared/errors.ts`、`electron/preload/index.ts`（`contextBridge` 暴露 `window.leazy`）、`electron/main/ipc/registry.ts`、示例通道 `app:ping`。
- **依赖**：M1-2、M1-3。
- **验收**：
  - 渲染层 `await window.leazy.ping()` 返回 `{ ok: true, data }` 信封。
  - 类型从 `shared` 全链路贯通，无 `any`。
  - preload 不含业务逻辑，仅做桥接。

### M1-5 文件系统服务最小集 + `fs:listDir`　`L`
- **目标**：端到端读取一个目录。
- **产出**：`electron/main/services/fs.service.ts`（`listDir` + 路径校验：`resolve` → `realpath` → 工作区白名单判定）、通道 `fs:listDir`、preload 暴露、渲染层简单列表组件。
- **依赖**：M1-4。
- **验收**：
  - 传入一个目录路径，渲染层显示条目（name / type / size / mtime）。
  - 越界路径（不在授权范围）返回 `E_PATH_OUT_OF_SCOPE`，不泄露本机路径。
  - 目录在前、按名称排序；隐藏项按参数过滤。

### M1-6 `workspace:open`（原生选择 + 授权）　`M`
- **目标**：形成「打开工作区 → 显示一层」的完整闭环。
- **产出**：workspace 服务/通道、`dialog.showOpenDialog` 选择目录、授权白名单登记、返回 `WorkspaceMeta`。
- **依赖**：M1-5。
- **验收**：
  - 工具栏「打开工作区」→ 选目录 → 渲染层获得 `WorkspaceMeta`。
  - 列表显示该目录一层内容；关闭应用前白名单有效。
  - 取消选择返回 `null`，无副作用。

### M1-7 Prisma 初始化与持久化服务　`L`
- **目标**：应用状态可持久化，并提前排除打包风险。
- **产出**：`electron/main/services/persistence.service.ts`（单例 `PrismaClient`）、启动早期注入 `DATABASE_URL`（指向 `userData/leazy.db`）、首次迁移、`settings:get/set` 最小实现。
- **依赖**：M1-2（可与 M1-5/6 并行）。
- **验收**：
  - 启动后写入并读回一条设置（如 `ui.theme`），重启后仍在。
  - 数据库文件落在 `userData`。
  - 记录一次「打包后 engine 是否可用」的结论（写入 `docs/design.md` §16 风险表的实际结果）。

### M1-8 基础外壳布局与主题　`M`
- **目标**：稳定的 IDE 视觉骨架。
- **产出**：侧栏（工作区列表 / 文件树占位）+ 主区 + 状态栏；暗色主题 token 应用。
- **依赖**：M1-1、M1-6。
- **验收**：
  - 布局在放大/缩小窗口时不破版（响应式基本可用）。
  - 暗色主题生效且对比度达标（与 README §7.1 一致）。

### M1-9 M1 端到端验收与文档　`S`
- **目标**：确认 DoD 全部满足并留痕。
- **产出**：验收记录（可追加到本文件末尾）、README / 文档同步。
- **依赖**：M1-0 ~ M1-8。
- **验收**：§1 的 DoD 七条逐条通过；`README.md` §8 的 M1 交付标志达成。

---

## 5. 建议实施顺序

1. M1-0 → M1-1 → M1-2 → M1-3（骨架跑起来）
2. M1-4 → M1-5 → M1-6（IPC + 文件读取闭环）
3. M1-7（并行推进，尽早验证 Prisma 风险）
4. M1-8 → M1-9（布局与验收）

---

## 6. 不在 M1 范围（勿误纳入）

- 代码编辑（Monaco）→ M3
- 文件增删改移 / watcher → M2
- 搜索 / 替换 → M4
- 图片 / Markdown 预览 → M5
- 临时文件模式、完整设置与主题切换 → M6
- 安装包（`electron-builder`）分发：**M1 可选**，跑通即可，正式打包可延后。

---

## 7. 风险与注意

| 风险 | 触发点 | 应对 |
| --- | --- | --- |
| Prisma query engine 在 Electron 运行时不可用 | M1-7 | 尽早验证；失败则切 better-sqlite3 / Kysely（schema 语义不变） |
| Next.js 静态导出与 Electron 协议加载 | M1-2 / M1-3 | 生产用自定义 `app://` 协议 + rewrite，避免 `file://` 路由问题 |
| dev 加载时序（窗口早于 dev server 就绪） | M1-2 | 启动重试 + 等待端口就绪再创建窗口 |
| 主进程 TS 与渲染层 TS 配置冲突 | M1-0 | 分离两份 `tsconfig`，`shared/` 用路径别名 |
| 路径校验一开始就写错 | M1-5 | 先实现 `realpath + 白名单` 最小版并补单元测试 |

---

## 8. 验收记录

> 待 M1 完成后填写（逐条对应 §1 DoD）。