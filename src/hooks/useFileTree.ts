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
  const [rootLoading, setRootLoading] = useState(false)
  const rootRef = useRef<string | null>(null)
  const initTokenRef = useRef(0)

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
    if (!rootPath) {
      setRootLoading(false)
      return
    }
    const token = ++initTokenRef.current
    rootRef.current = rootPath
    setRootLoading(true)
    setDirCache(new Map())
    setExpandedDirs(new Set())
    try {
      await loadDir(rootPath)
    } finally {
      if (initTokenRef.current === token) setRootLoading(false)
    }
  }, [rootPath, loadDir])

  useEffect(() => {
    void initRoot()
  }, [initRoot])

  const handleWatcherChange = useCallback(
    (batch: WatcherBatch) => {
      if (!rootRef.current) return
      // 目录缓存使用主进程返回的路径分隔符；监视事件也必须用同一种，
      // 否则 Windows 上 \ 与 / 会生成两个键，树不会刷新。
      const sep = rootRef.current.includes('\\') ? '\\' : '/'
      const changedDirs = new Set<string>()
      for (const change of batch.changes) {
        const parts = change.path.split(/[\\/]/)
        parts.pop()
        const parent = parts.join(sep)
        if (dirCache.has(parent) || parent === rootRef.current) {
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

  /** 展开 dir 的所有祖先目录，使它在文件树中可见（用于收藏跳转）。 */
  const revealDir = useCallback(
    async (dir: string) => {
      if (!rootPath) return
      const normalize = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
      const rootNorm = normalize(rootPath)
      const targetNorm = normalize(dir)
      const rootLower = rootNorm.toLowerCase()
      const targetLower = targetNorm.toLowerCase()
      if (targetLower !== rootLower && !targetLower.startsWith(`${rootLower}/`)) return

      const relative = targetNorm.slice(rootNorm.length).replace(/^\/+/, '')
      const segments = relative.split('/').filter(Boolean)
      if (segments.length <= 1) return

      const sep = rootPath.includes('\\') ? '\\' : '/'
      const ancestors: string[] = []
      let current = rootPath
      for (const segment of segments.slice(0, -1)) {
        current = `${current}${sep}${segment}`
        ancestors.push(current)
      }

      setExpandedDirs((prev) => {
        const next = new Set(prev)
        for (const path of ancestors) next.add(path)
        return next
      })
      for (const path of ancestors) {
        if (!dirCache.has(path)) await loadDir(path)
      }
    },
    [rootPath, dirCache, loadDir],
  )

  return {
    visibleNodes,
    rootLoading,
    toggleDir,
    refreshDir,
    refresh,
    revealDir,
    error,
    setError,
  }
}