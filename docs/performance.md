# Leazy IDE 性能与稳定性基线

> 测量日期：2026-12-07 · Windows 11 Pro（10.0.26300）· Intel Core i7-8565U（8 线程）· 16 GB RAM
> Electron 33.4.11（内置 Node 20.18.3 / Chromium 130）· 应用 0.1.0
> 所有数字来自本机可重复脚本，原始数据保存在 `perf-results/`（已 gitignore，不提交）。

## 1. 如何复现

```powershell
npm install
npm run build          # next build + electron 主进程构建
npm run perf:baseline  # 3 次冷启动 + 内存 + 包体
npm run perf:stress    # 生成 10k 文件 / 60MB 大文件 / 10000 条消息的临时 fixture
npm run perf:diagnostics # 真实导出一个诊断 zip 并校验清单与脱敏
```

可选参数：

```powershell
node scripts/perf-baseline.mjs --runs=5 --workspace="D:\some\workspace"
node scripts/perf-stress.mjs --files=20000 --file-mb=100 --turns=1000 --keep
```

- 基线使用独立的临时 `userData`（`LEAZY_PERF_USER_DATA`），避免旧数据库、旧日志与缓存干扰。
- 压力测试的 fixture 放在系统临时目录，默认结束后删除；`--keep` 可保留。
- `perf:baseline` 不会自动执行 `next build`；请先确保 `out/` 与 `dist-electron/` 是最新产物。
  若开发服务器占用 3000 端口，不要同时执行 `next build`。

## 2. 测量口径

| 指标 | 口径 |
| --- | --- |
| app-ready | `app.whenReady()` 触发时，`process.uptime()` 相对进程启动的毫秒数 |
| 主窗口 ready-to-show | 主窗口首次可绘制（`ready-to-show`）相对进程启动 |
| 渲染完成可交互 | 页面完成 hydration 后，连续两帧 `requestAnimationFrame` 回调中上报的时刻（`app:rendererReady`） |
| 空闲内存 | 渲染层可交互后再等待 3 秒采样；主进程取 `process.memoryUsage().rss`，渲染进程取 `app.getAppMetrics().memory.workingSetSize` |
| 包体 | `out/`、`dist-electron/`、`release/win-unpacked` 递归求和；`app.asar` 与安装包取文件大小 |
| 压力测试 | 直接调用主进程真实服务（`fs.listDir`、`search.search`、`fs.readText`），并用 100ms 采样器记录 RSS/heap 峰值 |

启动耗时包含 Electron 自身初始化；数字受磁盘缓存、后台负载、GPU 驱动影响，建议看多次运行的中位数。

## 3. 基线结果（3 次冷启动，中位数）

| 阶段 | 中位数 | 三次原始值 |
| --- | ---: | --- |
| app-ready | **179 ms** | 170 / 289 / 179 ms |
| 主窗口 ready-to-show | **812 ms** | 762 / 1311 / 812 ms |
| 渲染完成可交互 | **973 ms** | 918 / 1643 / 973 ms |

内存（空闲）：

| 进程 | 中位数 |
| --- | ---: |
| 主进程 RSS | **105.5 MB** |
| 渲染进程工作集 | **90.4 MB** |

> 第 2 次运行明显偏高（ready-to-show 1311 ms、可交互 1643 ms），属于本机瞬时负载/磁盘缓存波动；中位数更能代表常态。

### 包体

| 产物 | 大小 |
| --- | ---: |
| `out/`（renderer，179 个文件） | **18.4 MB** |
| `dist-electron/` | **1.2 MB** |
| `release/win-unpacked/`（未压缩） | **521.1 MB** |
| `resources/app.asar` | **115.9 MB** |
| `Leazy IDE Setup 0.1.0.exe` | **128.8 MB**（复用了已有安装包，本次未重新生成安装器） |

`app.asar` 的主要体积是生产依赖（Monaco、Next、Prisma/xterm 等）与 `out/`，不是应用源码。

## 4. 压力测试结果

