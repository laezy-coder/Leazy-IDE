// 性能基线采集：仅在 LEAZY_PERF=1 时启用。
// 基线模式记录启动检查点与内存；压力模式直接调用主进程真实服务，测量大工作区/大文件/长会话。

import { app, BrowserWindow } from 'electron'
import { promises as fsp } from 'node:fs'
import { dirname, join } from 'node:path'
import os from 'node:os'
import { EV } from '@shared/channels'
import type { StartupMark } from '@shared/diagnostics'
import * as logger from './logger.service'
import * as fs from './fs.service'
import * as search from './search.service'
import * as workspace from './workspace.service'
import { writeDiagnosticsZip } from './diagnostics.service'

interface StressFixture {
  workspace: string
  hugeText: string
  hugeJson: string
  sessionFile: string
  pattern?: string
}

interface PerfConfig {
  outPath: string
  workspacePath?: string
  settleMs: number
  stressFixture?: string
}

export interface MemorySample {
  label: string
  uptimeMs: number
  main: {
    rssMB: number
    heapUsedMB: number
    heapTotalMB: number
    externalMB: number
  }
  processes: Array<{
    pid: number
    type: string
    name?: string
    workingSetMB: number
    peakWorkingSetMB: number
    privateMB: number
  }>
  peak?: { rssMB: number; heapUsedMB: number }
}

interface StressStep {
  name: string
  elapsedMs: number
  details: Record<string, unknown>
  memory?: MemorySample
}

let config: PerfConfig | null = null
let attachedWindow: BrowserWindow | null = null
let finished = false
let fallbackTimer: ReturnType<typeof setTimeout> | null = null
let rendererReady = false

const MB = 1024 * 1024

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function envInfo(): Record<string, unknown> {
  return {
    generatedAt: new Date().toISOString(),
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    cpuCount: os.cpus().length,
    totalMemoryMB: round(os.totalmem() / MB),
    packaged: app.isPackaged,
  }
}

export function initPerf(): PerfConfig | null {
  if (process.env.LEAZY_PERF !== '1') return null
  config = {
    outPath: process.env.LEAZY_PERF_OUT || join(process.cwd(), 'perf-result.json'),
    workspacePath: process.env.LEAZY_PERF_WORKSPACE || undefined,
    settleMs: Math.max(500, Number(process.env.LEAZY_PERF_SETTLE_MS) || 3000),
    stressFixture: process.env.LEAZY_PERF_STRESS || undefined,
  }
  return config
}

export function isPerfMode(): boolean {
  return config !== null
}

export function isStressMode(): boolean {
  return Boolean(config?.stressFixture && !config.workspacePath)
}

function sampleMemory(label: string): MemorySample {
  const usage = process.memoryUsage()
  return {
    label,
    uptimeMs: Math.round(process.uptime() * 1000),
    main: {
      rssMB: round(usage.rss / MB),
      heapUsedMB: round(usage.heapUsed / MB),
      heapTotalMB: round(usage.heapTotal / MB),
      externalMB: round(usage.external / MB),
    },
    processes: app.getAppMetrics().map((metric) => {
      const memory = metric.memory as unknown as Record<string, number | undefined>
      return {
        pid: metric.pid,
        type: metric.type,
        name: metric.name,
        workingSetMB: round((memory.workingSetSize ?? memory.resident ?? 0) / 1024),
        peakWorkingSetMB: round((memory.peakWorkingSetSize ?? 0) / 1024),
        privateMB: round((memory.privateBytes ?? memory.private ?? 0) / 1024),
      }
    }),
  }
}

function startPeakSampler(): { stop: () => { rssMB: number; heapUsedMB: number } } {
  let peakRss = process.memoryUsage().rss
  let peakHeap = process.memoryUsage().heapUsed
  const timer = setInterval(() => {
    const usage = process.memoryUsage()
    peakRss = Math.max(peakRss, usage.rss)
    peakHeap = Math.max(peakHeap, usage.heapUsed)
  }, 100)
  timer.unref?.()
  return {
    stop: () => {
      clearInterval(timer)
      const usage = process.memoryUsage()
      return {
        rssMB: round(Math.max(peakRss, usage.rss) / MB),
        heapUsedMB: round(Math.max(peakHeap, usage.heapUsed) / MB),
      }
    },
  }
}

async function writeResult(payload: Record<string, unknown>): Promise<void> {
  await logger.flushLogger()
  await fsp.mkdir(dirname(config?.outPath ?? '.'), { recursive: true })
  await fsp.writeFile(config?.outPath ?? 'perf-result.json', `${JSON.stringify(payload, null, 2)}\n`)
}

