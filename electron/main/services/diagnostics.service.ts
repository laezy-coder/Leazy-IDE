// 一键诊断导出：收集环境/启动/内存/工作区/脱敏设置与最近日志，打成 zip。
// 默认只写本地，不发起任何网络请求。

import { app, BrowserWindow, dialog } from 'electron'
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import os from 'node:os'
import type { IpcResult } from '@shared/ipc.types'
import { failFromError, ok } from '@shared/errors'
import {
  buildDiagnosticsManifest,
  type DiagnosticsAppInfo,
  type DiagnosticsApiKeyStatus,
  type DiagnosticsMainMemory,
  type DiagnosticsMemoryInfo,
  type DiagnosticsProcessMemory,
  type DiagnosticsSystemInfo,
} from '@shared/diagnostics'
import { createZip, type ZipEntry } from '@shared/zip'
import { redactString } from '@shared/redact'
import * as logger from './logger.service'
import * as persistence from './persistence.service'
import * as workspace from './workspace.service'
import * as secrets from './secret.service'
import { m } from '../i18n'

function mb(bytes: number): number {
  return Math.round((bytes / 1024 / 1024) * 10) / 10
}

function kbToMB(value: number | undefined): number {
  return Math.round(((value ?? 0) / 1024) * 10) / 10
}

function collectMainMemory(): DiagnosticsMainMemory {
  const usage = process.memoryUsage()
  return {
    rssMB: mb(usage.rss),
    heapTotalMB: mb(usage.heapTotal),
    heapUsedMB: mb(usage.heapUsed),
    externalMB: mb(usage.external),
    arrayBuffersMB: mb(usage.arrayBuffers ?? 0),
  }
}

function collectProcessMemory(): DiagnosticsProcessMemory[] {
  return app.getAppMetrics().map((metric) => {
    const memory = metric.memory as unknown as Record<string, number | undefined>
    return {
      pid: metric.pid,
      type: metric.type,
      name: metric.name,
      workingSetMB: kbToMB(memory.workingSetSize ?? memory.resident),
      peakWorkingSetMB: kbToMB(memory.peakWorkingSetSize),
      privateMB: kbToMB(memory.privateBytes ?? memory.private),
    }
  })
}

function collectMemory(): DiagnosticsMemoryInfo {
  return { main: collectMainMemory(), processes: collectProcessMemory() }
}

function collectSystemInfo(): DiagnosticsSystemInfo {
  return {
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    osVersion: os.version ? os.version() : '',
    locale: app.getLocale(),
    cpuCount: os.cpus().length,
    totalMemoryMB: mb(os.totalmem()),
    freeMemoryMB: mb(os.freemem()),
  }
}

function collectAppInfo(): DiagnosticsAppInfo {
  return {
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron ?? '',
    node: process.versions.node ?? '',
    chrome: process.versions.chrome ?? '',
    v8: process.versions.v8 ?? '',
    packaged: app.isPackaged,
    isDev: process.env.LEAZY_DEV === '1',
  }
}

async function collectApiKeyStatus(): Promise<DiagnosticsApiKeyStatus | null> {
  try {
    const res = await secrets.getApiKeyStatus()
    if (!res.ok) return null
    return {
      configured: res.data.configured,
      provider: res.data.provider,
      baseUrl: res.data.baseUrl ? redactString(res.data.baseUrl) : res.data.baseUrl,
      model: res.data.model,
    }
  } catch {
    return null
  }
}

function timestampName(date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('')
}

export interface DiagnosticsExportSummary {
  path: string
  bytes: number
  logFiles: number
  workspaces: number
}

/** 收集并写入诊断 zip；调用方负责选择目标路径。 */
export async function writeDiagnosticsZip(targetPath: string): Promise<DiagnosticsExportSummary> {
  // 先落盘已排队的日志，再读取，保证诊断包包含最近事件。
  await logger.flushLogger()
  const logSummaries = await logger.getLogSummaries()
  const logFiles = await logger.readLogFiles()

  const settingsRes = await persistence.allSettings()
  const workspacesRes = workspace.listWorkspaces()
  const workspaces = workspacesRes.ok
    ? workspacesRes.data.map((item) => ({ name: item.name, path: item.path }))
    : []

  const manifest = buildDiagnosticsManifest({
    app: collectAppInfo(),
    system: collectSystemInfo(),
    memory: collectMemory(),
    startup: logger.getStartupMarks(),
    workspaces,
    settings: settingsRes.ok ? settingsRes.data : {},
    apiKeyStatus: await collectApiKeyStatus(),
    logs: logSummaries.map((file) => ({ name: file.name, bytes: file.bytes })),
    notes: [
      m('mainProcess.diagStartup'),
      workspacesRes.ok ? '' : m('mainProcess.diagWorkspacesFailed', { message: workspacesRes.error.message }),
      settingsRes.ok ? '' : m('mainProcess.diagSettingsFailed', { message: settingsRes.error.message }),
    ].filter(Boolean),
  })

  const encoder = new TextEncoder()
  const entries: ZipEntry[] = [
    {
      path: 'manifest.json',
      data: encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`),
    },
    {
      path: 'README.txt',
      data: encoder.encode(
        [
          m('mainProcess.diagTitle'),
          '',
          m('mainProcess.diagManifest'),
          m('mainProcess.diagLogs'),
          '',
          m('mainProcess.diagLocal'),
          '',
        ].join('\n'),
      ),
    },
    ...logFiles.map((file) => ({ path: `logs/${file.name}`, data: file.data })),
  ]

  const zip = createZip(entries)
  await fsp.writeFile(targetPath, zip)
  logger.info('diagnostics.exported', {
    path: targetPath,
    bytes: zip.length,
    logFiles: logFiles.length,
    workspaces: workspaces.length,
  })
  return {
    path: targetPath,
    bytes: zip.length,
    logFiles: logFiles.length,
    workspaces: workspaces.length,
  }
}

export async function exportDiagnostics(
  win: BrowserWindow | null,
): Promise<IpcResult<string | null>> {
  try {
    const defaultName = `leazy-diagnostics-${timestampName()}.zip`
    const options: Electron.SaveDialogOptions = {
      title: m('mainProcess.exportDiagnosticsTitle'),
      buttonLabel: m('mainProcess.exportButton'),
      defaultPath: join(app.getPath('downloads'), defaultName),
      filters: [{ name: m('mainProcess.zipFilter'), extensions: ['zip'] }],
    }
    const picked = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    if (picked.canceled || !picked.filePath) return ok(null)

    const summary = await writeDiagnosticsZip(picked.filePath)
    return ok(summary.path)
  } catch (err) {
    logger.error('diagnostics.exportFailed', { error: err })
    return failFromError(err, m('mainProcess.exportDiagnosticsFailed'))
  }
}
