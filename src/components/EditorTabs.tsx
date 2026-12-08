'use client'

import { useRef, useState } from 'react'
import type { EditorTab } from '@/hooks/useEditorTabs'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

interface EditorTabsProps {
  tabs: EditorTab[]
  activeId: string | null
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onReorder?: (fromId: string, toId: string) => void
  onTearOff?: (id: string) => void
  onPopout?: () => void
  /** 标签 id → 流程归属文案（子工作区 / 节点名）。 */
  flowLabels?: Record<string, string>
}

export function EditorTabs({
  tabs,
  activeId,
  onSelect,
  onClose,
  onReorder,
  onTearOff,
  onPopout,
  flowLabels,
}: EditorTabsProps) {
  const dragId = useRef<string | null>(null)
  const didDrop = useRef(false)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const { t } = useI18n()

  if (tabs.length === 0) return null

  const handleDragStart = (e: React.DragEvent, id: string) => {
    dragId.current = id
    didDrop.current = false
    setDraggingId(id)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }

  const handleDragOver = (e: React.DragEvent, id: string) => {
    if (!dragId.current) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (id !== hoverId) setHoverId(id)
  }

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault()
    e.stopPropagation()
    const fromId = dragId.current
    didDrop.current = true
    setHoverId(null)
    setDraggingId(null)
    if (!fromId || fromId === targetId || !onReorder) {
      dragId.current = null
      return
    }
    onReorder(fromId, targetId)
    dragId.current = null
  }

  const handleDragEnd = (e: React.DragEvent) => {
    const wasDropped = didDrop.current
    setHoverId(null)
    setDraggingId(null)
    const id = dragId.current
    dragId.current = null
    if (wasDropped || !onTearOff || !id) return
    const rect = e.currentTarget.parentElement?.getBoundingClientRect()
    if (!rect) return
    const outside =
      e.clientX < rect.left || e.clientX > rect.right ||
      e.clientY < rect.top || e.clientY > rect.bottom
    if (outside) onTearOff(id)
  }

  return (
    <div
      className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-line-subtle bg-bg-panel"
      onDragOver={(e) => { if (dragId.current) e.preventDefault() }}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId
        const isHover = tab.id === hoverId
        const isDragging = tab.id === draggingId
        const flowLabel = flowLabels?.[tab.id]
        return (
          <div
            key={tab.id}
            draggable
            onClick={() => onSelect(tab.id)}
            onDragStart={(e) => handleDragStart(e, tab.id)}
            onDragOver={(e) => handleDragOver(e, tab.id)}
            onDrop={(e) => handleDrop(e, tab.id)}
            onDragEnd={(e) => handleDragEnd(e)}
            className={`group relative flex cursor-pointer items-center gap-2 border-r border-line-subtle px-3.5 text-[13px] transition-colors duration-100 ${
              isActive
                ? 'bg-bg-base text-fg'
                : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
            } ${isDragging ? 'opacity-40' : ''} ${
              isHover ? 'shadow-[inset_2px_0_0_var(--accent)]' : ''
            }`}
          >
            {isActive && <span className="absolute inset-x-0 top-0 h-[2px] bg-accent" />}
            {tab.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
            {tab.kind === 'folder' && (
              <span className="shrink-0 text-fg-subtle">
                <Icon name="folder" size={13} />
              </span>
            )}
            {tab.kind === 'workflow' && (
              <span className="shrink-0 text-accent">
                <Icon name="workflow" size={13} />
              </span>
            )}
            {tab.kind === 'history' && (
              <span className="shrink-0 text-fg-subtle">
                <Icon name="history" size={13} />
              </span>
            )}
            {tab.kind === 'diff' && (
              <span className="shrink-0 text-accent">
                <Icon name="diff" size={13} />
              </span>
            )}
            {flowLabel && tab.kind === 'file' && (
              <span
                className="shrink-0 text-accent"
                title={t('tabs.flowTitle', { name: flowLabel })}
              >
                <Icon name="workflow" size={11} />
              </span>
            )}
            <span className="max-w-[150px] truncate">{tab.name}</span>
            <button
              type="button"
              aria-label={t('tabs.closeNamed', { name: tab.name })}
              onClick={(e) => {
                e.stopPropagation()
                onClose(tab.id)
              }}
              className={`ml-0.5 flex h-5 w-5 items-center justify-center rounded text-fg-subtle transition-colors duration-[var(--dur-1)] hover:bg-bg-active hover:text-fg ${
                isActive ? 'opacity-70' : 'opacity-0 group-hover:opacity-70'
              }`}
            >
              <Icon name="x" size={11} />
            </button>
          </div>
        )
      })}
      {onPopout && (
        <button
          type="button"
          onClick={onPopout}
          title={t('tabs.popoutEditor')}
          className="icon-btn my-1.5 ml-1.5"
        >
          <Icon name="popout" size={14} />
        </button>
      )}
    </div>
  )
}
