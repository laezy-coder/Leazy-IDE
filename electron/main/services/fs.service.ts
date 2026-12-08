import { app } from 'electron'
import { promises as fsp } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type {
  BatchTrashResult,
  DirEntry,
  IpcResult,
  NodeType,
  ReadTextResult,
  RestoreResult,
  TrashResult,
} from '@shared/ipc.types'
import { fail, failFromError, isNotFound, ok } from '@shared/errors'
import { isPathAuthorized } from './workspace.service'
import { m } from '../i18n'

const MAX_READ_BYTES = 20 * 1024 * 1024 // 超过则只读且截断
const LARGE_FILE_BYTES = 5 * 1024 * 1024 // 超过则建议只读
const MAX_TRASH_RECORDS = 10 // 撤销栈上限，与渲染层保持一致

interface TrashItem {
  originalPath: string
  trashPath: string
}

/** 一条撤销记录可包含多个条目（批量删除整体撤销）。 */
interface TrashRecord {
  id: string
  recordDir: string
  items: TrashItem[]
}

const trashRecords = new Map<string, TrashRecord>()
const trashOrder: string[] = []
let trashSeq = 1
let trashRootPromise: Promise<string> | null = null

/** 应用自管回收站：启动后首次删除时清空并重建，避免跨会话残留。 */
function getTrashRoot(): Promise<string> {
  if (!trashRootPromise) {
    trashRootPromise = (async () => {
      const root = join(app.getPath('userData'), 'trash')
      try {
        await fsp.rm(root, { recursive: true, force: true })
      } catch {
        // 残留文件被占用时继续使用现有目录
      }
      await fsp.mkdir(root, { recursive: true })
      return root
    })().catch((err: unknown) => {
      trashRootPromise = null
      throw err
    })
  }
  return trashRootPromise
}

/** 跨盘符时 rename 会抛 EXDEV，退化为复制后删除。 */
async function moveAcrossDevices(from: string, to: string): Promise<void> {
  try {
    await fsp.rename(from, to)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err
    await fsp.cp(from, to, { recursive: true })
    await fsp.rm(from, { recursive: true, force: true })
  }
}

function pruneTrash(): void {
  while (trashOrder.length > MAX_TRASH_RECORDS) {
    const id = trashOrder.shift()
    if (!id) continue
    const rec = trashRecords.get(id)
    trashRecords.delete(id)
    if (rec) void fsp.rm(rec.recordDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** 从已解析的绝对路径中移除被选中父目录包含的子项。 */
function dropNestedPaths(paths: string[]): string[] {
  const sorted = [...new Set(paths)].sort((a, b) => a.length - b.length)
  const roots: string[] = []
  for (const p of sorted) {
    if (roots.some((root) => p === root || p.startsWith(root + (root.includes('\\') ? '\\' : '/')))) {
      continue
    }
    roots.push(p)
  }
  return roots
}

/** 把所有条目移入同一条撤销记录；失败时回滚已经移动的条目。 */
async function createTrashRecord(paths: string[]): Promise<TrashRecord> {
  const root = await getTrashRoot()
  const id = `trash-${Date.now()}-${trashSeq++}`
  const recordDir = join(root, id)
  await fsp.mkdir(recordDir, { recursive: true })
  const items: TrashItem[] = []
  try {
    for (let i = 0; i < paths.length; i += 1) {
      const originalPath = paths[i]
      const trashPath = join(recordDir, `${i}-${basename(originalPath)}`)
      await moveAcrossDevices(originalPath, trashPath)
      items.push({ originalPath, trashPath })
    }
  } catch (err) {
    for (const item of items.reverse()) {
      try {
        await fsp.mkdir(dirname(item.originalPath), { recursive: true })
        await moveAcrossDevices(item.trashPath, item.originalPath)
      } catch {
        // 回滚失败的条目留在回收站，避免误删
      }
    }
    await fsp.rm(recordDir, { recursive: true, force: true }).catch(() => undefined)
    throw err
  }
  return { id, recordDir, items }
}

function registerTrash(rec: TrashRecord): void {
  trashRecords.set(rec.id, rec)
  trashOrder.push(rec.id)
  pruneTrash()
}

/** 校验入参路径是否位于授权范围，返回规范化绝对路径；越界抛错。 */
async function resolveInScope(input: string): Promise<string> {
  const abs = resolve(input)
  let real = abs
  try {
    real = await fsp.realpath(abs)
  } catch {
    // 目标尚不存在（如新建）时，退化为校验其父目录
    const parent = dirname(abs)
    if (!isPathAuthorized(parent)) {
      const err = new Error('path out of scope') as Error & { code: string }
      err.code = 'E_PATH_OUT_OF_SCOPE'
      throw err
    }
    return abs
  }
  if (!isPathAuthorized(real)) {
    const err = new Error('path out of scope') as Error & { code: string }
    err.code = 'E_PATH_OUT_OF_SCOPE'
    throw err
  }
  return real
}

function toNodeType(d: import('node:fs').Dirent): NodeType {
  if (d.isDirectory()) return 'directory'
  if (d.isFile()) return 'file'
  if (d.isSymbolicLink()) return 'symlink'
  return 'other'
}

async function toEntry(dir: string, name: string, type: NodeType): Promise<DirEntry> {
  const full = join(dir, name)
  let size = 0
  let mtime = 0
  try {
    const st = await fsp.stat(full)
    size = st.size
    mtime = st.mtimeMs
  } catch {
    // 忽略无法访问的条目属性
  }
  return { name, path: full, type, size, mtime, hidden: name.startsWith('.') }
}

/** 限制并发数，避免超大目录一次性打开上万 stat 句柄。 */
async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (true) {
        const index = next
        next += 1
        if (index >= items.length) return
        results[index] = await fn(items[index])
      }
    },
  )
  await Promise.all(workers)
  return results
}