function finishWith(payload: Record<string, unknown>): void {
  if (finished) return
  finished = true
  if (fallbackTimer) {
    clearTimeout(fallbackTimer)
    fallbackTimer = null
  }
  void writeResult(payload).finally(() => app.exit(0))
}

/* ---------------- 基线模式 ---------------- */

function baselineResult(samples: MemorySample[], workspaces: string[]): Record<string, unknown> {
  return {
    schemaVersion: 1,
    mode: 'baseline',
    environment: envInfo(),
    startup: logger.getStartupMarks() as Record<string, StartupMark>,
    workspaces,
    memory: samples,
  }
}

async function finishBaseline(): Promise<void> {
  if (finished) return
  const samples: MemorySample[] = [sampleMemory('idle')]
  const opened: string[] = []

  const workspacePath = config?.workspacePath
  const win = attachedWindow
  if (workspacePath && win && !win.isDestroyed()) {
    const authorized = await workspace.openWorkspace(null, { path: workspacePath })
    if (authorized.ok && authorized.data) {
      opened.push(authorized.data.path)
      win.webContents.send(EV.openPath, authorized.data.path)
      logger.info('perf.workspaceOpenRequested', { path: authorized.data.path })
    }
    await new Promise((resolve) => setTimeout(resolve, config?.settleMs ?? 3000))
    samples.push(sampleMemory('after-workspace-open'))
  }

  // 基线运行可选地同步验证诊断导出（真实写 zip，不走保存对话框）。
  let diagnostics: unknown = null
  const diagnosticsOut = process.env.LEAZY_PERF_DIAGNOSTICS_OUT
  if (diagnosticsOut) {
    try {
      diagnostics = await writeDiagnosticsZip(diagnosticsOut)
    } catch (err) {
      logger.error('perf.diagnosticsExportFailed', { error: err })
      diagnostics = { error: err instanceof Error ? err.message : String(err) }
    }
  }

  finishWith({ ...baselineResult(samples, opened), diagnostics })
}

export function attachPerfWindow(win: BrowserWindow): void {
  if (!config) return
  attachedWindow = win
  win.once('ready-to-show', () => logger.markStartup('window-ready-to-show'))
  win.webContents.once('did-finish-load', () => {
    logger.markStartup('window-did-finish-load')
    // 仅基线模式：确认 preload 与渲染层脚本是否真的执行。
    void win.webContents
      .executeJavaScript(
        `({ href: location.href, leazy: typeof window.leazy, rendererReady: typeof window.leazy?.app?.rendererReady, scripts: document.scripts.length, hasRoot: !!document.querySelector('body > div'), text: (document.body?.innerText ?? '').slice(0, 120) })`,
      )
      .then((probe) => logger.info('perf.rendererProbe', probe))
      .catch((err: unknown) => logger.warn('perf.rendererProbeFailed', { error: err }))
  })
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    logger.info('perf.rendererConsole', {
      level,
      message: message.slice(0, 500),
      line,
      source: sourceId,
    })
  })
  win.webContents.on('preload-error', (_e, preloadPath, err) => {
    logger.error('perf.preloadError', { preloadPath, error: err })
  })
  win.webContents.on('did-fail-load', (_e, code, description, url) => {
    logger.error('perf.windowLoadFailed', { code, description, url })
  })
  fallbackTimer = setTimeout(() => {
    logger.warn('perf.rendererReadyTimeout', { rendererReady })
    void finishBaseline()
  }, 20_000)
}

export function onRendererReady(info: { elapsedMs?: number }): void {
  if (rendererReady) return
  rendererReady = true
  logger.markStartup('renderer-ready', {
    rendererElapsedMs: typeof info?.elapsedMs === 'number' ? Math.round(info.elapsedMs) : undefined,
  })
  if (!config) return
  setTimeout(() => {
    void finishBaseline()
  }, config.settleMs)
}

/* ---------------- 压力模式 ---------------- */

async function timeStep(
  name: string,
  fn: () => Promise<Record<string, unknown>>,
): Promise<StressStep> {
  const sampler = startPeakSampler()
  const started = performance.now()
  let details: Record<string, unknown>
  try {
    details = await fn()
  } catch (err) {
    details = { error: err instanceof Error ? err.message : String(err) }
  }
  const elapsedMs = round(performance.now() - started)
  const peak = sampler.stop()
  const memory = sampleMemory(name)
  memory.peak = peak
  return { name, elapsedMs, details, memory }
}

