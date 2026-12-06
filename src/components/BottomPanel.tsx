'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { IconName } from './Icon'
import { Icon } from './Icon'

export type BottomPanelTab = 'terminal' | 'debug' | 'problems'

const BOTTOM_PANEL_TABS: { id: BottomPanelTab; label: string; icon: IconName }[] = [
  { id: 'terminal', label: '终端', icon: 'terminal' },
  { id: 'debug', label: '调试', icon: 'debug' },
  { id: 'problems', label: '报错', icon: 'problems' },
]

const MIN_HEIGHT = 120
const MAX_HEIGHT_RATIO = 0.6

interface BottomPanelProps {
  activeTab: BottomPanelTab
  onTabChange: (tab: BottomPanelTab) => void
  collapsed: boolean
  onToggle: () => void
  height: number
  onResize: (height: number) => void
  children: React.ReactNode
}

function clampHeight(value: number): number {
  const max = Math.max(
    MIN_HEIGHT,
    Math.floor((typeof window === 'undefined' ? 800 : window.innerHeight) * MAX_HEIGHT_RATIO),
  )
  return Math.min(Math.max(Math.round(value), MIN_HEIGHT), max)
}

export function BottomPanel({
  activeTab,
  onTabChange,
  collapsed,
  onToggle,
  height,
  onResize,
  children,
}: BottomPanelProps) {
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null)

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      onResize(clampHeight(drag.startHeight - (e.clientY - drag.startY)))
    }
    const onUp = () => {
      dragRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [onResize])

  const handleResizeStart = useCallback((e: React.PointerEvent) => {
    if (dragRef.current) return
    e.preventDefault()
    dragRef.current = { startY: e.clientY, startHeight: height }
  }, [height])

  const handleTabClick = (tab: BottomPanelTab) => {
    onTabChange(tab)
    if (collapsed) onToggle()
  }

  return (
    <div
      className="flex shrink-0 flex-col bg-bg-panel"
      style={collapsed ? undefined : { height: `${height}px`, maxHeight: '60vh' }}
    >
      {!collapsed && (
        <div
          className="h-1.5 shrink-0 cursor-row-resize border-t border-line-subtle transition-colors hover:bg-accent-soft"
          onPointerDown={handleResizeStart}
          title="拖拽调整高度"
        />
      )}
      <div
        className={`flex h-10 shrink-0 items-center gap-1 px-2.5 ${
          collapsed ? 'border-t border-line-subtle' : ''
        }`}
      >
        {BOTTOM_PANEL_TABS.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.id)}
              className={`relative flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors duration-100 ${
                active
                  ? 'text-fg'
                  : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
              }`}
            >
              <Icon name={tab.icon} size={13} className={active ? 'text-accent' : ''} />
              {tab.label}
              {active && (
                <span className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-accent" />
              )}
            </button>
          )
        })}
        <div className="flex-1" />
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? '展开底部面板（Ctrl+`）' : '收起底部面板（Ctrl+`）'}
          className="icon-btn"
        >
          <Icon name={collapsed ? 'chevron-up' : 'chevron-down'} size={14} />
        </button>
      </div>
      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      )}
    </div>
  )
}