Fixture：10,000 个文本文件（551 个目录，2.6 MB）、60 MB 文本、60.2 MB JSON（346,000 条记录）、20 个会话 × 500 轮 = 10,000 条消息（1.1 MB）。

| 场景 | 耗时 | 内存峰值（RSS / heap） | 说明 |
| --- | ---: | ---: | --- |
| 目录树全量遍历（10k 文件） | **858 ms** | 81.8 MB / 9.2 MB | 主进程 `listDir` 逐目录读取；UI 中文件树是懒加载，实际首屏更轻 |
| 内容搜索 · 首次（建索引） | **5,427 ms** | 97.9 MB / 16.2 MB | 9,991 个文件全部扫描，命中 1,000 |
| 内容搜索 · 命中缓存 | **14 ms** | 97.9 MB / 15.9 MB | 索引 TTL 60 秒；这是日常搜索的稳态 |
| 打开 60 MB 文本 | **34.9 ms** | 138.1 MB / 31.7 MB | 按设计截断到 20 MB（20,971,520 字符），只读 |
| 解析 60.2 MB JSON | **462 ms** | 218.4 MB / 133.8 MB | 346,000 条记录；用于对比长会话/大 JSON 代价 |
| 加载长会话（10,000 条消息） | **31.4 ms** | 223.6 MB / 140.5 MB | 读取 + `JSON.parse` + 统计轮次；渲染层还会做一次结构校验 |

大工作区窗口（启动后自动打开 10k 文件工作区）：

| 指标 | 数值 |
| --- | ---: |
| ready-to-show | 927 ms |
| 渲染完成可交互 | 1,081 ms |
| 空闲主进程 RSS | 105.2 MB |
| 打开工作区后主进程 RSS | 132.0 MB |
| 打开工作区后渲染进程工作集 | 98.4 MB |

结论：在当前规模下，目录与文件服务没有失控路径；真正的冷启动成本主要是 Electron + Next 首帧（约 0.9–1.0 s）。大文件读取被 20 MB 上限保护，内存峰值可预期。首次内容索引是最慢的一次性操作（10k 文件约 5.4 s），之后搜索在十几毫秒内完成。

## 5. 本次修复的低效路径

### 5.1 生产构建在 `file://` 下不 hydrate（关键修复）

Next 静态导出默认生成 `/_next/...` 绝对资源路径；Electron 用 `loadFile` 以 `file://` 打开时，这些请求会解析到磁盘根目录并全部失败。表现为：窗口能显示服务端渲染的静态外壳（`ready-to-show` 正常），但 React 从未 hydrate，所有交互失效，`renderer-ready` 永远不触发。

修复：`next.config.mjs` 在生产构建使用相对前缀。

```js
assetPrefix: process.env.NODE_ENV === 'production' ? './' : undefined
```

修复后 `renderer-ready` 稳定上报，打包产物的交互恢复。开发模式（`next dev`）不受影响。

### 5.2 超大目录一次性打开过多 stat 句柄

`fs.listDir` 原先把目录内所有条目一次性 `Promise.all`，上万文件时会同时发起上万次 `stat`。改为最多 64 个并发（`mapConcurrent`），排序与返回结构不变。

### 5.3 内容索引串行读取

`search.service.ts` 的 `buildContentIndex` 原先逐文件 `await` stat + read，在 Windows 上 10k 文件需要约 17 秒。改为目录内最多 16 个文件并发读取，并保留文件数（20,000）、总字节数（48 MB）上限与读取后的二次复核。

同一工作区的首次内容搜索从约 **17,051 ms 降到 5,427 ms**（全量扫描 9,991 文件）；索引命中后稳定在 **14 ms**。

### 5.4 递归深度与索引容量

- 目录搜索 / 替换 / 索引构建统一增加 64 层递归深度上限，避免异常深目录导致栈或耗时失控。
- 内容索引文件上限从 6,000 提升到 20,000，使 10k+ 文件的常见工作区也能完整建索引；总字节上限仍为 48 MB。

