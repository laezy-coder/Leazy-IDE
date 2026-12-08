'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { DirEntry } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { EmptyState } from './EmptyState'
import { Icon, FileIcon } from './Icon'
import { TreeSkeleton } from './Skeleton'
import { useUndo } from './UndoProvider'
import type { TreeNode } from '@/hooks/useFileTree'
import { useI18n } from '@/i18n'

interface FileTreeProps {
  nodes: TreeNode[]
  activePath: string | null
  onSelectFile: (entry: DirEntry) => void
  onToggleDir: (path: string) => void
  onRefreshDir: (path: string) => void
  onError: (msg: string) => void
  /** 双击目录时以标签页打开。 */
  onOpenFolder?: (entry: DirEntry) => void
  /** 空工作区的新建文件动作。 */
  onCreateFile?: () => void
  /** 根目录首次加载中，用骨架屏代替空状态。 */
  loading?: boolean
  /** 工作区根目录，用于拖拽到根目录。 */
  rootPath?: string | null
  /** 已收藏的路径，用于菜单文案与行内标记。 */
  bookmarkedPaths?: ReadonlySet<string>
  /** 收藏/取消收藏选中项。 */
  onToggleBookmark?: (entries: DirEntry[]) => void
  /** 比较两个选中文件。 */
  onCompareFiles?: (left: DirEntry, right: DirEntry) => void
}

type InlineAction =
  | { type: 'rename'; path: string; currentName: string }
  | { type: 'newFile'; dir: string }
  | { type: 'newDir'; dir: string }
  | null

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 渲染层不能引用 node:path，这里处理 Windows/Unix 两种分隔符。 */
function parentDir(path: string): string {
  const idx = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return idx > 0 ? path.slice(0, idx) : path
}

function compareKey(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase()
}

function samePath(a: string, b: string): boolean {
  return compareKey(a) === compareKey(b)
}

/** target 是否就是 item 本身或位于其内部（移动目录到自身子目录会被拒绝）。 */
function isInside(target: string, item: string): boolean {
  const t = compareKey(target)
  const p = compareKey(item)
  return t === p || t.startsWith(`${p}/`)
}

/** 选中目录和它的子项时只保留最外层，避免重复删除/移动。 */
function filterNested(paths: string[]): string[] {
  const sorted = [...new Set(paths)].sort((a, b) => a.length - b.length)
  const roots: string[] = []
  for (const path of sorted) {
    if (roots.some((root) => samePath(root, path) || isInside(path, root))) continue
    roots.push(path)
  }
  return roots
}

