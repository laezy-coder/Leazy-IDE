'use client'

import { Icon } from './Icon'

/** 报错 / 问题面板占位。 */
export function ProblemsPanel() {
  return (
    <div className="flex h-full min-h-0 flex-col p-4 text-[11px]">
      <div className="flex items-center gap-2 text-fg">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-bg-elevated text-ok">
          <Icon name="check" size={12} />
        </span>
        <span className="font-medium">当前没有检测到问题</span>
      </div>
      <p className="mt-2 leading-relaxed text-fg-muted">
        流程结构校验、搜索结果与运行错误将汇总显示在这里
      </p>
    </div>
  )
}