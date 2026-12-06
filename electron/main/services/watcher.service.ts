import type { BrowserWindow } from 'electron'
import { watch, type FSWatcher } from 'chokidar'
import { EV } from '@shared/channels'
import type { WatcherBatch, WatcherEventType } from '@shared/ipc.types'

const watchers = new Map<string, FSWatcher>()
const batchBuffers = new Map<string, Map<string, WatcherEventType>>()
const batchTimers = new Map<string, ReturnType<typeof setTimeout>>()

const BATCH_MS = 200
const IGNORED_PATTERS = [/\.git(?:[\\/]|$)/, /node_modules(?:[\\/]|$)/]

function flushBatch(
  workspaceId: string,
  getWindow: () => BrowserWindow | null,
): void {
  const buffer = batchBuffers.get(workspaceId)
  if (!buffer || buffer.size === 0) return

  const changes = Array.from(buffer.entries()).map(([path, type]) => ({ type, path }))
  buffer.clear()

  const batch: WatcherBatch = { workspaceId, changes }
  const win = getWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send(EV.watcherChange, batch)
  }
}

function bufferEvent(
  workspaceId: string,
  type: WatcherEventType,
  path: string,
  getWindow: () => BrowserWindow | null,
): void {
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
    setTimeout(() => flushBatch(workspaceId, getWindow), BATCH_MS),
  )
}

export function startWatching(
  workspaceId: string,
  root: string,
  getWindow: () => BrowserWindow | null,
): void {
  stopWatching(workspaceId)

  const watcher = watch(root, {
    ignored: IGNORED_PATTERS,
    ignoreInitial: true,
    persistent: true,
    depth: undefined,
    awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 },
  })

  watcher.on('add', (path) => bufferEvent(workspaceId, 'add', path, getWindow))
  watcher.on('change', (path) => bufferEvent(workspaceId, 'change', path, getWindow))
  watcher.on('unlink', (path) => bufferEvent(workspaceId, 'unlink', path, getWindow))
  watcher.on('addDir', (path) => bufferEvent(workspaceId, 'addDir', path, getWindow))
  watcher.on('unlinkDir', (path) => bufferEvent(workspaceId, 'unlinkDir', path, getWindow))
  watcher.on('ready', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(EV.watcherReady, { workspaceId })
    }
  })

  watchers.set(workspaceId, watcher)
}

export function stopWatching(workspaceId: string): void {
  const watcher = watchers.get(workspaceId)
  if (watcher) {
    void watcher.close()
    watchers.delete(workspaceId)
  }
  const timer = batchTimers.get(workspaceId)
  if (timer) {
    clearTimeout(timer)
    batchTimers.delete(workspaceId)
  }
  batchBuffers.delete(workspaceId)
}

export function stopAll(): void {
  for (const id of watchers.keys()) stopWatching(id)
}