// Agent 运行的检查点存储：按 runId 保存被修改文件的原始字节。
// 纯 Node 模块（不依赖 Electron），便于单元测试。
//
// 目录结构：
//   <baseDir>/<runId>/manifest.json
//   <baseDir>/<runId>/files/000-<hash>.orig
//
// 回滚只接受工作区内的相对路径，且调用方可以再附加 isPathAllowed 校验。

import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

export const AGENT_CHECKPOINT_MAX_FILE_BYTES = 1_500_000
export const AGENT_CHECKPOINT_MAX_TOTAL_BYTES = 16_000_000
export const AGENT_CHECKPOINT_MAX_FILES = 100
export const AGENT_CHECKPOINT_KEEP_RUNS = 20

export interface AgentCheckpointFileEntry {
  /** 相对于工作区根目录，统一使用 /。 */
  path: string
  existed: boolean
  size: number
  /** files/ 下的文件名；新文件为空字符串。 */
  stored: string
  capturedAt: number
}

export interface AgentCheckpointManifest {
  version: 1
  runId: string
  workspacePath: string
  createdAt: number
  updatedAt: number
  files: AgentCheckpointFileEntry[]
  totalBytes: number
  rolledBackAt?: number
}

export interface AgentRollbackReport {
  runId: string
  restored: string[]
  deleted: string[]
  failed: Array<{ path: string; message: string }>
}

type CaptureResult = { ok: true; skipped?: boolean } | { ok: false; error: string }

const RUN_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/

export function isValidAgentRunId(runId: unknown): runId is string {
  return typeof runId === 'string' && RUN_ID_PATTERN.test(runId)
}

export function agentCheckpointsRoot(baseDir: string): string {
  return join(baseDir, 'agent-checkpoints')
}

function runDir(baseDir: string, runId: string): string {
  return join(baseDir, runId)
}

function manifestPath(baseDir: string, runId: string): string {
  return join(runDir(baseDir, runId), 'manifest.json')
}

