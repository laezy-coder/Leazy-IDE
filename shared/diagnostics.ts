// 诊断包清单（manifest.json）的构建逻辑。纯函数，便于单测与复用。

import { snapshotSettings } from './redact'

export interface DiagnosticsAppInfo {
  name: string
  version: string
  electron: string
  node: string
  chrome: string
  v8: string
  packaged: boolean
  isDev: boolean
}

export interface DiagnosticsSystemInfo {
  platform: string
  release: string
  arch: string
  osVersion: string
  locale: string
  cpuCount: number
  totalMemoryMB: number
  freeMemoryMB: number
}

export interface DiagnosticsMainMemory {
  /** 单位 MB，仅保留数值。 */
  rssMB: number
  heapTotalMB: number
  heapUsedMB: number
  externalMB: number
  arrayBuffersMB: number
}

export interface DiagnosticsProcessMemory {
  pid: number
  type: string
  name?: string
  workingSetMB: number
  peakWorkingSetMB: number
  privateMB: number
}

export interface DiagnosticsMemoryInfo {
  main: DiagnosticsMainMemory
  processes: DiagnosticsProcessMemory[]
}

export interface StartupMark {
  /** 相对进程启动的毫秒数（process.uptime）。 */
  uptimeMs: number
  /** 记录时的 ISO 时间。 */
  at: string
  extra?: Record<string, unknown>
}

export interface DiagnosticsWorkspace {
  name: string
  path: string
}

export interface DiagnosticsLogFile {
  name: string
  bytes: number
}

export interface DiagnosticsApiKeyStatus {
  configured: boolean
  provider: string | null
  baseUrl: string | null
  model: string | null
}

export interface DiagnosticsManifestInput {
  app: DiagnosticsAppInfo
  system: DiagnosticsSystemInfo
  memory: DiagnosticsMemoryInfo
  startup: Record<string, StartupMark>
  workspaces: DiagnosticsWorkspace[]
  settings: Record<string, string>
  apiKeyStatus?: DiagnosticsApiKeyStatus | null
  logs: DiagnosticsLogFile[]
  generatedAt?: Date
  notes?: string[]
}

export interface DiagnosticsManifest {
  schemaVersion: 1
  generatedAt: string
  privacy: string
  app: DiagnosticsAppInfo
  system: DiagnosticsSystemInfo
  startup: {
    marks: Record<string, StartupMark>
    summary: {
      appReadyMs: number | null
      windowReadyToShowMs: number | null
      rendererReadyMs: number | null
    }
  }
  memory: DiagnosticsMemoryInfo
  workspaces: {
    count: number
    paths: string[]
  }
  settings: Record<string, string>
  apiKey: DiagnosticsApiKeyStatus | null
  logs: DiagnosticsLogFile[]
  notes: string[]
}

export const PRIVACY_NOTE =
  '本诊断包仅保存在本地，不会自动上传。日志与设置已脱敏：API Key、Authorization、token 等敏感值不会包含在内，文件内容与对话记录也不会写入。'

function markMs(marks: Record<string, StartupMark>, name: string): number | null {
  const mark = marks[name]
  return mark && Number.isFinite(mark.uptimeMs) ? Math.round(mark.uptimeMs) : null
}

export function buildDiagnosticsManifest(input: DiagnosticsManifestInput): DiagnosticsManifest {
  const generatedAt = (input.generatedAt ?? new Date()).toISOString()
  const marks = input.startup ?? {}
  const workspaces = input.workspaces ?? []
  const notes = [...(input.notes ?? [])]
  if (input.apiKeyStatus === undefined) {
    notes.push('未读取 API Key 状态。')
  }

  return {
    schemaVersion: 1,
    generatedAt,
    privacy: PRIVACY_NOTE,
    app: input.app,
    system: input.system,
    startup: {
      marks,
      summary: {
        appReadyMs: markMs(marks, 'app-ready'),
        windowReadyToShowMs: markMs(marks, 'window-ready-to-show'),
        rendererReadyMs: markMs(marks, 'renderer-ready'),
      },
    },
    memory: input.memory,
    workspaces: {
      count: workspaces.length,
      paths: workspaces.map((workspace) => workspace.path),
    },
    settings: snapshotSettings(input.settings ?? {}),
    apiKey: input.apiKeyStatus ?? null,
    logs: input.logs ?? [],
    notes,
  }
}
