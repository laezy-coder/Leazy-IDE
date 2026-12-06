import { webContents } from 'electron'
import { EV } from '@shared/channels'
import type { DocSnapshot } from '@shared/ipc.types'
import { normalizePathKey } from './workspace.service'

/** 超过该字符数的文件不做实时同步，避免跨窗口广播大内容。 */
const MAX_SYNC_CHARS = 2 * 1024 * 1024
const MAX_DOCS = 100

const docs = new Map<string, DocSnapshot>()

function pruneDocs(): void {
  if (docs.size <= MAX_DOCS) return
  const sorted = [...docs.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)
  for (let i = 0; i < sorted.length - MAX_DOCS; i += 1) {
    docs.delete(sorted[i][0])
  }
}

/** 保存最新快照并广播给除发送者外的所有窗口。 */
export function publishDoc(
  senderWebContentsId: number,
  input: { path: string; content: string; dirty: boolean },
): DocSnapshot | null {
  if (typeof input.path !== 'string' || typeof input.content !== 'string') return null
  if (input.content.length > MAX_SYNC_CHARS) return null

  const snapshot: DocSnapshot = {
    path: input.path,
    content: input.content,
    dirty: Boolean(input.dirty),
    updatedAt: Date.now(),
  }
  docs.set(normalizePathKey(input.path), snapshot)
  pruneDocs()

  for (const wc of webContents.getAllWebContents()) {
    if (wc.id === senderWebContentsId || wc.isDestroyed()) continue
    wc.send(EV.docUpdated, snapshot)
  }
  return snapshot
}

/** 读取其他窗口留下的快照（仅用于补足打开文件时的未保存内容）。 */
export function getDocSnapshot(path: string): DocSnapshot | null {
  return docs.get(normalizePathKey(path)) ?? null
}