function normalizeWorkspaceKey(path: string | null | undefined): string {
  if (!path) return ''
  const normalized = resolve(path).replace(/\\/g, '/').replace(/\/+$/, '')
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export function isPathInsideWorkspace(workspacePath: string, absPath: string): boolean {
  const root = resolve(workspacePath)
  const target = resolve(absPath)
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

export function normalizeCheckpointRelPath(relPath: string): string | null {
  if (typeof relPath !== 'string' || !relPath.trim()) return null
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\/+/, '')
  if (!normalized || normalized === '.') return null
  if (normalized.startsWith('/') || /^[a-zA-Z]:\//.test(normalized)) return null
  if (normalized.split('/').some((part) => part === '..' || part === '')) return null
  return normalized
}

async function readManifest(
  baseDir: string,
  runId: string,
): Promise<AgentCheckpointManifest | null> {
  try {
    const raw = await fsp.readFile(manifestPath(baseDir, runId), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const data = parsed as Partial<AgentCheckpointManifest>
    if (data.version !== 1 || !isValidAgentRunId(data.runId)) return null
    if (typeof data.workspacePath !== 'string') return null
    if (!Array.isArray(data.files)) return null
    return {
      version: 1,
      runId: data.runId,
      workspacePath: data.workspacePath,
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      files: data.files.filter(
        (entry): entry is AgentCheckpointFileEntry =>
          Boolean(entry) &&
          typeof entry.path === 'string' &&
          typeof entry.existed === 'boolean' &&
          typeof entry.size === 'number' &&
          typeof entry.stored === 'string',
      ),
      totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
      ...(typeof data.rolledBackAt === 'number' ? { rolledBackAt: data.rolledBackAt } : {}),
    }
  } catch {
    return null
  }
}

async function writeManifest(baseDir: string, manifest: AgentCheckpointManifest): Promise<void> {
  const target = manifestPath(baseDir, manifest.runId)
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`
  await fsp.writeFile(tmp, JSON.stringify(manifest), 'utf8')
  await fsp.rename(tmp, target)
}

export async function ensureAgentCheckpoint(
  baseDir: string,
  runId: string,
  workspacePath: string,
): Promise<{ ok: true; manifest: AgentCheckpointManifest } | { ok: false; error: string }> {
  if (!isValidAgentRunId(runId)) return { ok: false, error: '无效的运行标识。' }
  if (!workspacePath) return { ok: false, error: '缺少工作区路径。' }
  const existing = await readManifest(baseDir, runId)
  if (existing) {
    if (normalizeWorkspaceKey(existing.workspacePath) !== normalizeWorkspaceKey(workspacePath)) {
      return { ok: false, error: '该运行属于另一个工作区。' }
    }
    return { ok: true, manifest: existing }
  }
  const now = Date.now()
  const manifest: AgentCheckpointManifest = {
    version: 1,
    runId,
    workspacePath,
    createdAt: now,
    updatedAt: now,
    files: [],
    totalBytes: 0,
  }
  try {
    await fsp.mkdir(join(runDir(baseDir, runId), 'files'), { recursive: true })
    await writeManifest(baseDir, manifest)
    return { ok: true, manifest }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * 记录文件在本次运行中的原始内容（每个路径只记录一次）。
 * content 为 null 表示文件原本不存在，回滚时删除。
 */
export async function captureCheckpointFile(
  baseDir: string,
  runId: string,
  workspacePath: string,
  relPath: string,
  content: Buffer | null,
  incomingBytes?: number,
): Promise<CaptureResult> {
  if (!isValidAgentRunId(runId)) return { ok: false, error: '无效的运行标识。' }
  const normalized = normalizeCheckpointRelPath(relPath)
  if (!normalized) return { ok: false, error: `无效的相对路径：${relPath}` }
  const abs = resolve(workspacePath, normalized)
  if (!isPathInsideWorkspace(workspacePath, abs)) {
    return { ok: false, error: `路径超出工作区范围：${relPath}` }
  }

  const manifest = await readManifest(baseDir, runId)
  if (!manifest) return { ok: false, error: '检查点不存在或已损坏。' }
  if (normalizeWorkspaceKey(manifest.workspacePath) !== normalizeWorkspaceKey(workspacePath)) {
    return { ok: false, error: '该运行属于另一个工作区。' }
  }
  if (manifest.files.some((entry) => entry.path === normalized)) {
    return { ok: true, skipped: true }
  }
  if (manifest.files.length >= AGENT_CHECKPOINT_MAX_FILES) {
    return { ok: false, error: `单次运行最多记录 ${AGENT_CHECKPOINT_MAX_FILES} 个文件。` }
  }
  const bytes = content === null ? incomingBytes ?? 0 : content.length
  if (bytes > AGENT_CHECKPOINT_MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `文件过大（${bytes} 字节），无法创建回滚检查点（上限 ${AGENT_CHECKPOINT_MAX_FILE_BYTES} 字节）。`,
    }
  }
  if (manifest.totalBytes + bytes > AGENT_CHECKPOINT_MAX_TOTAL_BYTES) {
    return { ok: false, error: '本次运行的检查点总量超出上限。' }
  }

  try {
    let stored = ''
    if (content !== null) {
      const hash = createHash('sha256').update(content).digest('hex').slice(0, 12)
      stored = `${String(manifest.files.length).padStart(3, '0')}-${hash}.orig`
      await fsp.mkdir(join(runDir(baseDir, runId), 'files'), { recursive: true })
      await fsp.writeFile(join(runDir(baseDir, runId), 'files', stored), content)
    }
    manifest.files.push({
      path: normalized,
      existed: content !== null,
      size: bytes,
      stored,
      capturedAt: Date.now(),
    })
    manifest.totalBytes += bytes
    manifest.updatedAt = Date.now()
    await writeManifest(baseDir, manifest)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function readAgentCheckpoint(
  baseDir: string,
  runId: string,
): Promise<AgentCheckpointManifest | null> {
  if (!isValidAgentRunId(runId)) return null
  return readManifest(baseDir, runId)
}

export async function listAgentCheckpoints(baseDir: string): Promise<AgentCheckpointManifest[]> {
  let names: string[]
  try {
    const entries = await fsp.readdir(baseDir, { withFileTypes: true })
    names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
  const manifests: AgentCheckpointManifest[] = []
  for (const name of names) {
    if (!isValidAgentRunId(name)) continue
    const manifest = await readManifest(baseDir, name)
    if (manifest) manifests.push(manifest)
  }
  manifests.sort((a, b) => b.updatedAt - a.updatedAt)
  return manifests
}

/** 保留最近的若干次运行检查点，其余整目录删除。 */
export async function pruneAgentCheckpoints(
  baseDir: string,
  keep = AGENT_CHECKPOINT_KEEP_RUNS,
): Promise<void> {
  const manifests = await listAgentCheckpoints(baseDir)
  for (const manifest of manifests.slice(Math.max(0, keep))) {
    try {
      await fsp.rm(runDir(baseDir, manifest.runId), { recursive: true, force: true })
    } catch {
      // 清理失败不影响主流程。
    }
  }
}

export async function removeAgentCheckpoint(baseDir: string, runId: string): Promise<void> {
  if (!isValidAgentRunId(runId)) return
  await fsp.rm(runDir(baseDir, runId), { recursive: true, force: true })
}

/**
 * 回滚一次运行：恢复被覆盖文件、删除本次新建的文件。
 * isPathAllowed 用于复用主进程的授权判断（isPathAuthorized）。
 */
export async function rollbackAgentCheckpoint(
  baseDir: string,
  runId: string,
  workspacePath: string,
  isPathAllowed?: (absPath: string) => boolean,
): Promise<{ ok: true; report: AgentRollbackReport } | { ok: false; error: string }> {
  if (!isValidAgentRunId(runId)) return { ok: false, error: '无效的运行标识。' }
  const manifest = await readManifest(baseDir, runId)
  if (!manifest) return { ok: false, error: '找不到该运行的检查点。' }
  if (normalizeWorkspaceKey(manifest.workspacePath) !== normalizeWorkspaceKey(workspacePath)) {
    return { ok: false, error: '该检查点不属于指定的工作区。' }
  }

  const report: AgentRollbackReport = { runId, restored: [], deleted: [], failed: [] }
  // 逆序恢复，后写入的文件先回滚。
  const entries = [...manifest.files].reverse()
  for (const entry of entries) {
    const normalized = normalizeCheckpointRelPath(entry.path)
    if (!normalized) {
      report.failed.push({ path: entry.path, message: '无效的检查点路径。' })
      continue
    }
    const abs = resolve(workspacePath, normalized)
    if (!isPathInsideWorkspace(workspacePath, abs)) {
      report.failed.push({ path: normalized, message: '路径超出工作区范围。' })
      continue
    }
    if (isPathAllowed && !isPathAllowed(abs)) {
      report.failed.push({ path: normalized, message: '路径未授权。' })
      continue
    }
    try {
      if (entry.existed) {
        if (!entry.stored) {
          report.failed.push({ path: normalized, message: '缺少备份文件。' })
          continue
        }
        const bytes = await fsp.readFile(join(runDir(baseDir, runId), 'files', entry.stored))
        await fsp.mkdir(dirname(abs), { recursive: true })
        await fsp.writeFile(abs, bytes)
        report.restored.push(normalized)
      } else {
        await fsp.unlink(abs)
        report.deleted.push(normalized)
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (!entry.existed && code === 'ENOENT') {
        report.deleted.push(normalized)
        continue
      }
      report.failed.push({
        path: normalized,
        message: err instanceof Error ? err.message : String(err),
      })
    }
  }

  manifest.rolledBackAt = Date.now()
  manifest.updatedAt = manifest.rolledBackAt
  try {
    await writeManifest(baseDir, manifest)
  } catch {
    // 清单写入失败不影响已经完成的文件恢复。
  }
  return { ok: true, report }
}
