import { webContents } from 'electron'
import { watch, type FSWatcher } from 'chokidar'
import { EV } from '@shared/channels'
import type { WatcherBatch, WatcherEventType } from '@shared/ipc.types'
import { invalidateSymbolCache } from './symbol.service'
import { invalidateContentIndex } from './search.service'

interface WatchEntry {
  watcher: FSWatcher
  root: string
  /** 订阅该工作区变更的窗口 webContents id，同一工作区可被多个窗口打开。 */
  subscribers: Set<number>
}

const watchers = new Map<string, WatchEntry>()
const batchBuffers = new Map<string, Map<string, WatcherEventType>>()
const batchTimers = new Map<string, ReturnType<typeof setTimeout>>()

const BATCH_MS = 200
const IGNORED_PATTERS = [/\.git(?:[\\/]|$)/, /node_modules(?:[\\/]|$)/]

function sendToSubscribers(workspaceId: string, channel: string, payload: unknown): void {
  const entry = watchers.get(workspaceId)
  if (!entry) return
  for (const id of entry.subscribers) {
    const wc = webContents.fromId(id)
    if (wc && !wc.isDestroyed()) wc.send(channel, payload)
  }
}

function flushBatch(workspaceId: string): void {
  const buffer = batchBuffers.get(workspaceId)
  if (!buffer || buffer.size === 0) return

  const changes = Array.from(buffer.entries()).map(([path, type]) => ({ type, path }))
  buffer.clear()

  // 文件变化后符号索引与全文内容索引立即失效，下一次查询读取最新内容。
  const entry = watchers.get(workspaceId)
  if (entry) {
    invalidateSymbolCache(entry.root)
    invalidateContentIndex(entry.root)
  }

  const batch: WatcherBatch = { workspaceId, changes }
  sendToSubscribers(workspaceId, EV.watcherChange, batch)
}

function bufferEvent(workspaceId: string, type: WatcherEventType, path: string): void {
  let buffer = batchBuffers.get(workspaceId)
  if (!buffer) {
    buffer = new Map()
    batchBuffers.set(workspaceId, buffer)
  }
  buffer.set(path, type)

  const existing = batchTimers.get(workspaceId)
  if (existing) clearTimeout(existing)
  batchTimers.set(
    workspaceId,
    setTimeout(() => flushBatch(workspaceId), BATCH_MS),
  )
}

export function startWatching(workspaceId: string, root: string, subscriberId: number): void {
  const existing = watchers.get(workspaceId)
  if (existing) {
    existing.subscribers.add(subscriberId)
    // 该工作区已在别的窗口打开，向新窗口补发一次 ready。
    sendToSubscribers(workspaceId, EV.watcherReady, { workspaceId })
    return
  }

  const watcher = watch(root, {
    ignored: IGNORED_PATTERS,
    ignoreInitial: true,
    persistent: true,
    depth: undefined,
    awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 },
  })

  const entry: WatchEntry = { watcher, root, subscribers: new Set([subscriberId]) }
  watchers.set(workspaceId, entry)

  watcher.on('add', (path) => bufferEvent(workspaceId, 'add', path))
  watcher.on('change', (path) => bufferEvent(workspaceId, 'change', path))
  watcher.on('unlink', (path) => bufferEvent(workspaceId, 'unlink', path))
  watcher.on('addDir', (path) => bufferEvent(workspaceId, 'addDir', path))
  watcher.on('unlinkDir', (path) => bufferEvent(workspaceId, 'unlinkDir', path))
  watcher.on('ready', () => {
    sendToSubscribers(workspaceId, EV.watcherReady, { workspaceId })
  })
}

/** 取消一个窗口的订阅；没有订阅者时关闭底层 watcher。 */
export function stopWatching(workspaceId: string, subscriberId?: number): void {
  const entry = watchers.get(workspaceId)
  if (!entry) return
  if (subscriberId !== undefined) {
    entry.subscribers.delete(subscriberId)
    if (entry.subscribers.size > 0) return
  }
  void entry.watcher.close()
  watchers.delete(workspaceId)
  const timer = batchTimers.get(workspaceId)
  if (timer) {
    clearTimeout(timer)
    batchTimers.delete(workspaceId)
  }
  batchBuffers.delete(workspaceId)
}

/** 窗口关闭时清理它的全部订阅。 */
export function stopWatchingFor(subscriberId: number): void {
  for (const [workspaceId, entry] of watchers) {
    entry.subscribers.delete(subscriberId)
    if (entry.subscribers.size === 0) stopWatching(workspaceId)
  }
}

export function stopAll(): void {
  for (const id of watchers.keys()) stopWatching(id)
}
