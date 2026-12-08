'use client'

import type { FlowNodeType } from '@/lib/flowchart-types'
import { NODE_TYPES } from '@/lib/flowchart-types'
import { useI18n } from '@/i18n'
import { nodeTypeLabel } from '@/i18n/keys'
import { NODE_COLORS } from './FlowchartView'

export const FLOW_DRAG_MIME = 'application/x-leazy-node-type'

interface FlowNodePaletteProps {
  onAdd: (type: FlowNodeType) => void
}

export function FlowNodePalette({ onAdd }: FlowNodePaletteProps) {
  const { t } = useI18n()
  return (
    <div className="flex w-40 shrink-0 flex-col border-r border-line-subtle bg-bg-panel">
      <div className="flex h-9 shrink-0 items-center border-b border-line-subtle px-3 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">
        {t('flow.paletteTitle')}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        <div className="space-y-1">
          {NODE_TYPES.map((type) => {
            const colors = NODE_COLORS[type]
            return (
              <button
                key={type}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(FLOW_DRAG_MIME, type)
                  e.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => onAdd(type)}
                title={t('flow.addTitle')}
                className="flex w-full cursor-grab items-center gap-2 rounded-md border border-line-subtle bg-bg-base px-2 py-1.5 text-[11px] text-fg-muted transition duration-[var(--dur-1)] ease-out hover:border-line hover:bg-bg-hover hover:text-fg active:cursor-grabbing"
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: colors.fill, border: `1px solid ${colors.stroke}` }}
                />
                <span className="truncate">{nodeTypeLabel(t, type)}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-3 px-1 text-[10.5px] leading-relaxed text-fg-subtle">
          {t('flow.paletteHint')}
        </p>
      </div>
    </div>
  )
}