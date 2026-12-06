'use client'

import { getLeazy } from '@/lib/leazy'

/** 与主进程 doc-sync.service 保持一致。 */
const MAX_SYNC_CHARS = 2 * 1024 * 1024
const THROTTLE_MS = 120

interface PendingDoc {
  content: string
  dirty: boolean
  timer: ReturnType<typeof setTimeout> | null
}

const pending = new Map<string, PendingDoc>()

function send(path: string, content: string, dirty: boolean): void {
  const leazy = getLeazy()
  if (leazy) void leazy.doc.publish({ path, content, dirty })
}

function flush(path: string): void {
  const entry = pending.get(path)
  if (!entry) return
  entry.timer = null
  send(path, entry.content, entry.dirty)
}

/** 节流发布编辑中的内容，供其他窗口的大纲/编辑器实时跟随。 */
export function publishDoc(path: string, content: string, dirty: boolean): void {
  if (content.length > MAX_SYNC_CHARS) return
  let entry = pending.get(path)
  if (!entry) {
    entry = { content, dirty, timer: null }
    pending.set(path, entry)
  }
  entry.content = content
  entry.dirty = dirty
  if (!entry.timer) entry.timer = setTimeout(() => flush(path), THROTTLE_MS)
}

/** 立即发布（保存、合并等需要确定性状态的时机）。 */
export function publishDocNow(path: string, content: string, dirty: boolean): void {
  if (content.length > MAX_SYNC_CHARS) return
  const entry = pending.get(path)
  if (entry?.timer) clearTimeout(entry.timer)
  pending.delete(path)
  send(path, content, dirty)
}