function readDragPaths(dataTransfer: DataTransfer | null): string[] {
  try {
    const raw = dataTransfer?.getData('application/x-leazy-paths')
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function FileTree({
  nodes,
  activePath,
  onSelectFile,
  onToggleDir,
  onRefreshDir,
  onError,
  onOpenFolder,
  onCreateFile,
  loading = false,
  rootPath = null,
  bookmarkedPaths,
  onToggleBookmark,
  onCompareFiles,
}: FileTreeProps) {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)
  const [inlineAction, setInlineAction] = useState<InlineAction>(null)
  const [inlineValue, setInlineValue] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [dragging, setDragging] = useState(false)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const anchorRef = useRef<string | null>(null)
  const dragPathsRef = useRef<string[]>([])
  const { pushUndo } = useUndo()
  const { t } = useI18n()

  useEffect(() => {
    if (activePath) {
      setSelected((prev) => (prev.size === 1 && prev.has(activePath) ? prev : new Set([activePath])))
      anchorRef.current = activePath
    } else {
      setSelected((prev) => (prev.size === 0 ? prev : new Set()))
    }
  }, [activePath])

  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev
      const valid = new Set(nodes.map((node) => node.entry.path))
      let changed = false
      const next = new Set<string>()
      for (const path of prev) {
        if (valid.has(path)) next.add(path)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [nodes])

  useEffect(() => {
    if (!activePath) return
    const frame = requestAnimationFrame(() => {
      const el = Array.from(document.querySelectorAll<HTMLElement>('[data-tree-path]')).find(
        (node) => node.dataset.treePath === activePath,
      )
      el?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [activePath, nodes])

  const deleteMany = useCallback(
    async (paths: string[]) => {
      const leazy = getLeazy()
      if (!leazy) return
      const res = await leazy.fs.deleteMany({ paths })
      if (!res.ok) {
        onError(res.error.message)
        return
      }
      const dirs = new Set(res.data.items.map((item) => parentDir(item.path)))
      for (const dir of dirs) onRefreshDir(dir)
      setSelected(new Set())
      pushUndo({
        message: t('files.deletedCount', { count: res.data.items.length }),
        run: async () => {
          const restored = await leazy.fs.restore({ undoId: res.data.undoId })
          if (!restored.ok) return restored.error.message
          for (const dir of dirs) onRefreshDir(dir)
          const failed = restored.data.failed?.length ?? 0
          if (failed > 0) {
            return t('files.restoredCount', {
              count: restored.data.items?.length ?? 0,
              failed,
            })
          }
          return null
        },
      })
    },
    [onError, onRefreshDir, pushUndo],
  )

  const moveToDir = useCallback(
    async (paths: string[], targetDir: string) => {
      const leazy = getLeazy()
      if (!leazy) return
      const roots = filterNested(paths)
      if (roots.length === 0) return

      const moved: Array<{ from: string; toDir: string; newPath: string }> = []
      let firstError: string | null = null
      for (const path of roots) {
        const parent = parentDir(path)
        if (samePath(parent, targetDir)) continue
        if (isInside(targetDir, path)) continue
        const res = await leazy.fs.move({ from: path, toDir: targetDir })
        if (!res.ok) {
          if (!firstError) firstError = res.error.message
          continue
        }
        moved.push({ from: path, toDir: parent, newPath: res.data.path })
      }

      const dirs = new Set<string>([targetDir, ...roots.map(parentDir)])
      for (const dir of dirs) onRefreshDir(dir)
      setSelected(new Set(moved.map((item) => item.newPath)))
      if (firstError) onError(firstError)
      if (moved.length === 0) {
        if (!firstError) onError(t('files.alreadyInTarget'))
        return
      }

      pushUndo({
        message: t('files.movedCount', { count: moved.length }),
        run: async () => {
          let failure: string | null = null
          for (const item of [...moved].reverse()) {
            const res = await leazy.fs.move({ from: item.newPath, toDir: item.toDir })
            if (!res.ok && !failure) failure = res.error.message
          }
          const undoDirs = new Set<string>([targetDir, ...moved.map((item) => item.toDir)])
          for (const dir of undoDirs) onRefreshDir(dir)
          return failure
        },
      })
    },
    [onError, onRefreshDir, pushUndo],
  )

  const moveMany = useCallback(
    async (paths: string[]) => {
      const leazy = getLeazy()
      if (!leazy) return
      const roots = filterNested(paths)
      if (roots.length === 0) return
      const picked = await leazy.fs.pickDirectory({ defaultPath: parentDir(roots[0]) })
      if (!picked.ok) {
        onError(picked.error.message)
        return
      }
      const targetDir = picked.data
      if (!targetDir) return
      await moveToDir(roots, targetDir)
    },
    [moveToDir, onError],
  )

  const handleContext = useCallback(
    (e: React.MouseEvent, entry: DirEntry) => {
      e.preventDefault()
      const leazy = getLeazy()

      const inSelection = selected.has(entry.path) && selected.size > 1
      const targets = inSelection
        ? filterNested(nodes.map((node) => node.entry.path).filter((path) => selected.has(path)))
        : [entry.path]
      if (!inSelection) {
        setSelected(new Set([entry.path]))
        anchorRef.current = entry.path
      }

      if (targets.length > 1) {
        const entryByPath = new Map(nodes.map((node) => [node.entry.path, node.entry]))
        const targetEntries = targets
          .map((path) => entryByPath.get(path))
          .filter((item): item is DirEntry => Boolean(item))
        const allMarked =
          targetEntries.length > 0 && targetEntries.every((item) => bookmarkedPaths?.has(item.path))
        const multiItems: ContextMenuItem[] = []
        if (onToggleBookmark && targetEntries.length > 0) {
          multiItems.push({
            label: allMarked
              ? t('files.unbookmarkCount', { count: targetEntries.length })
              : t('files.bookmarkCount', { count: targetEntries.length }),
            icon: 'star',
            onClick: () => onToggleBookmark(targetEntries),
          })
        }
        if (
          onCompareFiles &&
          targetEntries.length === 2 &&
          targetEntries.every((item) => item.type === 'file')
        ) {
          multiItems.push({
            label: t('files.compareSelected'),
            icon: 'diff',
            onClick: () => onCompareFiles(targetEntries[0], targetEntries[1]),
          })
        }
        multiItems.push(
          {
            label: t('files.moveTo'),
            icon: 'folder-open',
            onClick: () => void moveMany(targets),
          },
          {
            label: t('files.deleteCount', { count: targets.length }),
            icon: 'trash',
            danger: true,
            onClick: () => void deleteMany(targets),
          },
        )
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          items: multiItems,
        })
        return
      }

      const items: ContextMenuItem[] = []

      if (entry.type === 'directory') {
        items.push(
          { label: t('files.newFile'), icon: 'file-plus', onClick: () => setInlineAction({ type: 'newFile', dir: entry.path }) },
          { label: t('files.newFolder'), icon: 'folder-plus', onClick: () => setInlineAction({ type: 'newDir', dir: entry.path }) },
          { label: t('files.refresh'), icon: 'refresh', onClick: () => onRefreshDir(entry.path) },
          { label: '', onClick: () => {}, separator: true },
        )
      }

      items.push(
        { label: t('files.rename'), icon: 'edit', onClick: () => setInlineAction({ type: 'rename', path: entry.path, currentName: entry.name }) },
      )

      if (onToggleBookmark) {
        items.push({
          label: bookmarkedPaths?.has(entry.path) ? t('files.unbookmark') : t('files.bookmark'),
          icon: 'star',
          onClick: () => onToggleBookmark([entry]),
        })
      }

      items.push(
        {
          label: t('files.delete'),
          icon: 'trash',
          danger: true,
          onClick: async () => {
            if (!leazy) return
            const res = await leazy.fs.delete({ path: entry.path })
            if (!res.ok) {
              onError(res.error.message)
              return
            }
            const { undoId, name } = res.data
            const dir = parentDir(entry.path)
            onRefreshDir(dir)
            pushUndo({
              message: t('files.deletedName', { name }),
              run: async () => {
                const restored = await leazy.fs.restore({ undoId })
                if (!restored.ok) return restored.error.message
                onRefreshDir(dir)
                return null
              },
            })
          },
        },
      )

      if (leazy && entry.type === 'file') {
        items.push(
          { label: '', onClick: () => {}, separator: true },
          { label: t('files.showInFolder'), icon: 'folder-open', onClick: () => leazy.app.showInFolder({ path: entry.path }) },
        )
      }

      setContextMenu({ x: e.clientX, y: e.clientY, items })
    },
    [selected, nodes, deleteMany, moveMany, onRefreshDir, onError, pushUndo, bookmarkedPaths, onToggleBookmark, onCompareFiles],
  )

  const handleEntryClick = useCallback(
    (e: React.MouseEvent, entry: DirEntry) => {
      const toggle = e.ctrlKey || e.metaKey
      const range = e.shiftKey

      if (toggle) {
        setSelected((prev) => {
          const next = new Set(prev)
          if (next.has(entry.path)) next.delete(entry.path)
          else next.add(entry.path)
          return next
        })
        anchorRef.current = entry.path
        return
      }

      if (range && anchorRef.current) {
        const paths = nodes.map((node) => node.entry.path)
        const from = paths.indexOf(anchorRef.current)
        const to = paths.indexOf(entry.path)
        if (from >= 0 && to >= 0) {
          const [start, end] = from < to ? [from, to] : [to, from]
          setSelected(new Set(paths.slice(start, end + 1)))
          return
        }
      }

      setSelected(new Set([entry.path]))
      anchorRef.current = entry.path
      if (entry.type === 'directory') onToggleDir(entry.path)
      else onSelectFile(entry)
    },
    [nodes, onToggleDir, onSelectFile],
  )

  const resolveDragPaths = useCallback(
    (entry: DirEntry): string[] => {
      if (selected.has(entry.path) && selected.size > 1) {
        return filterNested(nodes.map((node) => node.entry.path).filter((path) => selected.has(path)))
      }
      return [entry.path]
    },
    [selected, nodes],
  )

  const canDropTo = useCallback((targetDir: string | null): boolean => {
    if (!targetDir) return false
    const paths = dragPathsRef.current
    if (paths.length === 0) return false
    return paths.some(
      (path) => !samePath(parentDir(path), targetDir) && !isInside(targetDir, path),
    )
  }, [])

  const handleEntryDragStart = useCallback(
    (e: React.DragEvent, entry: DirEntry) => {
      const leazy = getLeazy()
      if (!leazy) return
      const paths = resolveDragPaths(entry)

      // 按住 Alt 拖动仍是原生的“拖出到资源管理器”。
      if (e.altKey) {
        e.preventDefault()
        leazy.fs.startDrag(paths)
        return
      }

      dragPathsRef.current = paths
      setDragging(true)
      setDropTarget(null)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('application/x-leazy-paths', JSON.stringify(paths))
      e.dataTransfer.setData('text/plain', paths.join('\n'))
    },
    [resolveDragPaths],
  )

  const handleDragEnd = useCallback(() => {
    dragPathsRef.current = []
    setDragging(false)
    setDropTarget(null)
  }, [])

  const handleDirDragOver = useCallback(
    (e: React.DragEvent, entry: DirEntry) => {
      if (entry.type !== 'directory' || !canDropTo(entry.path)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      setDropTarget((prev) => (prev === entry.path ? prev : entry.path))
    },
    [canDropTo],
  )

  const handleDirDragLeave = useCallback((e: React.DragEvent, entry: DirEntry) => {
    const next = e.relatedTarget as Node | null
    if (next && e.currentTarget.contains(next)) return
    setDropTarget((prev) => (prev === entry.path ? null : prev))
  }, [])

  const handleDropOnDir = useCallback(
    (e: React.DragEvent, targetDir: string) => {
      if (!canDropTo(targetDir)) return
      e.preventDefault()
      e.stopPropagation()
      const paths = readDragPaths(e.dataTransfer)
      setDropTarget(null)
      if (paths.length > 0) void moveToDir(paths, targetDir)
    },
    [canDropTo, moveToDir],
  )

  const handleInlineSubmit = useCallback(async () => {
    if (!inlineAction || !inlineValue.trim()) {
      setInlineAction(null)
      setInlineValue('')
      return
    }
    const leazy = getLeazy()
    if (!leazy) return
    const name = inlineValue.trim()

    try {
      if (inlineAction.type === 'rename') {
        const oldPath = inlineAction.path
        const oldName = inlineAction.currentName
        const res = await leazy.fs.rename({ path: oldPath, newName: name })
        if (!res.ok) {
          onError(res.error.message)
        } else {
          const dir = parentDir(oldPath)
          onRefreshDir(dir)
          if (res.data.name !== oldName) {
            const newPath = res.data.path
            pushUndo({
              message: t('files.renamedTo', { name: res.data.name }),
              run: async () => {
                const back = await leazy.fs.rename({ path: newPath, newName: oldName })
                if (!back.ok) return back.error.message
                onRefreshDir(dir)
                return null
              },
            })
          }
        }
      } else if (inlineAction.type === 'newFile') {
        const res = await leazy.fs.createFile({ dir: inlineAction.dir, name })
        if (!res.ok) onError(res.error.message)
      } else if (inlineAction.type === 'newDir') {
        const res = await leazy.fs.createDir({ dir: inlineAction.dir, name })
        if (!res.ok) onError(res.error.message)
      }
    } finally {
      setInlineAction(null)
      setInlineValue('')
    }
  }, [inlineAction, inlineValue, onError, onRefreshDir, pushUndo])

  const isInlineFor = (entry: DirEntry): boolean => {
    if (!inlineAction) return false
    if (inlineAction.type === 'rename') return inlineAction.path === entry.path
    return false
  }

  const isNewInline = (entry: DirEntry): 'file' | 'dir' | null => {
    if (!inlineAction) return null
    if (inlineAction.type === 'newFile' && inlineAction.dir === entry.path) return 'file'
    if (inlineAction.type === 'newDir' && inlineAction.dir === entry.path) return 'dir'
    return null
  }

  if (loading) {
    return <TreeSkeleton />
  }

  if (nodes.length === 0) {
    return (
      <EmptyState
        className="min-h-[180px]"
        illustration="folder"
        message={t('files.emptyFolder')}
        actionLabel={t('files.newFile')}
        onAction={onCreateFile}
        shortcut="Ctrl+N"
      />
    )
  }

  return (
    <>
      <div className="relative">
        {dragging && rootPath && (
          <div
            onDragOver={(e) => {
              if (!canDropTo(rootPath)) return
              e.preventDefault()
              e.stopPropagation()
              e.dataTransfer.dropEffect = 'move'
              setDropTarget((prev) => (prev === rootPath ? prev : rootPath))
            }}
            onDragLeave={(e) => {
              const next = e.relatedTarget as Node | null
              if (next && e.currentTarget.contains(next)) return
              setDropTarget((prev) => (prev === rootPath ? null : prev))
            }}
            onDrop={(e) => handleDropOnDir(e, rootPath)}
            title={t('files.dropToRoot')}
            className={`absolute inset-x-1.5 top-1.5 z-10 flex items-center justify-center gap-1.5 overflow-hidden rounded-md border border-dashed text-[11px] transition-all ${
              dropTarget === rootPath
                ? 'h-7 border-accent bg-accent-soft text-fg'
                : 'h-2 border-line text-transparent'
            }`}
          >
            <Icon name="folder" size={13} />
            {t('files.moveToRoot')}
          </div>
        )}
        <ul
          className="px-1.5 py-1.5"
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelected(new Set())
          }}
        >
          {nodes.map(({ entry, depth, expanded, loading }) => {
          const isActive = activePath === entry.path
          const isSelected = selected.has(entry.path)
          const highlighted = isActive || isSelected
          const isDropTarget = entry.type === 'directory' && dropTarget === entry.path
          const indent = depth * 14 + 6
          const isRenaming = isInlineFor(entry)
          const newInline = isNewInline(entry)

          return (
            <li key={entry.path}>
              {isRenaming ? (
                <div className="py-0.5" style={{ paddingLeft: indent }}>
                  <input
                    type="text"
                    autoFocus
                    defaultValue={entry.name}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleInlineSubmit()
                      if (e.key === 'Escape') { setInlineAction(null); setInlineValue('') }
                    }}
                    onChange={(e) => setInlineValue(e.target.value)}
                    onBlur={() => void handleInlineSubmit()}
                    className="field h-6"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  draggable
                  data-tree-path={entry.path}
                  onClick={(e) => handleEntryClick(e, entry)}
                  onDoubleClick={() => {
                    if (entry.type === 'directory') onOpenFolder?.(entry)
                  }}
                  onContextMenu={(e) => handleContext(e, entry)}
                  onDragStart={(e) => handleEntryDragStart(e, entry)}
                  onDragEnd={handleDragEnd}
                  onDragOver={(e) => handleDirDragOver(e, entry)}
                  onDragLeave={(e) => handleDirDragLeave(e, entry)}
                  onDrop={(e) => handleDropOnDir(e, entry.path)}
                  className={`group flex h-7 w-full items-center gap-1 rounded-md pr-2 text-left text-[13px] transition-colors duration-100 ${
                    isDropTarget
                      ? 'ring-1 ring-inset ring-accent bg-accent-soft text-fg'
                      : highlighted
                        ? 'bg-accent-soft text-fg'
                        : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                  }`}
                  style={{ paddingLeft: indent }}
                  title={t('files.dragHint', { path: entry.path })}
                >
                  {entry.type === 'directory' ? (
                    <span className="flex w-4 shrink-0 items-center justify-center text-fg-subtle">
                      {loading ? (
                        <Icon name="ellipsis" size={11} />
                      ) : (
                        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={11} />
                      )}
                    </span>
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}
                  <span className={`flex w-5 shrink-0 items-center justify-center ${highlighted ? 'text-accent' : 'text-fg-subtle'}`}>
                    {entry.type === 'directory' ? (
                      <Icon name="folder" size={14} />
                    ) : entry.type === 'symlink' ? (
                      <Icon name="file" size={14} />
                    ) : (
                      <FileIcon name={entry.name} size={14} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                  {bookmarkedPaths?.has(entry.path) && (
                    <span className="shrink-0 text-accent" title={t('files.bookmarkedTitle')}>
                      <Icon name="star" size={11} />
                    </span>
                  )}
                  {entry.type === 'file' && (
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100">
                      {formatSize(entry.size)}
                    </span>
                  )}
                </button>
              )}

              {newInline && (
                <div className="py-0.5" style={{ paddingLeft: indent + 20 }}>
                  <input
                    type="text"
                    autoFocus
                    placeholder={
                      newInline === 'file'
                        ? t('files.fileNamePlaceholder')
                        : t('files.folderNamePlaceholder')
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleInlineSubmit()
                      if (e.key === 'Escape') { setInlineAction(null); setInlineValue('') }
                    }}
                    onChange={(e) => setInlineValue(e.target.value)}
                    onBlur={() => void handleInlineSubmit()}
                    className="field h-6"
                  />
                </div>
              )}
            </li>
          )
        })}
        </ul>
      </div>
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </>
  )
}
