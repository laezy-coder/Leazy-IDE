'use client'

import { Icon, type IconName } from './Icon'
import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n'

export type ActivityPanel = 'explorer' | 'search' | 'workflow' | 'git'

interface ActivityBarProps {
  active: ActivityPanel
  onChange: (panel: ActivityPanel) => void
}

const ITEMS: { id: ActivityPanel; icon: IconName; labelKey: MessageKey }[] = [
  { id: 'explorer', icon: 'folder', labelKey: 'activity.explorer' },
  { id: 'search', icon: 'search', labelKey: 'activity.search' },
  { id: 'workflow', icon: 'workflow', labelKey: 'activity.workflow' },
  { id: 'git', icon: 'git', labelKey: 'activity.git' },
]

export function ActivityBar({ active, onChange }: ActivityBarProps) {
  const { t } = useI18n()
  return (
    <div className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-line-subtle bg-bg-panel py-3">
      {ITEMS.map((item) => {
        const isActive = active === item.id
        return (
          <button
            key={item.id}
            type="button"
            title={t(item.labelKey)}
            aria-label={t(item.labelKey)}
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