async function scanTree(root: string): Promise<Record<string, unknown>> {
  const queue = [root]
  let directories = 0
  let files = 0
  let bytes = 0
  const started = performance.now()
  while (queue.length > 0) {
    const dir = queue.shift() as string
    const listing = await fs.listDir({ path: dir, includeHidden: false })
    if (!listing.ok) continue
    directories += 1
    for (const entry of listing.data) {
      if (entry.type === 'directory') {
        queue.push(entry.path)
      } else if (entry.type === 'file') {
        files += 1
        bytes += entry.size
      }
    }
  }
  return {
    directories,
    files,
    bytes,
    elapsedMs: round(performance.now() - started),
  }
}

async function runStress(): Promise<void> {
  if (!config?.stressFixture) return
  const fixture = JSON.parse(await fsp.readFile(config.stressFixture, 'utf8')) as StressFixture
  const steps: StressStep[] = []

  const auth = await workspace.openWorkspace(null, { path: fixture.workspace })
  steps.push({
    name: 'authorize-workspace',
    elapsedMs: 0,
    details: { ok: auth.ok, path: fixture.workspace },
  })
  // 大文件位于工作区之外，按“打开单个文件”的授权模型单独授权其目录。
  const filesDir = dirname(fixture.hugeText)
  if (filesDir !== fixture.workspace) {
    const filesAuth = await workspace.openWorkspace(null, { path: filesDir })
    steps.push({
      name: 'authorize-large-files',
      elapsedMs: 0,
      details: { ok: filesAuth.ok, path: filesDir },
    })
  }

  let fixtureStats: Record<string, unknown> = {}
  try {
    const st = await fsp.stat(fixture.workspace)
    fixtureStats.workspaceMtime = st.mtimeMs
  } catch {
    // ignore
  }

  steps.push(await timeStep('directory-tree-walk', () => scanTree(fixture.workspace)))

  const runContentSearch = async (): Promise<Record<string, unknown>> => {
    const result = await search.search({
      root: fixture.workspace,
      pattern: fixture.pattern ?? 'needle',
      isRegex: false,
      caseSensitive: false,
      wholeWord: false,
      maxResults: 1000,
    })
    if (!result.ok) return { ok: false, error: result.error.message }
    return {
      ok: true,
      engine: result.data.engine,
      scanned: result.data.scanned,
      items: result.data.items.length,
      done: result.data.done,
    }
  }

  search.invalidateContentIndex(fixture.workspace)
  steps.push(await timeStep('content-search-cold-index', runContentSearch))
  steps.push(await timeStep('content-search-warm-index', runContentSearch))

  steps.push(
    await timeStep('open-large-text', async () => {
      const result = await fs.readText({ path: fixture.hugeText })
      if (!result.ok) return { ok: false, error: result.error.message }
      return {
        ok: true,
        size: result.data.size,
        truncated: result.data.truncated,
        readOnly: result.data.readOnly,
        contentLength: result.data.content.length,
      }
    }),
  )

  steps.push(
    await timeStep('parse-large-json', async () => {
      const raw = await fsp.readFile(fixture.hugeJson, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      return {
        ok: true,
        bytes: raw.length,
        records: Array.isArray(parsed) ? parsed.length : null,
      }
    }),
  )

  steps.push(
    await timeStep('load-long-session', async () => {
      const raw = await fsp.readFile(fixture.sessionFile, 'utf8')
      const parsed = JSON.parse(raw) as Array<{ turns?: unknown[] }>
      const threads = Array.isArray(parsed) ? parsed.length : 0
      let turns = 0
      for (const thread of parsed) {
        if (Array.isArray(thread?.turns)) turns += thread.turns.length
      }
      return { ok: true, bytes: raw.length, threads, turns }
    }),
  )

  const result = {
    schemaVersion: 1,
    mode: 'stress',
    environment: envInfo(),
    fixture: { ...fixture, stats: fixtureStats },
    startup: logger.getStartupMarks() as Record<string, StartupMark>,
    steps,
    memory: steps.map((step) => step.memory).filter(Boolean),
  }
  logger.info('perf.stressCompleted', {
    steps: steps.map((step) => ({ name: step.name, elapsedMs: step.elapsedMs })),
  })
  await writeResult(result)
  app.exit(0)
}

/** 在 app ready 后调用；压力模式无窗口运行。 */
export async function runStressMode(): Promise<void> {
  if (!isStressMode()) return
  try {
    await runStress()
  } catch (err) {
    logger.error('perf.stressFailed', { error: err })
    await writeResult({
      schemaVersion: 1,
      mode: 'stress',
      environment: envInfo(),
      error: err instanceof Error ? err.stack ?? err.message : String(err),
    })
    app.exit(1)
  }
}
