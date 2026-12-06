'use client'

import { Icon, type IconName } from './Icon'

export type ActivityPanel = 'explorer' | 'search' | 'workflow' | 'git'

interface ActivityBarProps {
  active: ActivityPanel
  onChange: (panel: ActivityPanel) => void
}

const ITEMS: { id: ActivityPanel; icon: IconName; label: string }[] = [
  { id: 'explorer', icon: 'folder', label: '资源管理器' },
  { id: 'search', icon: 'search', label: '查找' },
  { id: 'workflow', icon: 'workflow', label: '工作流' },
  { id: 'git', icon: 'git', label: '源代码管理' },
]

export function ActivityBar({ active, onChange }: ActivityBarProps) {
  return (
    <div className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-line-subtle bg-bg-panel py-3">
      {ITEMS.map((item) => {
        const isActive = active === item.id
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            aria-label={item.label}
            aria-pressed={isActive}
            onClick={() => onChange(item.id)}
            className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition duration-[var(--dur-1)] ease-out active:scale-95 ${
              isActive
                ? 'bg-accent-soft text-accent'
                : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
            }`}
          >
            {isActive && (
              <span className="absolute -left-[7px] h-4 w-[2px] rounded-full bg-accent" />
            )}
            <Icon name={item.icon} size={19} />
          </button>
        )
      })}
    </div>
  )
}