const LIST_DIR_CONCURRENCY = 64

export async function listDir(input: {
  path: string
  includeHidden?: boolean
}): Promise<IpcResult<DirEntry[]>> {
  try {
    const dir = await resolveInScope(input.path)
    const dirents = await fsp.readdir(dir, { withFileTypes: true })
    const filtered = input.includeHidden ? dirents : dirents.filter((d) => !d.name.startsWith('.'))
    const entries = await mapConcurrent(filtered, LIST_DIR_CONCURRENCY, (d) =>
      toEntry(dir, d.name, toNodeType(d)),
    )
    entries.sort((a, b) => {
      if (a.type === 'directory' && b.type !== 'directory') return -1
      if (a.type !== 'directory' && b.type === 'directory') return 1
      return a.name.localeCompare(b.name)
    })
    return ok(entries)
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.dirMissing'))
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    return failFromError(err, m('mainProcess.readDirFailed'))
  }
}

export async function stat(input: { path: string }): Promise<IpcResult<DirEntry>> {
  try {
    const full = await resolveInScope(input.path)
    const st = await fsp.stat(full)
    const name = basename(full)
    const type: NodeType = st.isDirectory() ? 'directory' : st.isFile() ? 'file' : 'other'
    return ok({ name, path: full, type, size: st.size, mtime: st.mtimeMs, hidden: name.startsWith('.') })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.fileMissing'))
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    return failFromError(err, m('mainProcess.readStatFailed'))
  }
}

export async function readText(input: { path: string }): Promise<IpcResult<ReadTextResult>> {
  try {
    const full = await resolveInScope(input.path)
    const st = await fsp.stat(full)
    const truncated = st.size > MAX_READ_BYTES
    const length = Math.min(st.size, MAX_READ_BYTES)
    const handle = await fsp.open(full, 'r')
    let raw: Buffer
    try {
      raw = Buffer.alloc(length)
      const { bytesRead } = await handle.read(raw, 0, length, 0)
      if (bytesRead < length) raw = raw.subarray(0, bytesRead)
    } finally {
      await handle.close()
    }
    const hasBom = raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf
    let content = (hasBom ? raw.subarray(3) : raw).toString('utf8')
    // 截断可能落在多字节字符中间，去掉末尾的替换符
    if (truncated) content = content.replace(/�$/, '')
    return ok({
      content,
      encoding: hasBom ? 'utf8-bom' : 'utf8',
      size: st.size,
      truncated,
      readOnly: st.size > LARGE_FILE_BYTES,
    })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.fileMissing'))
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    return failFromError(err, m('mainProcess.readFileFailed'))
  }
}

