import { dialog, BrowserWindow } from 'electron'
import { promises as fsp } from 'node:fs'
import { basename, resolve, sep } from 'node:path'
import type { IpcResult, WorkspaceMeta } from '@shared/ipc.types'
import { fail, ok } from '@shared/errors'
import * as persistence from './persistence.service'

interface WorkspaceRecord {
  meta: WorkspaceMeta
  root: string
}

const workspaces = new Map<string, WorkspaceRecord>()
/** 已授权的工作区根（规范化 key）。 */
const authorizedRoots = new Set<string>()
/** 临时文件模式单独授权的文件（规范化 key）。 */
const authorizedFiles = new Set<string>()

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
    title: '打开文件',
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
    return fail('E_NOT_FOUND', '文件不存在或无法访问')
  }
  authorizeFile(real)
  return ok(real)
}

export async function openWorkspace(
  win: BrowserWindow | null,
  input: { path?: string },
): Promise<IpcResult<WorkspaceMeta | null>> {
  let chosen = input.path
  if (!chosen) {
    const options: Electron.OpenDialogOptions = {
      title: '打开工作区',
      properties: ['openDirectory'],
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return ok(null)
    chosen = result.filePaths[0]
  }

  let root: string
  try {
    root = await fsp.realpath(chosen)
  } catch {
    return fail('E_NOT_FOUND', '目录不存在或无法访问')
  }
  const st = await fsp.stat(root).catch(() => null)
  if (!st || !st.isDirectory()) return fail('E_NOT_FOUND', '所选路径不是目录')

  const id = normalizePathKey(root)
  const meta: WorkspaceMeta = {
    id,
    name: basename(root) || root,
    path: root,
    lastOpenedAt: Date.now(),
  }
  authorizedRoots.add(id)
  workspaces.set(id, { meta, root })
  void persistence.recordWorkspaceOpen(meta.name, root)
  return ok(meta)
}

export function listWorkspaces(): IpcResult<WorkspaceMeta[]> {
  return ok([...workspaces.values()].map((w) => w.meta))
}

export function closeWorkspace(input: { id: string }): IpcResult<void> {
  const rec = workspaces.get(input.id)
  if (rec) {
    authorizedRoots.delete(normalizePathKey(rec.root))
    workspaces.delete(input.id)
  }
  return ok(undefined)
}

export function forgetWorkspace(input: { id: string }): IpcResult<void> {
  return closeWorkspace(input)
}
