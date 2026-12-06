'use client'

import { Icon } from './Icon'

/** 调试面板占位。 */
export function DebugPanel() {
  return (
    <div className="flex h-full min-h-0 items-center justify-center p-6 text-center">
      <div className="space-y-2">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Icon name="debug" size={18} />
        </div>
        <p className="text-[13px] font-medium text-fg">调试面板</p>
        <p className="max-w-[220px] text-[11px] leading-relaxed text-fg-subtle">
          断点、调用栈与变量监视将在后续版本接入
        </p>
      </div>
    </div>
  )
}