import { shell } from 'electron'
import { promises as fsp } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { DirEntry, IpcResult, NodeType, ReadTextResult } from '@shared/ipc.types'
import { fail, failFromError, isNotFound, ok } from '@shared/errors'
import { isPathAuthorized } from './workspace.service'

const MAX_READ_BYTES = 20 * 1024 * 1024 // 超过则只读且截断
const LARGE_FILE_BYTES = 5 * 1024 * 1024 // 超过则建议只读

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

export async function listDir(input: {
  path: string
  includeHidden?: boolean
}): Promise<IpcResult<DirEntry[]>> {
  try {
    const dir = await resolveInScope(input.path)
    const dirents = await fsp.readdir(dir, { withFileTypes: true })
    const filtered = input.includeHidden ? dirents : dirents.filter((d) => !d.name.startsWith('.'))
    const entries = await Promise.all(
      filtered.map((d) => toEntry(dir, d.name, toNodeType(d))),
    )
    entries.sort((a, b) => {
      if (a.type === 'directory' && b.type !== 'directory') return -1
      if (a.type !== 'directory' && b.type === 'directory') return 1
      return a.name.localeCompare(b.name)
    })
    return ok(entries)
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', '目录不存在')
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    return failFromError(err, '读取目录失败')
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
    if (isNotFound(err)) return fail('E_NOT_FOUND', '文件不存在')
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    return failFromError(err, '读取文件属性失败')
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
    if (isNotFound(err)) return fail('E_NOT_FOUND', '文件不存在')
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    return failFromError(err, '读取文件失败')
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
      return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    return failFromError(err, '写入文件失败')
  }
}

export async function createFile(input: {
  dir: string
  name: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const dirPath = await resolveInScope(input.dir)
    const full = join(dirPath, input.name)
    if (!isPathAuthorized(full)) return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    await fsp.writeFile(full, '', { flag: 'wx', encoding: 'utf8' })
    return ok(await toEntry(dirPath, input.name, 'file'))
  } catch (err) {
    if ((err as { code?: string }).code === 'EEXIST') return fail('E_ALREADY_EXISTS', '同名文件已存在')
    return failFromError(err, '新建文件失败')
  }
}

export async function createDir(input: {
  dir: string
  name: string
}): Promise<IpcResult<DirEntry>> {
  try {
    const dirPath = await resolveInScope(input.dir)
    const full = join(dirPath, input.name)
    if (!isPathAuthorized(full)) return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    await fsp.mkdir(full)
    return ok(await toEntry(dirPath, input.name, 'directory'))
  } catch (err) {
    if ((err as { code?: string }).code === 'EEXIST') return fail('E_ALREADY_EXISTS', '同名目录已存在')
    return failFromError(err, '新建目录失败')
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
    if (!isPathAuthorized(target)) return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    await fsp.rename(full, target)
    const st = await fsp.stat(target)
    return ok(
      await toEntry(dir, input.newName, st.isDirectory() ? 'directory' : 'file'),
    )
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', '源文件不存在')
    return failFromError(err, '重命名失败')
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
    if (!isPathAuthorized(target)) return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    await fsp.rename(from, target)
    return ok(await toEntry(toDir, basename(from), 'file'))
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', '源文件不存在')
    return failFromError(err, '移动失败')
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
    if (!isPathAuthorized(target)) return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    await fsp.cp(from, target, { recursive: true })
    return ok(await toEntry(toDir, basename(from), 'file'))
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', '源文件不存在')
    return failFromError(err, '复制失败')
  }
}

/** 删除到系统回收站（不提供永久删除）。 */
export async function remove(input: { path: string }): Promise<IpcResult<void>> {
  try {
    const full = await resolveInScope(input.path)
    await shell.trashItem(full)
    return ok(undefined)
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', '文件不存在')
    return failFromError(err, '删除失败')
  }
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
    if (st.size > limit) return fail('E_TOO_LARGE', '文件过大，无法内嵌预览')
    const ext = (full.split('.').pop() ?? '').toLowerCase()
    const mime = MIME_TYPES[ext] ?? 'application/octet-stream'
    const buf = await fsp.readFile(full)
    return ok({ dataUrl: `data:${mime};base64,${buf.toString('base64')}`, mime, size: buf.length })
  } catch (err) {
    if (isNotFound(err)) return fail('E_NOT_FOUND', '文件不存在')
    if ((err as { code?: string }).code === 'E_PATH_OUT_OF_SCOPE')
      return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
    return failFromError(err, '读取文件失败')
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
    if (isNotFound(err)) return fail('E_NOT_FOUND', '图片不存在')
    return failFromError(err, '读取图片失败')
  }
}