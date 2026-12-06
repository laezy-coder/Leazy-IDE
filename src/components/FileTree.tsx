'use client'

import { useCallback, useState } from 'react'
import type { DirEntry } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { Icon, getFileIcon as getIconName } from './Icon'
import type { IconName } from './Icon'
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

function getNodeIcon(entry: DirEntry): IconName {
  if (entry.type === 'directory') return 'folder'
  if (entry.type === 'symlink') return 'file'
  return getIconName(entry.name)
}

export function FileTree({
  nodes,
  activePath,
  onSelectFile,
  onToggleDir,
  onRefreshDir,
  onError,
  onOpenFolder,
}: FileTreeProps) {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)
  const [inlineAction, setInlineAction] = useState<InlineAction>(null)
  const [inlineValue, setInlineValue] = useState('')

  const handleContext = useCallback(
    (e: React.MouseEvent, entry: DirEntry) => {
      e.preventDefault()
      const items: ContextMenuItem[] = []
      const leazy = getLeazy()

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
            if (!confirm(`确定删除「${entry.name}」？将移至回收站。`)) return
            const res = await leazy.fs.delete({ path: entry.path })
            if (!res.ok) onError(res.error.message)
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
    [onRefreshDir, onError],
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
        const res = await leazy.fs.rename({ path: inlineAction.path, newName: name })
        if (!res.ok) onError(res.error.message)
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
  }, [inlineAction, inlineValue, onError])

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

  if (nodes.length === 0) {
    return <p className="px-3 py-2 text-xs text-fg-subtle">（空目录）</p>
  }

  return (
    <>
      <ul className="px-1.5 py-1.5" onContextMenu={(e) => e.preventDefault()}>
        {nodes.map(({ entry, depth, expanded, loading }) => {
          const isActive = activePath === entry.path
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
                  onClick={() => {
                    if (entry.type === 'directory') onToggleDir(entry.path)
                    else onSelectFile(entry)
                  }}
                  onDoubleClick={() => {
                    if (entry.type === 'directory') onOpenFolder?.(entry)
                  }}
                  onContextMenu={(e) => handleContext(e, entry)}
                  className={`group flex h-7 w-full items-center gap-1 rounded-md pr-2 text-left text-[13px] transition-colors duration-100 ${
                    isActive
                      ? 'bg-accent-soft text-fg'
                      : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                  }`}
                  style={{ paddingLeft: indent }}
                  title={entry.path}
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
                  <span className={`flex w-5 shrink-0 items-center justify-center ${isActive ? 'text-accent' : 'text-fg-subtle'}`}>
                    <Icon name={getNodeIcon(entry)} size={14} />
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