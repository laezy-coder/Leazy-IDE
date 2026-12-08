import { execFile as execFileCallback } from 'node:child_process'
import { promises as fsp } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import type {
  IpcResult,
  ReplaceQuery,
  ReplaceResult,
  SearchMatch,
  SearchProgress,
  SearchQuery,
  SearchResultItem,
} from '@shared/ipc.types'
import { fail, failFromError, ok } from '@shared/errors'
import { installedEverythingCliPath } from './everything.service'
import { m } from '../i18n'
import { isPathAuthorized, normalizePathKey } from './workspace.service'

const execFile = promisify(execFileCallback)

const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_MATCHES_PER_FILE = 200
const DEFAULT_MAX_RESULTS = 1000
const DEFAULT_EXCLUDE = ['node_modules', '.git', '.next', 'dist', 'dist-electron', '.cache', 'out']

const CONTENT_INDEX_TTL_MS = 60_000
const MAX_CONTENT_INDEXES = 3
// 10k+ 文件的工作区也能完整建索引；内存仍由总字节数上限约束。
const MAX_INDEX_FILES = 20_000
const MAX_INDEX_TOTAL_BYTES = 48 * 1024 * 1024
/** 防御异常深目录导致的递归过深。 */
const MAX_WALK_DEPTH = 64
/** 索引构建时的文件读取并发数；串行 stat+read 在 Windows 上会放大到十几秒。 */
const INDEX_READ_CONCURRENCY = 16

async function forEachLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (true) {
        const index = next
        next += 1
        if (index >= items.length) return
        await fn(items[index])
      }
    },
  )
  await Promise.all(workers)
}

interface ContentIndexFile {
  path: string
  relPath: string
  name: string
  content: string
}

interface ContentIndex {
  root: string
  files: Map<string, ContentIndexFile>
  totalBytes: number
  builtAt: number
  complete: boolean
}

const contentIndexes = new Map<string, ContentIndex>()
const contentIndexBuilds = new Map<string, Promise<ContentIndex | null>>()

const TEXT_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'json5',
  'css', 'scss', 'less', 'html', 'htm', 'xml', 'svg',
  'md', 'mdx', 'txt', 'csv', 'tsv', 'yaml', 'yml', 'toml', 'ini', 'env',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp', 'cc',
  'cs', 'php', 'pl', 'lua', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd',
  'sql', 'graphql', 'gql', 'vue', 'svelte', 'astro',
  'lock', 'log', 'conf', 'cfg', 'properties', 'gradle',
  'prisma', 'dockerfile', 'makefile', 'r', 'jl', 'ex', 'exs',
])

function getExt(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function isTextFile(name: string): boolean {
  const ext = getExt(name)
  if (TEXT_EXTENSIONS.has(ext)) return true
  const lower = name.toLowerCase()
  return lower === 'dockerfile' || lower === 'makefile' || lower === '.gitignore' || lower === '.env'
}

function buildPattern(
  pattern: string,
  isRegex: boolean,
  caseSensitive: boolean,
  wholeWord: boolean,
): RegExp | null {
  if (!pattern) return null
  let src = isRegex ? pattern : pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (wholeWord) src = `\\b${src}\\b`
  const flags = caseSensitive ? 'g' : 'gi'
  try {
    return new RegExp(src, flags)
  } catch {
    return null
  }
}

function matchGlob(name: string, glob: string): boolean {
  const regex = globToRegex(glob)
  return regex.test(name)
}

function globToRegex(glob: string): RegExp {
  let src = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  src = src.replace(/\*/g, '.*').replace(/\?/g, '.')
  return new RegExp(`^${src}$`, 'i')
}

function shouldExclude(
  relPath: string,
  name: string,
  excludeGlob?: string,
): boolean {
  const parts = relPath.split(sep)
  for (const part of parts) {
    if (DEFAULT_EXCLUDE.includes(part)) return true
  }
  if (excludeGlob) {
    const globs = excludeGlob.split(',').map((g) => g.trim()).filter(Boolean)
    for (const g of globs) {
      if (matchGlob(name, g) || matchGlob(relPath, g)) return true
    }
  }
  return false
}

function shouldInclude(name: string, relPath: string, includeGlob?: string): boolean {
  if (!includeGlob) return true
  const globs = includeGlob.split(',').map((g) => g.trim()).filter(Boolean)
  for (const g of globs) {
    if (matchGlob(name, g) || matchGlob(relPath, g)) return true
  }
  return false
}

function matchContent(
  content: string,
  pattern: RegExp,
  maxMatches: number,
): SearchMatch[] {
  const matches: SearchMatch[] = []
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (matches.length >= maxMatches) break
    const line = lines[i]
    pattern.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = pattern.exec(line)) !== null) {
      if (matches.length >= maxMatches) break
      const preview = line.length > 200 ? line.slice(0, 200) + '…' : line
      matches.push({
        line: i + 1,
        column: m.index + 1,
        length: m[0].length,
        preview,
        matchStart: m.index,
        matchEnd: m.index + m[0].length,
      })
      if (m[0].length === 0) pattern.lastIndex++
    }
  }
  return matches
}