## 6. 本地日志

- 位置：`%APPDATA%\leazy-ide\logs\main.log`（即 `app.getPath('userData')/logs`）。
- 格式：JSON Lines，字段 `ts`、`level`、`pid`、`event`、`data`；只记录事件与结构化字段。
- 轮转：单文件 5 MB，最多 5 个文件（`main.log` + `main.1.log` … `main.4.log`），合计约 25 MB。轮转策略是纯函数 `shared/log-rotation.ts`，有单元测试。
- 脱敏：写日志前统一经过 `shared/redact.ts`：
  - 敏感字段名（`apiKey`、`authorization`、`token`、`secret`、`password`、`cookie`、`credential` 等）整体替换为 `[REDACTED]`；
  - 字符串层面的 `sk-...`、GitHub/GCP/AWS/Slack Key、JWT、`Bearer`、`Authorization:`、URL 查询参数、`password=...` 等模式；
  - 日志导出时再做一次防御性扫描。
- 渲染层：`RendererTelemetry` 监听 `window.error` 与 `unhandledrejection`，通过 `logs:report` 汇总到主进程；对同一错误做去重。
- 不记录文件内容；不访问网络；默认只写本地。

主进程还会记录应用启动/退出、窗口加载失败、渲染进程崩溃、子进程退出等生命周期事件。

## 7. 一键诊断导出

入口：

- 菜单「帮助 → 导出诊断信息…」
- 命令面板「帮助 / 导出诊断信息…」

行为：弹出系统保存对话框 → 选择位置 → 主进程生成 zip → 状态栏显示保存路径。取消时不会写文件。默认导出文件名 `leazy-diagnostics-YYYYMMDD-HHmmss.zip`。

zip 内容：

```text
manifest.json  应用版本、Electron/Node/Chrome/V8、OS、启动检查点、内存、工作区数量与路径、
               脱敏后的设置快照、API Key 是否已配置（不含明文）、日志清单、隐私说明
README.txt     说明文件
logs/          最近的主进程日志（含轮转备份，已脱敏）
```

- 设置快照：敏感键替换为 `[REDACTED]`；会话/对话类键整体标记为 `[OMITTED]`；其余值脱敏并截断。
- 不包含文件内容、对话内容、API Key 明文。
- 不上传任何数据；只有用户主动选择保存位置时才写本地文件。

端到端验证（会真实启动一次应用并写入假密钥）：

```powershell
npm run perf:diagnostics
```

当前示例产物：`perf-results/diagnostics-sample.zip`（5.3 KB，条目 `manifest.json`、`README.txt`、`logs/main.log`）。
验证结果：清单字段完整，假密钥 `sk-test-LEAKCANARY-...` 未出现在任何条目中，日志中出现 `[REDACTED]`。

## 8. 已知限制与后续建议

- `renderer-ready` 是“应用外壳可交互”，不是 Monaco 首次内容绘制；如需更细指标，可再记录编辑器 chunk 加载与首个模型创建时间。
- 压力测试的长会话加载在 Node 侧测量 `JSON.parse` + 轮次统计；渲染层 `normalizeThread` 还会做结构校验，耗时略高。
- 首次内容索引仍是 10k 文件约 5 秒的一次性成本；若用户频繁切换超大工作区，可考虑持久化索引或后台预建。
- `app.asar` 115.9 MB 主要来自生产依赖；后续可通过裁剪 locales、移除未使用依赖、拆分 Prisma engine 进一步压缩。
- 安装包本次未重新生成（`electron-builder --win --dir` 只更新未压缩目录），128.8 MB 为已有安装器大小。

## 9. 原始数据

- `perf-results/baseline-latest.json`：最近一次基线（含每次运行的完整内存样本）
- `perf-results/stress-latest.json`：最近一次压力测试（含每一步的详细字段与内存峰值）
- `perf-results/diagnostics-sample.zip`：诊断导出示例

这些文件均被 `.gitignore` 忽略，不会进入提交。