/** 原子写：写临时文件后 rename 覆盖。 */
export async function writeFile(input: {
  path: string
  content: string
}): Promise<IpcResult<{ mtime: number }>> {
  try {
    const full = await resolveInScope(input.path)
    const tmp = `${full}.leazy-tmp-${process.pid}-${Date.now()}`
    await fsp.writeFile(tmp, input.content, 'utf8')
    await fsp.rename(tmp, full)
    const st = await fsp.stat(full)
    return ok({ mtime: st.mtimeMs })
  } catch (err) {
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    return failFromError(err, m('mainProcess.writeFileFailed'))
  }
}

export async function createFile(input: {
  dir: string
  name: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const dirPath = await resolveInScope(input.dir)
    const full = join(dirPath, input.name)
    if (!isPathAuthorized(full)) return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    await fsp.writeFile(full, '', { flag: 'wx', encoding: 'utf8' })
    return ok(await toEntry(dirPath, input.name, 'file'))
  } catch (err) {
    if ((err as { code?: string }).code === 'EEXIST') return fail('E_ALREADY_EXISTS', m('mainProcess.sameFileExists'))
    return failFromError(err, m('mainProcess.createFileFailed'))
  }
}

export async function createDir(input: {
  dir: string
  name: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const dirPath = await resolveInScope(input.dir)
    const full = join(dirPath, input.name)
    if (!isPathAuthorized(full)) return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    await fsp.mkdir(full)
    return ok(await toEntry(dirPath, input.name, 'directory'))
  } catch (err) {
    if ((err as { code?: string }).code === 'EEXIST') return fail('E_ALREADY_EXISTS', m('mainProcess.sameDirExists'))
    return failFromError(err, m('mainProcess.createDirFailed'))
  }
}

export async function rename(input: {
  path: string
  newName: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const full = await resolveInScope(input.path)
    const dir = dirname(full)
    const target = join(dir, input.newName)
    if (!isPathAuthorized(target)) return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    await fsp.rename(full, target)
    const st = await fsp.stat(target)
    return ok(
      await toEntry(dir, input.newName, st.isDirectory() ? 'directory' : 'file'),
    )
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.sourceMissing'))
    return failFromError(err, m('mainProcess.renameFailed'))
  }
}

export async function move(input: {
  from: string
  toDir: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const from = await resolveInScope(input.from)
    const toDir = await resolveInScope(input.toDir)
    const target = join(toDir, basename(from))
    if (!isPathAuthorized(target)) return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    await fsp.rename(from, target)
    return ok(await toEntry(toDir, basename(from), 'file'))
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.sourceMissing'))
    return failFromError(err, m('mainProcess.moveFailed'))
  }
}

export async function copy(input: {
  from: string
  toDir: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const from = await resolveInScope(input.from)
    const toDir = await resolveInScope(input.toDir)
    const target = join(toDir, basename(from))
    if (!isPathAuthorized(target)) return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    await fsp.cp(from, target, { recursive: true })
    return ok(await toEntry(toDir, basename(from), 'file'))
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.sourceMissing'))
    return failFromError(err, m('mainProcess.copyFailed'))
  }
}

async function resolveTrashInput(input: { path: string }): Promise<{ path: string; type: NodeType }> {
  const full = await resolveInScope(input.path)
  const st = await fsp.stat(full)
  return {
    path: full,
    type: st.isDirectory() ? 'directory' : st.isFile() ? 'file' : 'other',
  }
}

/** 删除到应用回收站，返回可用于撤销的记录。 */
export async function remove(input: { path: string }): Promise<IpcResult<TrashResult>> {
  try {
    const item = await resolveTrashInput(input)
    const rec = await createTrashRecord([item.path])
    registerTrash(rec)
    return ok({
      undoId: rec.id,
      name: basename(item.path),
      path: item.path,
      type: item.type,
    })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.fileMissing'))
    return failFromError(err, m('mainProcess.deleteFailed'))
  }
}