async function searchInFile(
  filePath: string,
  pattern: RegExp,
  maxMatches: number,
): Promise<SearchMatch[]> {
  let size: number
  try {
    const st = await fsp.stat(filePath)
    if (!st.isFile()) return []
    size = st.size
  } catch {
    return []
  }
  if (size > MAX_FILE_BYTES) return []

  let content: string
  try {
    content = await fsp.readFile(filePath, 'utf8')
  } catch {
    return []
  }

  return matchContent(content, pattern, maxMatches)
}

async function buildContentIndex(root: string): Promise<ContentIndex | null> {
  const files = new Map<string, ContentIndexFile>()
  let totalBytes = 0
  let complete = true

  async function walk(dir: string, depth = 0): Promise<void> {
    if (!complete || depth > MAX_WALK_DEPTH) return
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    const fileEntries: import('node:fs').Dirent[] = []
    for (const entry of entries) {
      if (!complete) return
      if (entry.isDirectory()) {
        if (DEFAULT_EXCLUDE.includes(entry.name)) continue
        await walk(join(dir, entry.name), depth + 1)
      } else if (entry.isFile() && isTextFile(entry.name)) {
        fileEntries.push(entry)
      }
    }

    await forEachLimit(fileEntries, INDEX_READ_CONCURRENCY, async (entry) => {
      if (!complete) return
      const fullPath = join(dir, entry.name)
      let size: number
      try {
        const st = await fsp.stat(fullPath)
        if (!st.isFile()) return
        size = st.size
      } catch {
        return
      }
      if (size > MAX_FILE_BYTES) return
      if (files.size >= MAX_INDEX_FILES || totalBytes + size > MAX_INDEX_TOTAL_BYTES) {
        complete = false
        return
      }
      let content: string
      try {
        content = await fsp.readFile(fullPath, 'utf8')
      } catch {
        return
      }
      // 并发读取期间可能有多个文件同时通过上限检查，读取后再复核一次。
      if (files.size > MAX_INDEX_FILES || totalBytes + size > MAX_INDEX_TOTAL_BYTES) {
        complete = false
        return
      }
      files.set(fullPath, {
        path: fullPath,
        relPath: relative(root, fullPath),
        name: entry.name,
        content,
      })
      totalBytes += size
    })
  }

  await walk(root)
  return {
    root,
    files: complete ? files : new Map(),
    totalBytes: complete ? totalBytes : 0,
    builtAt: Date.now(),
    complete,
  }
}

async function ensureContentIndex(root: string): Promise<ContentIndex | null> {
  const key = normalizePathKey(root)
  const cached = contentIndexes.get(key)
  if (cached && Date.now() - cached.builtAt < CONTENT_INDEX_TTL_MS) return cached

  const pending = contentIndexBuilds.get(key)
  if (pending) return pending

  const promise = buildContentIndex(root)
    .catch(() => null)
    .then((index) => {
      if (!index) {
        contentIndexes.delete(key)
        return null
      }
      if (contentIndexes.size >= MAX_CONTENT_INDEXES && !contentIndexes.has(key)) {
        let oldestKey: string | null = null
        let oldestAt = Infinity
        for (const [cacheKey, value] of contentIndexes) {
          if (value.builtAt < oldestAt) {
            oldestAt = value.builtAt
            oldestKey = cacheKey
          }
        }
        if (oldestKey) contentIndexes.delete(oldestKey)
      }
      contentIndexes.set(key, index)
      return index
    })
    .finally(() => {
      contentIndexBuilds.delete(key)
    })
  contentIndexBuilds.set(key, promise)
  return promise
}

