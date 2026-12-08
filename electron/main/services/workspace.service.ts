import { dialog, BrowserWindow } from 'electron'
import { promises as fsp } from 'node:fs'
import { basename, resolve, sep } from 'node:path'
import type { IpcResult, WorkspaceMeta } from '@shared/ipc.types'
import { fail, ok } from '@shared/errors'
import * as persistence from './persistence.service'
import { m } from '../i18n'

interface WorkspaceRecord {
  meta: WorkspaceMeta
  root: string
}

const workspaces = new Map<string, WorkspaceRecord>()
/** 已授权的工作区根（规范化 key）。 */
const authorizedRoots = new Set<string>()
/** 临时文件模式单独授权的文件（规范化 key）。 */
const authorizedFiles = new Set<string>()
/** 打开该工作区的窗口，用于多窗口下关闭其一时不撤销共享目录的授权。 */
const workspaceViewers = new Map<string, Set<number>>()
/** 每个窗口当前展示的工作区，用于把面板窗口路由回所属工作区的主窗口。 */
const viewerWorkspace = new Map<number, string>()

/** 路径比较用规范 key：绝对路径 + Windows 下小写。 */
export function normalizePathKey(p: string): string {
  const abs = resolve(p)
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

/** 判断某个绝对路径是否位于任一授权根之内，或命中单独授权的文件。 */
export function isPathAuthorized(p: string): boolean {
  const key = normalizePathKey(p)
  if (authorizedFiles.has(key)) return true
  for (const root of authorizedRoots) {
    if (key === root) return true
    if (key.startsWith(root + sep)) return true
  }
  return false
}

function authorizeFile(p: string): string {
  const key = normalizePathKey(p)
  authorizedFiles.add(key)
  return key
}

/** 临时文件模式：弹出文件选择框，授权单个文件并返回其路径。 */
export async function openSingleFile(
  win: BrowserWindow | null,
): Promise<IpcResult<string | null>> {
  const options: Electron.OpenDialogOptions = {
    title: m('mainProcess.openFileTitle'),
    properties: ['openFile'],
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return ok(null)

  const filePath = result.filePaths[0]
  let real: string
  try {
    real = await fsp.realpath(filePath)
  } catch {
    return fail('E_NOT_FOUND', m('mainProcess.fileUnavailable'))
  }
  authorizeFile(real)
  return ok(real)
}

async function resolveWorkspaceRoot(chosen: string): Promise<IpcResult<string>> {
  let root: string
  try {
    root = await fsp.realpath(chosen)
  } catch {
    return fail('E_NOT_FOUND', m('mainProcess.dirUnavailable'))
  }
  const st = await fsp.stat(root).catch(() => null)
  if (!st || !st.isDirectory()) return fail('E_NOT_FOUND', m('mainProcess.notADirectory'))
  return ok(root)
}

/** 只弹出目录选择框并校验路径，不打开工作区，供“当前窗口/新窗口”选择使用。 */
export async function pickWorkspace(win: BrowserWindow | null): Promise<IpcResult<string | null>> {
  const options: Electron.OpenDialogOptions = {
    title: m('mainProcess.openWorkspaceTitle'),
    properties: ['openDirectory'],
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return ok(null)
  const resolved = await resolveWorkspaceRoot(result.filePaths[0])
  if (!resolved.ok) return resolved
  return ok(resolved.data)
}

/** 只读判断路径类型，不做工作区授权，供打开历史记录或系统传入路径时分流。 */
export async function inspectPath(input: {
  path: string
}): Promise<IpcResult<{ path: string; name: string; type: 'directory' | 'file' | 'other' }>> {
  try {
    const real = await fsp.realpath(input.path)
    const st = await fsp.stat(real)
    const type = st.isDirectory() ? 'directory' : st.isFile() ? 'file' : 'other'
    return ok({ path: real, name: basename(real) || real, type })
  } catch {
    return fail('E_NOT_FOUND', m('mainProcess.pathUnavailable'))
  }
}

export async function openWorkspace(
  win: BrowserWindow | null,
  input: { path?: string },
  viewerWebContentsId?: number,
): Promise<IpcResult<WorkspaceMeta | null>> {
  let chosen = input.path
  if (!chosen) {
    const picked = await pickWorkspace(win)
    if (!picked.ok) return picked
    if (!picked.data) return ok(null)
    chosen = picked.data
  }

  const resolved = await resolveWorkspaceRoot(chosen)
  if (!resolved.ok) return resolved
  const root = resolved.data

  const id = normalizePathKey(root)
  const meta: WorkspaceMeta = {
    id,
    name: basename(root) || root,
    path: root,
    lastOpenedAt: Date.now(),
  }
  authorizedRoots.add(id)
  workspaces.set(id, { meta, root })
  if (viewerWebContentsId !== undefined) {
    let viewers = workspaceViewers.get(id)
    if (!viewers) {
      viewers = new Set()
      workspaceViewers.set(id, viewers)
    }
    viewers.add(viewerWebContentsId)
    viewerWorkspace.set(viewerWebContentsId, id)
  }
  void persistence.recordWorkspaceOpen(meta.name, root)
  return ok(meta)
}

export function listWorkspaces(): IpcResult<WorkspaceMeta[]> {
  return ok([...workspaces.values()].map((w) => w.meta))
}

export function closeWorkspace(
  input: { id: string },
  viewerWebContentsId?: number,
): IpcResult<void> {
  if (viewerWebContentsId !== undefined) {
    if (viewerWorkspace.get(viewerWebContentsId) === input.id) {
      viewerWorkspace.delete(viewerWebContentsId)
    }
    const viewers = workspaceViewers.get(input.id)
    if (viewers) {
      viewers.delete(viewerWebContentsId)
      if (viewers.size > 0) return ok(undefined)
      workspaceViewers.delete(input.id)
    }
  }
  const rec = workspaces.get(input.id)
  if (rec) {
    authorizedRoots.delete(normalizePathKey(rec.root))
    workspaces.delete(input.id)
  }
  workspaceViewers.delete(input.id)
  return ok(undefined)
}

export function forgetWorkspace(
  input: { id: string },
  viewerWebContentsId?: number,
): IpcResult<void> {
  return closeWorkspace(input, viewerWebContentsId)
}

/** 窗口关闭时移除它的工作区订阅；没有其他窗口打开时才撤销授权。 */
export function forgetWindowViewer(webContentsId: number): void {
  viewerWorkspace.delete(webContentsId)
  for (const [id, viewers] of workspaceViewers) {
    viewers.delete(webContentsId)
    if (viewers.size > 0) continue
    workspaceViewers.delete(id)
    const rec = workspaces.get(id)
    if (rec) {
      authorizedRoots.delete(normalizePathKey(rec.root))
      workspaces.delete(id)
    }
  }
}

/** 某个窗口当前正在展示的工作区根路径。 */
export function getWindowWorkspacePath(webContentsId: number): string | null {
  const id = viewerWorkspace.get(webContentsId)
  if (!id) return null
  return workspaces.get(id)?.root ?? null
}
