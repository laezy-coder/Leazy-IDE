'use client'

import { useRef } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useI18n } from '@/i18n'

interface WorkspaceOpenDialogProps {
  name: string
  path: string
  onCancel: () => void
  onOpenCurrent: () => void
  onOpenNew: () => void
}

/** 打开工作区时选择当前窗口或新窗口；默认聚焦“当前窗口”。 */
export function WorkspaceOpenDialog({
  name,
  path,
  onCancel,
  onOpenCurrent,
  onOpenNew,
}: WorkspaceOpenDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const { t } = useI18n()
  useFocusTrap(dialogRef, true)

  return (
    <div
      className="absolute inset-0 z-[60] flex items-center justify-center bg-overlay p-3 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workspace-open-title"
        tabIndex={-1}
        className="animate-modal w-[440px] max-w-[92%] rounded-xl border border-line bg-bg-panel p-5 shadow-float"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
      >
        <h2 id="workspace-open-title" className="text-[13px] font-semibold text-fg">
          {t('dialogs.workspaceTitle')}
        </h2>
        <p className="mt-2 truncate text-[13px] font-medium text-fg" title={path}>
          {name}
        </p>
        <p className="mt-1 truncate text-[11px] text-fg-subtle" title={path}>
          {path}
        </p>
        <p className="mt-3 text-[12px] leading-relaxed text-fg-muted">
          {t('dialogs.workspaceHint')}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn btn-ghost">
            {t('common.cancel')}
          </button>
          <button type="button" onClick={onOpenNew} className="btn">
            {t('dialogs.newWindow')}
          </button>
          <button type="button" onClick={onOpenCurrent} className="btn btn-primary" data-autofocus>
            {t('dialogs.currentWindow')}
          </button>
        </div>
      </div>
    </div>
  )
}
