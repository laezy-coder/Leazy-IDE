'use client'

import { Icon } from './Icon'
import { useI18n } from '@/i18n'

/** 报错 / 问题面板占位。 */
export function ProblemsPanel() {
  const { t } = useI18n()
  return (
    <div className="flex h-full min-h-0 flex-col p-4 text-[11px]">
      <div className="flex items-center gap-2 text-fg">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-bg-elevated text-ok">
          <Icon name="check" size={12} />
        </span>
        <span className="font-medium">{t('panels.problemsNone')}</span>
      </div>
      <p className="mt-2 leading-relaxed text-fg-muted">
        {t('panels.problemsHint')}
      </p>
    </div>
  )
}