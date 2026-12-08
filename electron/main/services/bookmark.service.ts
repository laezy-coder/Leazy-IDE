import { promises as fsp } from 'node:fs'
import { basename, resolve, sep } from 'node:path'
import type {
  BookmarkAddInput,
  BookmarkItem,
  BookmarkRemoveInput,
  BookmarkRootInput,
  IpcResult,
} from '@shared/ipc.types'
import { fail, failFromError, ok } from '@shared/errors'
import { isPathAuthorized, normalizePathKey } from './workspace.service'
import * as persistence from './persistence.service'
import { m } from '../i18n'

function validateRoot(root: unknown): root is string {
  return typeof root === 'string' && root.length > 0 && isPathAuthorized(root)
}

function isWithin(root: string, path: string): boolean {
  const rootKey = normalizePathKey(root)
  const pathKey = normalizePathKey(path)
  return pathKey === rootKey || pathKey.startsWith(rootKey + sep)
}

async function kindOf(path: string): Promise<BookmarkItem['kind']> {
  try {
    const st = await fsp.stat(path)
    if (st.isDirectory()) return 'directory'
    if (st.isFile()) return 'file'
    return 'missing'
  } catch {
    return 'missing'
  }
}

export async function listBookmarks(input: BookmarkRootInput): Promise<IpcResult<BookmarkItem[]>> {
  if (!validateRoot(input?.root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.workspaceUnauthorized'))
  }
  const stored = await persistence.listBookmarks(resolve(input.root))
  if (!stored.ok) return stored

  try {
    const items = await Promise.all(
      stored.data.map(async (item) => ({
        id: item.id,
        path: item.path,
        label: item.label ?? (basename(item.path) || item.path),
        kind: await kindOf(item.path),
        createdAt: item.createdAt,
      })),
    )
    return ok(items)
  } catch (err) {
    return failFromError(err, m('mainProcess.readBookmarksFailed'))
  }
}

export async function addBookmark(input: BookmarkAddInput): Promise<IpcResult<void>> {
  if (!validateRoot(input?.root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.workspaceUnauthorized'))
  }
  if (typeof input.path !== 'string' || input.path.length === 0 || !isPathAuthorized(input.path)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
  }
  if (!isWithin(input.root, input.path)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathOutsideWorkspace'))
  }
  const label = input.label?.trim().slice(0, 200) || undefined
  return persistence.addBookmark(resolve(input.root), resolve(input.path), label)
}

export async function removeBookmark(input: BookmarkRemoveInput): Promise<IpcResult<void>> {
  if (!validateRoot(input?.root)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.workspaceUnauthorized'))
  }
  if (typeof input.path !== 'string' || input.path.length === 0) {
    return fail('E_NOT_FOUND', m('mainProcess.invalidBookmark'))
  }
  return persistence.removeBookmark(resolve(input.root), resolve(input.path))
}
