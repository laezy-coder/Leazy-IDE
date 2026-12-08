import { promises as fsp } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import type {
  IpcResult,
  SymbolLocation,
  SymbolQuery,
  SymbolSearchResult,
} from '@shared/ipc.types'
import { fail, failFromError, ok } from '@shared/errors'
import { extractDefinitions, extractReferences, isCodeFileName } from '@shared/symbol-search'
import { isPathAuthorized } from './workspace.service'
import { m } from '../i18n'

const MAX_FILES = 6000
const MAX_FILE_BYTES = 512 * 1024
const MAX_TOTAL_BYTES = 32 * 1024 * 1024
const MAX_CACHE_ROOTS = 3
const CACHE_TTL_MS = 30_000
const MAX_REFERENCES_PER_FILE = 100
const DEFAULT_LIMIT = 200
const NAME_PATTERN = /^[\p{L}_$][\p{L}\p{N}_$]*$/u

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'dist-electron', 'out', 'build', 'release',
  'coverage', '.cache', '.turbo', '.venv', 'venv', '__pycache__', 'vendor', 'target',
  '.idea', '.vscode', 'resources',
])

interface CachedFile {
  path: string
  content: string
}

interface CacheEntry {
  root: string
  files: CachedFile[]
  truncated: boolean
  builtAt: number
}

const cache = new Map<string, CacheEntry>()

function rootKey(root: string): string {
  return root.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
}

/** 读取整个工作区的代码文件；30 秒缓存，上限内截断。 */
async function loadWorkspace(root: string): Promise<CacheEntry> {
  const key = rootKey(root)
  const cached = cache.get(key)
  if (cached && Date.now() - cached.builtAt < CACHE_TTL_MS) {
    cache.delete(key)
    cache.set(key, cached)
    return cached
  }

  const files: CachedFile[] = []
  let totalBytes = 0
  let truncated = false

  const walk = async (dir: string): Promise<void> => {
    if (files.length >= MAX_FILES || totalBytes >= MAX_TOTAL_BYTES) {
      truncated = true
      return
    }
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (files.length >= MAX_FILES || totalBytes >= MAX_TOTAL_BYTES) {
        truncated = true
        return
      }
      if (entry.isSymbolicLink()) continue
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name.toLowerCase())) continue
        await walk(fullPath)
        continue
      }
      if (!entry.isFile() || !isCodeFileName(entry.name)) continue
      let size = 0
      try {
        const stat = await fsp.stat(fullPath)
        if (!stat.isFile()) continue
        size = stat.size
      } catch {
        continue
      }
      if (size === 0 || size > MAX_FILE_BYTES) continue
      if (totalBytes + size > MAX_TOTAL_BYTES) {
        truncated = true
        return
      }
      let content: string
      try {
        content = await fsp.readFile(fullPath, 'utf8')
      } catch {
        continue
      }
      if (content.includes('\u0000')) continue
      files.push({ path: fullPath, content })
      totalBytes += size
    }
  }

  await walk(root)
  const entry: CacheEntry = { root, files, truncated, builtAt: Date.now() }
  cache.set(key, entry)
  while (cache.size > MAX_CACHE_ROOTS) {
    const oldest = cache.keys().next().value as string | undefined
    if (!oldest) break
    cache.delete(oldest)
  }
  return entry
}

/** 清空缓存（工作区关闭/写入后可主动调用）。 */
export function invalidateSymbolCache(root?: string): void {
  if (!root) {
    cache.clear()
    return
  }
  cache.delete(rootKey(root))
}

function validateQuery(input: SymbolQuery): string | null {
  if (!input || typeof input.root !== 'string' || typeof input.name !== 'string') {
    return m('mainProcess.invalidSymbolQuery')
  }
  if (!NAME_PATTERN.test(input.name)) return m('mainProcess.notNavigableIdentifier')
  return null
}

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return DEFAULT_LIMIT
  return Math.min(Math.max(Math.floor(limit), 1), 500)
}

function scoreLocation(location: SymbolLocation, fromPath: string | undefined): number {
  if (!fromPath) return 0
  if (location.path === fromPath) return 1000
  const fromDir = dirname(fromPath)
  if (dirname(location.path) === fromDir) return 300
  // 共享目录层级越多越靠前（浅层工作区差异小，仅作排序微调）。
  const a = fromDir.split(sep).filter(Boolean)
  const b = dirname(location.path).split(sep).filter(Boolean)
  let shared = 0
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared++
  return shared * 20 - Math.min(location.path.length / 100, 20)
}

function toLocation(
  path: string,
  occurrence: { line: number; column: number; length: number; preview: string },
  kind: SymbolLocation['kind'],
): SymbolLocation {
  return {
    path,
    line: occurrence.line,
    column: occurrence.column,
    length: occurrence.length,
    preview: occurrence.preview,
    kind,
  }
}

export async function findDefinition(input: SymbolQuery): Promise<IpcResult<SymbolSearchResult>> {
  const invalid = validateQuery(input)
  if (invalid) return fail('E_INTERNAL', invalid)
  if (!isPathAuthorized(input.root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.workspaceOutOfScope'))
  }
  const limit = Math.min(clampLimit(input.limit), 50)

  try {
    const workspace = await loadWorkspace(input.root)
    const locations: SymbolLocation[] = []
    for (const file of workspace.files) {
      for (const occurrence of extractDefinitions(file.content, input.name)) {
        locations.push(toLocation(file.path, occurrence, 'definition'))
      }
    }
    locations.sort((a, b) => {
      const scoreDiff = scoreLocation(b, input.fromPath) - scoreLocation(a, input.fromPath)
      if (scoreDiff !== 0) return scoreDiff
      if (a.path !== b.path) return a.path.localeCompare(b.path)
      return a.line - b.line
    })
    const truncated = locations.length > limit
    return ok({
      name: input.name,
      locations: locations.slice(0, limit),
      scannedFiles: workspace.files.length,
      truncated,
    })
  } catch (err) {
    return failFromError(err, m('mainProcess.findDefinitionFailed'))
  }
}

export async function findReferences(input: SymbolQuery): Promise<IpcResult<SymbolSearchResult>> {
  const invalid = validateQuery(input)
  if (invalid) return fail('E_INTERNAL', invalid)
  if (!isPathAuthorized(input.root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.workspaceOutOfScope'))
  }
  const limit = clampLimit(input.limit)

  try {
    const workspace = await loadWorkspace(input.root)
    const locations: SymbolLocation[] = []
    let truncated = false
    for (const file of workspace.files) {
      const remaining = limit - locations.length
      if (remaining <= 0) {
        truncated = true
        break
      }
      const perFile = Math.min(MAX_REFERENCES_PER_FILE, remaining)
      for (const occurrence of extractReferences(file.content, input.name, perFile)) {
        locations.push(toLocation(file.path, occurrence, 'reference'))
      }
    }
    locations.sort((a, b) => {
      if (a.path === b.path) return a.line - b.line
      // 当前文件排在最前，其余按路径分组。
      if (input.fromPath) {
        if (a.path === input.fromPath) return -1
        if (b.path === input.fromPath) return 1
      }
      return a.path.localeCompare(b.path)
    })
    const capped = locations.slice(0, limit)
    return ok({
      name: input.name,
      locations: capped,
      scannedFiles: workspace.files.length,
      truncated: truncated || locations.length > limit || workspace.truncated,
    })
  } catch (err) {
    return failFromError(err, m('mainProcess.findReferencesFailed'))
  }
}
