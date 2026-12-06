'use client'

import { useEffect, useRef } from 'react'
import { Icon, type IconName } from './Icon'

export interface ContextMenuItem {
  label: string
  icon?: IconName
  onClick: () => void
  danger?: boolean
  separator?: boolean
}

interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [onClose])

  let left = x
  let top = y
  if (typeof window !== 'undefined') {
    if (left + 200 > window.innerWidth) left = window.innerWidth - 210
    if (top + items.length * 32 + 8 > window.innerHeight) top = window.innerHeight - items.length * 32 - 12
  }

  return (
    <div
      ref={ref}
      role="menu"
      className="menu-surface animate-pop fixed z-50 min-w-[190px]"
      style={{ left, top }}
    >
      {items.map((item, i) =>
        item.separator ? (
          <div key={i} className="divider" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            onClick={() => {
              item.onClick()
              onClose()
            }}
            className={`menu-item ${item.danger ? 'menu-item-danger' : ''}`}
          >
            {item.icon && <Icon name={item.icon} size={14} className="shrink-0" />}
            <span>{item.label}</span>
          </button>
        ),
      )}
    </div>
  )
}