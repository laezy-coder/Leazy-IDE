'use client'

import type { FlowStatus } from '@/lib/flowchart-types'
import { statusColorClass } from '@/lib/flowchart-types'
import { useI18n } from '@/i18n'
import { nodeStatusLabel } from '@/i18n/keys'

interface FlowStatusBadgeProps {
  status: FlowStatus | undefined
  /** 是否显示文字标签（默认显示）。 */
  showLabel?: boolean
  className?: string
}

/** 流程节点状态徽标：状态色圆点 + 可选文字。颜色走 CSS 变量，明暗主题自适应。 */
export function FlowStatusBadge({
  status,
  showLabel = true,
  className = '',
}: FlowStatusBadgeProps) {
  const { t } = useI18n()
  const s: FlowStatus = status ?? 'idle'
  const label = nodeStatusLabel(t, s)
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 ${className}`} title={label}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${statusColorClass(s)}`} />
      {showLabel && <span className="text-[10px] text-fg-muted">{label}</span>}
    </span>
  )
}