/** 批量删除：所有条目共用一条撤销记录。 */
export async function removeMany(input: {
  paths: string[]
}): Promise<IpcResult<BatchTrashResult>> {
  try {
    const resolved: Array<{ path: string; type: NodeType }> = []
    for (const path of input.paths) {
      resolved.push(await resolveTrashInput({ path }))
    }
    const kept = new Set(dropNestedPaths(resolved.map((item) => item.path)))
    const items = resolved.filter((item) => kept.has(item.path))
    if (items.length === 0) return fail('E_NOT_FOUND', m('mainProcess.nothingToDelete'))

    const rec = await createTrashRecord(items.map((item) => item.path))
    registerTrash(rec)
    return ok({
      undoId: rec.id,
      items: items.map((item) => ({
        undoId: rec.id,
        name: basename(item.path),
        path: item.path,
        type: item.type,
      })),
    })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.fileMissing'))
    return failFromError(err, m('mainProcess.batchDeleteFailed'))
  }
}

/** 撤销删除：把记录中的条目移回原位置。 */
export async function restore(input: { undoId: string }): Promise<IpcResult<RestoreResult>> {
  const rec = trashRecords.get(input.undoId)
  if (!rec) return fail('E_NOT_FOUND', m('mainProcess.undoExpired'))

  const restored: Array<{ path: string; name: string }> = []
  const failed: Array<{ path: string; message: string }> = []
  const remaining: TrashItem[] = []

  for (const item of rec.items) {
    if (!isPathAuthorized(item.originalPath)) {
      failed.push({ path: item.originalPath, message: m('mainProcess.originalPathUnauthorized') })
      remaining.push(item)
      continue
    }
    try {
      await fsp.mkdir(dirname(item.originalPath), { recursive: true })
      let occupied = true
      try {
        await fsp.access(item.originalPath)
      } catch {
        occupied = false
      }
      if (occupied) {
        failed.push({ path: item.originalPath, message: m('mainProcess.originalLocationOccupied') })
        remaining.push(item)
        continue
      }
      await moveAcrossDevices(item.trashPath, item.originalPath)
      restored.push({ path: item.originalPath, name: basename(item.originalPath) })
    } catch (err) {
      failed.push({
        path: item.originalPath,
        message: err instanceof Error ? err.message : String(err),
      })
      remaining.push(item)
    }
  }

  if (restored.length === 0) {
    return fail('E_CONFLICT', failed[0]?.message ?? m('mainProcess.undoFailed'))
  }

  if (remaining.length === 0) {
    trashRecords.delete(rec.id)
    const idx = trashOrder.indexOf(rec.id)
    if (idx >= 0) trashOrder.splice(idx, 1)
    void fsp.rm(rec.recordDir, { recursive: true, force: true }).catch(() => undefined)
  } else {
    rec.items = remaining
  }

  return ok({
    path: restored[0].path,
    name: restored[0].name,
    items: restored,
    failed,
  })
}
const MIME_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
  pdf: 'application/pdf',
}

/** 读取文件为 base64 data URL（用于 PDF 等需内嵌预览的中等大小文件）。 */
export async function readDataUrl(input: { path: string; maxBytes?: number }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>> {
  try {
    const full = await resolveInScope(input.path)
    const st = await fsp.stat(full)
    const limit = input.maxBytes ?? 30 * 1024 * 1024
    if (st.size > limit) return fail('E_TOO_LARGE', m('mainProcess.fileTooLarge'))
    const ext = (full.split('.').pop() ?? '').toLowerCase()
    const mime = MIME_TYPES[ext] ?? 'application/octet-stream'
    const buf = await fsp.readFile(full)
    return ok({ dataUrl: `data:${mime};base64,${buf.toString('base64')}`, mime, size: buf.length })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.fileMissing'))
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
    return failFromError(err, m('mainProcess.readFileFailed'))
  }
}
export async function readImage(input: { path: string }): Promise<IpcResult<{ dataUrl: string; mime: string; size: number }>> {
  try {
    const full = await resolveInScope(input.path)
    const ext = (full.split('.').pop() ?? '').toLowerCase()
    const mime = MIME_TYPES[ext] ?? 'application/octet-stream'

    if (ext === 'svg') {
      const content = await fsp.readFile(full, 'utf8')
      return ok({ dataUrl: content, mime, size: content.length })
    }

    const buf = await fsp.readFile(full)
    const base64 = buf.toString('base64')
    return ok({ dataUrl: `data:${mime};base64,${base64}`, mime, size: buf.length })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', m('mainProcess.imageMissing'))
    return failFromError(err, m('mainProcess.readImageFailed'))
  }
}