/** 文件变更后让内容索引失效；root 为空时清空全部。 */
export function invalidateContentIndex(root?: string): void {
  if (!root) {
    contentIndexes.clear()
    return
  }
  const key = normalizePathKey(root)
  for (const [cacheKey, index] of contentIndexes) {
    const indexRoot = normalizePathKey(index.root)
    if (indexRoot === key || indexRoot.startsWith(key + sep)) {
      contentIndexes.delete(cacheKey)
    }
  }
}

function searchContentInIndex(
  index: ContentIndex,
  pattern: RegExp,
  query: SearchQuery,
  maxResults: number,
): { items: SearchResultItem[]; scanned: number } {
  const items: SearchResultItem[] = []
  let scanned = 0
  for (const file of index.files.values()) {
    if (items.length >= maxResults) break
    if (shouldExclude(file.relPath, file.name, query.excludeGlob)) continue
    if (!shouldInclude(file.name, file.relPath, query.includeGlob)) continue
    scanned++
    const matches = matchContent(file.content, pattern, MAX_MATCHES_PER_FILE)
    if (matches.length > 0) items.push({ path: file.path, matches })
  }
  return { items, scanned }
}

/** Everything 命令行客户端（es.exe）缓存：key 为用户配置路径。 */
let everythingCliCache: { key: string; value: string | null } | null = null

/** 安装 es.exe 后清除缓存，下一次搜索立即使用索引。 */
export function invalidateEverythingCliCache(): void {
  everythingCliCache = null
}

async function resolveEverythingCli(configuredPath?: string): Promise<string | null> {
  if (process.platform !== 'win32') return null
  const key = configuredPath ?? ''
  if (everythingCliCache && everythingCliCache.key === key) return everythingCliCache.value

  const candidates: string[] = []
  if (configuredPath) {
    // 用户选择 es.exe 时直接使用；选择 everything.exe 时查找同目录的 es.exe。
    if (basename(configuredPath).toLowerCase() === 'es.exe') {
      candidates.push(configuredPath)
    } else {
      candidates.push(join(dirname(configuredPath), 'es.exe'))
    }
  }
  candidates.push(
    installedEverythingCliPath(),
    process.env.LEAZY_EVERYTHING_CLI ?? '',
    'C:\\Program Files\\Everything\\es.exe',
    'C:\\Program Files (x86)\\Everything\\es.exe',
    process.env.LOCALAPPDATA
      ? join(process.env.LOCALAPPDATA, 'Programs', 'Everything', 'es.exe')
      : '',
  )

  let resolved: string | null = null
  for (const candidate of candidates.filter(Boolean)) {
    try {
      await fsp.access(candidate)
      resolved = candidate
      break
    } catch {
      // 继续尝试下一个位置
    }
  }

  if (!resolved) {
    try {
      const { stdout } = await execFile('where', ['es.exe'], { windowsHide: true, timeout: 3000 })
      resolved = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? null
    } catch {
      resolved = null
    }
  }

  everythingCliCache = { key, value: resolved }
  return resolved
}

type SearchEngineHint = NonNullable<SearchProgress['engineHint']>

type EverythingLookup =
  | { ok: true; items: SearchResultItem[] }
  | { ok: false; reason: SearchEngineHint }

/**
 * 使用 Everything 索引搜索文件名。失败时给出原因，调用方回退到本地扫描。
 */
