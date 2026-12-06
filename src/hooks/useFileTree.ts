'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DirEntry, WatcherBatch } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'

export interface TreeNode {
  entry: DirEntry
  depth: number
  expanded: boolean
  loading: boolean
}

export function useFileTree(workspaceId: string | null, rootPath: string | null) {
  const [dirCache, setDirCache] = useState<Map<string, DirEntry[]>>(new Map())
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set())
  const [loadingDirs, setLoadingDirs] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<string | null>(null)

  const loadDir = useCallback(async (dir: string): Promise<DirEntry[] | null> => {
    const leazy = getLeazy()
    if (!leazy) return null
    const res = await leazy.fs.listDir({ path: dir })
    if (!res.ok) {
      setError(res.error.message)
      return null
    }
    setError(null)
    setDirCache((prev) => {
      const next = new Map(prev)
      next.set(dir, res.data)
      return next
    })
    return res.data
  }, [])

  const toggleDir = useCallback(
    async (dir: string) => {
      setExpandedDirs((prev) => {
        const next = new Set(prev)
        if (next.has(dir)) {
          next.delete(dir)
        } else {
          next.add(dir)
        }
        return next
      })
      if (!dirCache.has(dir) && !loadingDirs.has(dir)) {
        setLoadingDirs((prev) => new Set(prev).add(dir))
        await loadDir(dir)
        setLoadingDirs((prev) => {
          const next = new Set(prev)
          next.delete(dir)
          return next
        })
      }
    },
    [dirCache, loadingDirs, loadDir],
  )

  const refreshDir = useCallback(
    async (dir: string) => {
      setLoadingDirs((prev) => new Set(prev).add(dir))
      await loadDir(dir)
      setLoadingDirs((prev) => {
        const next = new Set(prev)
        next.delete(dir)
        return next
      })
    },
    [loadDir],
  )

  const initRoot = useCallback(async () => {
    if (!rootPath) return
    rootRef.current = rootPath
    setDirCache(new Map())
    setExpandedDirs(new Set())
    await loadDir(rootPath)
  }, [rootPath, loadDir])

  useEffect(() => {
    void initRoot()
  }, [initRoot])

  const handleWatcherChange = useCallback(
    (batch: WatcherBatch) => {
      if (!rootRef.current) return
      const changedDirs = new Set<string>()
      for (const change of batch.changes) {
        const parts = change.path.replace(/\\/g, '/').split('/')
        parts.pop()
        const parent = parts.join('/')
        if (dirCache.has(parent) || parent === rootRef.current?.replace(/\\/g, '/')) {
          changedDirs.add(parent)
        }
      }
      for (const dir of changedDirs) void refreshDir(dir)
    },
    [dirCache, refreshDir],
  )

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy || !workspaceId) return
    const unsub = leazy.events.onWatcherChange(handleWatcherChange)
    return unsub
  }, [workspaceId, handleWatcherChange])

  const visibleNodes = useMemo<TreeNode[]>(() => {
    if (!rootPath || !dirCache.has(rootPath)) return []
    const nodes: TreeNode[] = []

    const walk = (dir: string, depth: number) => {
      const entries = dirCache.get(dir)
      if (!entries) return
      for (const entry of entries) {
        const expanded = expandedDirs.has(entry.path)
        const loading = loadingDirs.has(entry.path)
        nodes.push({ entry, depth, expanded, loading })
        if (entry.type === 'directory' && expanded) {
          walk(entry.path, depth + 1)
        }
      }
    }

    walk(rootPath, 0)
    return nodes
  }, [rootPath, dirCache, expandedDirs, loadingDirs])

  const refresh = useCallback(async () => {
    if (rootPath) await refreshDir(rootPath)
  }, [rootPath, refreshDir])

  return {
    visibleNodes,
    toggleDir,
    refreshDir,
    refresh,
    error,
    setError,
  }
}