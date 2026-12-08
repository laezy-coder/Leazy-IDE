'use client'

import { Icon } from './Icon'
import { useI18n } from '@/i18n'

/** 调试面板占位。 */
export function DebugPanel() {
  const { t } = useI18n()
  return (
    <div className="flex h-full min-h-0 items-center justify-center p-6 text-center">
      <div className="space-y-2">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Icon name="debug" size={18} />
        </div>
        <p className="text-[13px] font-medium text-fg">{t('panels.debugTitle')}</p>
        <p className="max-w-[220px] text-[11px] leading-relaxed text-fg-subtle">
          {t('panels.debugHint')}
        </p>
      </div>
    </div>
  )
}