async function searchFilenamesWithEverything(
  root: string,
  pattern: string,
  caseSensitive: boolean,
  includeGlob: string | undefined,
  excludeGlob: string | undefined,
  maxResults: number,
  everythingPath?: string,
): Promise<EverythingLookup> {
  if (caseSensitive || pattern.startsWith('-')) return { ok: false, reason: 'unsupported' }
  const cli = await resolveEverythingCli(everythingPath)
  if (!cli) return { ok: false, reason: 'no-cli' }

  const limit = Math.max(1, Math.min(maxResults * 3, 5000))
  let stdout: string
  try {
    const res = await execFile(cli, ['-n', String(limit), '-path', root, pattern], {
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 8 * 1024 * 1024,
    })
    if (res.stderr.trim()) {
      return {
        ok: false,
        reason: /IPC window not found/i.test(res.stderr) ? 'not-running' : 'error',
      }
    }
    stdout = res.stdout
  } catch (err) {
    const detail = err as { code?: number | string; stderr?: string }
    const stderr = typeof detail.stderr === 'string' ? detail.stderr : ''
    if (detail.code === 8 || /IPC window not found/i.test(stderr)) {
      return { ok: false, reason: 'not-running' }
    }
    return { ok: false, reason: 'error' }
  }

  const items: SearchResultItem[] = []
  const seen = new Set<string>()
  for (const line of stdout.split(/\r?\n/)) {
    if (items.length >= maxResults) break
    const fullPath = line.trim()
    if (!fullPath || seen.has(fullPath)) continue
    const relPath = relative(root, fullPath)
    if (!relPath || relPath.startsWith('..') || isAbsolute(relPath)) continue

    const name = basename(fullPath)
    if (shouldExclude(relPath, name, excludeGlob)) continue
    if (!shouldInclude(name, relPath, includeGlob)) continue

    try {
      const st = await fsp.stat(fullPath)
      if (!st.isFile()) continue
    } catch {
      continue
    }

    seen.add(fullPath)
    items.push({ path: fullPath, matches: [] })
  }

  return { ok: true, items }
}

async function searchFilenamesByWalking(
  root: string,
  pattern: RegExp,
  query: SearchQuery,
  maxResults: number,
): Promise<{ items: SearchResultItem[]; scanned: number }> {
  const items: SearchResultItem[] = []
  let scanned = 0

  async function walk(dir: string, depth = 0): Promise<void> {
    if (items.length >= maxResults || depth > MAX_WALK_DEPTH) return
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (items.length >= maxResults) return
      const fullPath = join(dir, entry.name)
      const relPath = relative(root, fullPath)

      if (entry.isDirectory()) {
        if (DEFAULT_EXCLUDE.includes(entry.name)) continue
        if (shouldExclude(relPath, entry.name, query.excludeGlob)) continue
        await walk(fullPath, depth + 1)
      } else if (entry.isFile()) {
        scanned++
        if (shouldExclude(relPath, entry.name, query.excludeGlob)) continue
        if (!shouldInclude(entry.name, relPath, query.includeGlob)) continue
        pattern.lastIndex = 0
        if (pattern.test(entry.name)) items.push({ path: fullPath, matches: [] })
      }
    }
  }

  await walk(root)
  return { items, scanned }
}

