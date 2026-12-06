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
}: FileTreeProps) {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)
  const [inlineAction, setInlineAction] = useState<InlineAction>(null)
  const [inlineValue, setInlineValue] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const anchorRef = useRef<string | null>(null)
  const { pushUndo } = useUndo()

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
        message: `已删除 ${res.data.items.length} 项`,
        run: async () => {
          const restored = await leazy.fs.restore({ undoId: res.data.undoId })
          if (!restored.ok) return restored.error.message
          for (const dir of dirs) onRefreshDir(dir)
          const failed = restored.data.failed?.length ?? 0
          if (failed > 0) {
            return `已恢复 ${restored.data.items?.length ?? 0} 项，${failed} 项失败`
          }
          return null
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
        if (!firstError) onError('所选项目已在目标文件夹中')
        return
      }

      pushUndo({
        message: `已移动 ${moved.length} 项`,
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
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          items: [
            {
              label: `删除 ${targets.length} 项`,
              icon: 'trash',
              danger: true,
              onClick: () => void deleteMany(targets),
            },
            {
              label: '移动到…',
              icon: 'folder-open',
              onClick: () => void moveMany(targets),
            },
          ],
        })
        return
      }

      const items: ContextMenuItem[] = []

      if (entry.type === 'directory') {
        items.push(
          { label: '新建文件', icon: 'file-plus', onClick: () => setInlineAction({ type: 'newFile', dir: entry.path }) },
          { label: '新建文件夹', icon: 'folder-plus', onClick: () => setInlineAction({ type: 'newDir', dir: entry.path }) },
          { label: '刷新', icon: 'refresh', onClick: () => onRefreshDir(entry.path) },
          { label: '', onClick: () => {}, separator: true },
        )
      }

      items.push(
        { label: '重命名', icon: 'edit', onClick: () => setInlineAction({ type: 'rename', path: entry.path, currentName: entry.name }) },
        {
          label: '删除',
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
              message: `已删除「${name}」`,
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
          { label: '在资源管理器中显示', icon: 'folder-open', onClick: () => leazy.app.showInFolder({ path: entry.path }) },
        )
      }

      setContextMenu({ x: e.clientX, y: e.clientY, items })
    },
    [selected, nodes, deleteMany, moveMany, onRefreshDir, onError, pushUndo],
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

  const handleEntryDragStart = useCallback(
    (e: React.DragEvent, entry: DirEntry) => {
      const leazy = getLeazy()
      if (!leazy) return
      const paths = selected.has(entry.path) && selected.size > 1
        ? filterNested(nodes.map((node) => node.entry.path).filter((path) => selected.has(path)))
        : [entry.path]
      e.preventDefault()
      leazy.fs.startDrag(paths)
    },
    [selected, nodes],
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
              message: `已重命名为「${res.data.name}」`,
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
        message="这个文件夹是空的"
        actionLabel="新建文件"
        onAction={onCreateFile}
        shortcut="Ctrl+N"
      />
    )
  }

  return (
    <>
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
                  onClick={(e) => handleEntryClick(e, entry)}
                  onDoubleClick={() => {
                    if (entry.type === 'directory') onOpenFolder?.(entry)
                  }}
                  onContextMenu={(e) => handleContext(e, entry)}
                  onDragStart={(e) => handleEntryDragStart(e, entry)}
                  className={`group flex h-7 w-full items-center gap-1 rounded-md pr-2 text-left text-[13px] transition-colors duration-100 ${
                    highlighted
                      ? 'bg-accent-soft text-fg'
                      : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                  }`}
                  style={{ paddingLeft: indent }}
                  title={`${entry.path}\n拖到资源管理器可导出`}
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
                    placeholder={newInline === 'file' ? '文件名' : '文件夹名'}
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
