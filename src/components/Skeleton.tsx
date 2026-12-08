'use client'

import type { CSSProperties } from 'react'
import { useI18n } from '@/i18n'

/** 占位骨架：配合 globals.css 的 .skeleton 微光动画。 */
export function Skeleton({
  className,
  style,
}: {
  className?: string
  style?: CSSProperties
}) {
  return <span aria-hidden="true" className={`skeleton block rounded ${className ?? ''}`} style={style} />
}

const CODE_WIDTHS = ['31%', '58%', '44%', '72%', '39%', '64%', '27%', '52%', '47%', '68%', '33%', '56%']

/** 编辑器加载占位：行号槽 + 代码行。 */
export function EditorSkeleton() {
  const { t } = useI18n()
  return (
    <div
      className="flex h-full flex-col gap-[7px] overflow-hidden bg-editor px-4 py-4"
      role="status"
      aria-busy="true"
      aria-label={t('skeleton.loadingFileAria')}
    >
      <span className="sr-only">{t('skeleton.loadingFile')}</span>
      {CODE_WIDTHS.map((width, i) => (
        <div key={i} className="flex h-[14px] items-center gap-4">
          <span className="w-6 shrink-0 text-right font-mono text-[10px] tabular-nums text-fg-subtle opacity-50">
            {i + 1}
          </span>
          <Skeleton className="h-2.5" style={{ width }} />
        </div>
      ))}
    </div>
  )
}

const TREE_ROWS: Array<{ indent: number; width: string }> = [
  { indent: 0, width: '52%' },
  { indent: 0, width: '38%' },
  { indent: 16, width: '44%' },
  { indent: 16, width: '31%' },
  { indent: 32, width: '40%' },
  { indent: 0, width: '46%' },
  { indent: 16, width: '35%' },
  { indent: 0, width: '42%' },
]

/** 文件树加载占位：缩进 + 图标 + 名称。 */
export function TreeSkeleton({ rows = 8 }: { rows?: number }) {
  const { t } = useI18n()
  return (
    <div
      className="space-y-0.5 px-2 py-2"
      role="status"
      aria-busy="true"
      aria-label={t('skeleton.loadingTreeAria')}
    >
      <span className="sr-only">{t('skeleton.loadingTree')}</span>
      {TREE_ROWS.slice(0, rows).map((row, i) => (
        <div
          key={i}
          className="flex h-6 items-center gap-2"
          style={{ paddingLeft: row.indent + 4 }}
        >
          <Skeleton className="h-3.5 w-3.5 shrink-0 rounded-sm" />
          <Skeleton className="h-2.5" style={{ width: row.width }} />
        </div>
      ))}
    </div>
  )
}