export async function search(
  query: SearchQuery,
): Promise<IpcResult<SearchProgress>> {
  const root = query.root
  if (!isPathAuthorized(root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.searchRootUnauthorized'))
  }

  const pattern = buildPattern(query.pattern, query.isRegex, query.caseSensitive, query.wholeWord)
  if (!pattern) {
    return fail('E_INTERNAL', m('mainProcess.invalidSearchMode'))
  }
  const regex = pattern

  const maxResults = query.maxResults ?? DEFAULT_MAX_RESULTS

  if ((query.mode ?? 'content') === 'filename') {
    let engineHint: SearchEngineHint | undefined
    if (!query.isRegex && !query.wholeWord) {
      const indexed = await searchFilenamesWithEverything(
        root,
        query.pattern,
        query.caseSensitive,
        query.includeGlob,
        query.excludeGlob,
        maxResults,
        query.everythingPath,
      )
      if (indexed.ok) {
        return ok<SearchProgress>({
          items: indexed.items,
          scanned: indexed.items.length,
          total: indexed.items.length,
          done: true,
          engine: 'everything',
        })
      }
      engineHint = indexed.reason
    } else {
      engineHint = 'unsupported'
    }

    try {
      const { items, scanned } = await searchFilenamesByWalking(root, regex, query, maxResults)
      return ok<SearchProgress>({
        items,
        scanned,
        total: scanned,
        done: true,
        engine: 'filesystem',
        engineHint,
      })
    } catch (err) {
      return failFromError(err, m('mainProcess.searchFailed'))
    }
  }

  const contentIndex = await ensureContentIndex(root)
  if (contentIndex?.complete) {
    try {
      const { items, scanned } = searchContentInIndex(contentIndex, regex, query, maxResults)
      return ok<SearchProgress>({
        items,
        scanned,
        total: scanned,
        done: true,
        engine: 'index',
      })
    } catch (err) {
      return failFromError(err, m('mainProcess.searchFailed'))
    }
  }

  const items: SearchResultItem[] = []
  let scanned = 0

  async function walk(dir: string, depth = 0): Promise<void> {
    if (items.length >= maxResults || depth > MAX_WALK_DEPTH) return
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (items.length >= maxResults) return
      const fullPath = join(dir, entry.name)
      const relPath = relative(root, fullPath)

      if (entry.isDirectory()) {
        if (DEFAULT_EXCLUDE.includes(entry.name)) continue
        if (shouldExclude(relPath, entry.name, query.excludeGlob)) continue
        await walk(fullPath, depth + 1)
      } else if (entry.isFile()) {
        scanned++
        if (shouldExclude(relPath, entry.name, query.excludeGlob)) continue
        if (!shouldInclude(entry.name, relPath, query.includeGlob)) continue
        if (!isTextFile(entry.name)) continue

        const matches = await searchInFile(fullPath, regex, MAX_MATCHES_PER_FILE)
        if (matches.length > 0) {
          items.push({ path: fullPath, matches })
        }
      }
    }
  }

  try {
    await walk(root)
  } catch (err) {
    return failFromError(err, m('mainProcess.searchFailed'))
  }

  return ok<SearchProgress>({
    items,
    scanned,
    total: scanned,
    done: true,
    engine: 'filesystem',
  })
}

export async function replace(
  query: ReplaceQuery,
): Promise<IpcResult<ReplaceResult>> {
  const root = query.root
  if (!isPathAuthorized(root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.searchRootUnauthorized'))
  }

  const pattern = buildPattern(query.pattern, query.isRegex, query.caseSensitive, query.wholeWord)
  if (!pattern) {
    return fail('E_INTERNAL', m('mainProcess.invalidSearchMode'))
  }
  const regex = pattern

  let replacedFiles = 0
  let replacedMatches = 0

  async function walk(dir: string, depth = 0): Promise<void> {
    if (depth > MAX_WALK_DEPTH) return
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const fullPath = join(dir, entry.name)
      const relPath = relative(root, fullPath)

      if (entry.isDirectory()) {
        if (DEFAULT_EXCLUDE.includes(entry.name)) continue
        if (shouldExclude(relPath, entry.name, query.excludeGlob)) continue
        await walk(fullPath, depth + 1)
      } else if (entry.isFile()) {
        if (shouldExclude(relPath, entry.name, query.excludeGlob)) continue
        if (!shouldInclude(entry.name, relPath, query.includeGlob)) continue
        if (!isTextFile(entry.name)) continue

        try {
          const st = await fsp.stat(fullPath)
          if (!st.isFile() || st.size > MAX_FILE_BYTES) continue
        } catch {
          continue
        }

        let content: string
        try {
          content = await fsp.readFile(fullPath, 'utf8')
        } catch {
          continue
        }

        regex.lastIndex = 0
        const replacement = content.replace(regex, query.replacement)

        if (replacement !== content) {
          const beforeMatches = (content.match(regex) ?? []).length
          try {
            await fsp.writeFile(fullPath, replacement, 'utf8')
            replacedFiles++
            replacedMatches += beforeMatches
          } catch {
            // skip files we can't write
          }
        }
      }
    }
  }

  try {
    await walk(root)
  } catch (err) {
    return failFromError(err, m('mainProcess.replaceFailed'))
  }

  invalidateContentIndex(root)
  return ok<ReplaceResult>({ replacedFiles, replacedMatches })
}
