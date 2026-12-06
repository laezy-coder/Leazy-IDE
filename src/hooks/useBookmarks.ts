'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BookmarkItem } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'

export function useBookmarks(workspacePath: string | null) {
  const [items, setItems] = useState<BookmarkItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy || !workspacePath) {
      setItems([])
      setError(null)
      return
    }
    setLoading(true)
    try {
      const res = await leazy.bookmarks.list({ root: workspacePath })
      if (res.ok) {
        setItems(res.data)
        setError(null)
      } else {
        setError(res.error.message)
      }
    } finally {
      setLoading(false)
    }
  }, [workspacePath])

  useEffect(() => {
    void load()
  }, [load])

  const add = useCallback(
    async (path: string, label?: string): Promise<string | null> => {
      const leazy = getLeazy()
      if (!leazy || !workspacePath) return '未打开工作区'
      const res = await leazy.bookmarks.add({ root: workspacePath, path, label })
      if (!res.ok) return res.error.message
      await load()
      return null
    },
    [workspacePath, load],
  )

  const remove = useCallback(
    async (path: string): Promise<string | null> => {
      const leazy = getLeazy()
      if (!leazy || !workspacePath) return '未打开工作区'
      const res = await leazy.bookmarks.remove({ root: workspacePath, path })
      if (!res.ok) return res.error.message
      await load()
      return null
    },
    [workspacePath, load],
  )

  const has = useCallback(
    (path: string) => items.some((item) => item.path === path),
    [items],
  )

  return { items, loading, error, refresh: load, add, remove, has }
}
