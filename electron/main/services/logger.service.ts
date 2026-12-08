// 主进程结构化日志：写入 userData/logs，按大小轮转，写前统一脱敏。
// 只记录事件与结构化字段，绝不主动记录文件内容；默认只写本地。

import { app } from 'electron'
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { backupPath, planRotation } from '@shared/log-rotation'
import { redactString, redactValue } from '@shared/redact'
import type { StartupMark } from '@shared/diagnostics'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LoggerOptions {
  dir?: string
  filePath?: string
  maxBytes?: number
  maxFiles?: number
}

export interface RendererLogInput {
  level?: LogLevel | string
  message?: string
  stack?: string
  source?: string
  url?: string
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024
const DEFAULT_MAX_FILES = 5

let logDir: string | null = null
let logPath: string | null = null
let maxBytes = DEFAULT_MAX_BYTES
let maxFiles = DEFAULT_MAX_FILES
let currentBytes = 0
let ready: Promise<void> | null = null
let queue: Promise<void> = Promise.resolve()
let failureCount = 0
let exiting = false
const startupMarks: Record<string, StartupMark> = {}

function uptimeMs(): number {
  return Math.round(process.uptime() * 1000)
}

export function initLogger(options: LoggerOptions = {}): void {
  if (logDir) return
  maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  maxFiles = Math.max(1, options.maxFiles ?? DEFAULT_MAX_FILES)
  logDir = options.dir ?? join(app.getPath('userData'), 'logs')
  logPath = options.filePath ?? join(logDir, 'main.log')
  ready = (async () => {
    await fsp.mkdir(logDir as string, { recursive: true })
    try {
      const st = await fsp.stat(logPath as string)
      currentBytes = st.size
    } catch {
      currentBytes = 0
    }
  })()
  ready.catch((err: unknown) => {
    failureCount += 1
    console.error('[logger] 无法初始化日志目录：', err)
  })
}

function ensureReady(): Promise<void> {
  if (!ready) initLogger()
  return ready ?? Promise.resolve()
}

async function applyRotation(incomingBytes: number): Promise<void> {
  if (!logPath) return
  const steps = planRotation(logPath, currentBytes, incomingBytes, { maxBytes, maxFiles })
  if (steps.length === 0) return
  for (const step of steps) {
    try {
      if (step.op === 'remove') {
        await fsp.unlink(step.path)
      } else {
        await fsp.rename(step.from, step.to)
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') {
        // 单个备份操作失败不应阻断写日志；记录到控制台后继续。
        if (failureCount < 3) console.error('[logger] 轮转失败：', err)
      }
    }
  }
  currentBytes = 0
}

async function appendLine(line: string): Promise<void> {
  await ensureReady()
  if (!logPath) return
  const bytes = Buffer.byteLength(line, 'utf8')
  await applyRotation(bytes)
  try {
    await fsp.appendFile(logPath, line, 'utf8')
    currentBytes += bytes
  } catch (err) {
    failureCount += 1
    if (failureCount <= 3) console.error('[logger] 写入日志失败：', err)
  }
}

function serialize(entry: Record<string, unknown>): string {
  try {
    return `${JSON.stringify(entry)}\n`
  } catch {
    return `${JSON.stringify({
      ts: new Date().toISOString(),
      level: entry.level,
      event: entry.event,
      data: '[unserializable]',
    })}\n`
  }
}

export function log(level: LogLevel, event: string, data?: unknown): void {
  if (exiting) return
  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    pid: process.pid,
    event,
  }
  if (data !== undefined) entry.data = redactValue(data)
  const line = serialize(entry)
  queue = queue.then(() => appendLine(line)).catch(() => undefined)
}

export const debug = (event: string, data?: unknown): void => log('debug', event, data)
export const info = (event: string, data?: unknown): void => log('info', event, data)
export const warn = (event: string, data?: unknown): void => log('warn', event, data)
export const error = (event: string, data?: unknown): void => log('error', event, data)

/** 等待已排队的日志落盘；退出或导出诊断前调用。 */
export async function flushLogger(): Promise<void> {
  await queue
}

export function markStartup(name: string, extra?: Record<string, unknown>): StartupMark {
  const mark: StartupMark = {
    uptimeMs: uptimeMs(),
    at: new Date().toISOString(),
  }
  if (extra) mark.extra = redactValue(extra) as Record<string, unknown>
  startupMarks[name] = mark
  info('startup.checkpoint', { name, uptimeMs: mark.uptimeMs, ...(extra ?? {}) })
  return mark
}

export function getStartupMarks(): Record<string, StartupMark> {
  return { ...startupMarks }
}

export function getLogDir(): string | null {
  return logDir
}

export function getLogPath(): string | null {
  return logPath
}

export interface LogFileSummary {
  name: string
  bytes: number
  path: string
}

function candidateLogPaths(): string[] {
  if (!logPath) return []
  const paths = [logPath]
  for (let i = 1; i < maxFiles; i += 1) paths.push(backupPath(logPath, i))
  return paths
}

export async function getLogSummaries(): Promise<LogFileSummary[]> {
  const out: LogFileSummary[] = []
  for (const path of candidateLogPaths()) {
    try {
      const st = await fsp.stat(path)
      out.push({ name: path.split(/[/\\]/).pop() ?? path, bytes: st.size, path })
    } catch {
      // 尚未生成该备份
    }
  }
  return out
}

const SUSPICIOUS_LINE = /(api[-_]?key|authorization|bearer|token|secret|password|sk-[A-Za-z0-9])/i

function sanitizeLogText(text: string): string {
  return text
    .split('\n')
    .map((line) => (SUSPICIOUS_LINE.test(line) ? redactString(line) : line))
    .join('\n')
}

export interface LogFileContent {
  name: string
  data: Uint8Array
}

/** 读取全部日志（含备份），供诊断包使用；返回前再做一次防御性脱敏。 */
export async function readLogFiles(): Promise<LogFileContent[]> {
  await flushLogger()
  const out: LogFileContent[] = []
  for (const path of candidateLogPaths()) {
    try {
      const raw = await fsp.readFile(path, 'utf8')
      out.push({
        name: path.split(/[/\\]/).pop() ?? path,
        data: new TextEncoder().encode(sanitizeLogText(raw)),
      })
    } catch {
      // 文件不存在则跳过
    }
  }
  return out
}

/** 关闭应用前调用，标记不再接受新日志。 */
export function beginLoggerShutdown(): void {
  exiting = true
}

export function logRendererReport(input: RendererLogInput): void {
  const level: LogLevel =
    input?.level === 'debug' || input?.level === 'info' || input?.level === 'warn'
      ? input.level
      : 'error'
  log(level, 'renderer.report', {
    message: typeof input?.message === 'string' ? input.message : String(input?.message ?? ''),
    stack: input?.stack,
    source: input?.source,
    url: input?.url,
  })
}

let handlersInstalled = false

/** 捕获主进程未处理异常/拒绝，写入本地日志后保留默认控制台输出。 */
export function installMainErrorHandlers(): void {
  if (handlersInstalled) return
  handlersInstalled = true
  process.on('uncaughtException', (err) => {
    log('error', 'process.uncaughtException', { error: err })
    console.error('[leazy] uncaughtException', err)
  })
  process.on('unhandledRejection', (reason) => {
    log('error', 'process.unhandledRejection', { reason })
    console.error('[leazy] unhandledRejection', reason)
  })
}
