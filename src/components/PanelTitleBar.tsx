'use client'

import { useCallback, useEffect, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { Icon } from './Icon'

interface PanelTitleBarProps {
  title: string
}

export function PanelTitleBar({ title }: PanelTitleBarProps) {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.window.isMaximized().then((res) => {
      if (res.ok) setMaximized(res.data)
    })
    const offMax = leazy.events.onWindowMaximize(() => setMaximized(true))
    const offUnmax = leazy.events.onWindowUnmaximize(() => setMaximized(false))
    return () => { offMax(); offUnmax() }
  }, [])

  const handleWindow = useCallback((action: 'minimize' | 'toggleMaximize' | 'close') => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.window[action]()
  }, [])

  return (
    <div className="titlebar-drag flex h-11 shrink-0 select-none items-center border-b border-line-subtle bg-bg-panel">
      <span className="flex items-center gap-2.5 px-3.5 text-[13px] font-medium text-fg">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
          <Icon name="file-code" size={13} />
        </span>
        {title}
      </span>
      <div className="flex-1" />
      <div className="titlebar-no-drag flex h-full items-stretch border-l border-line-subtle">
        <button
          type="button"
          onClick={() => handleWindow('minimize')}
          title="最小化"
          className="flex w-[46px] items-center justify-center text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
        >
          <Icon name="window-minimize" size={14} />
        </button>
        <button
          type="button"
          onClick={() => handleWindow('toggleMaximize')}
          title={maximized ? '还原' : '最大化'}
          className="flex w-[46px] items-center justify-center text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
        >
          <Icon name={maximized ? 'window-restore' : 'window-maximize'} size={12} />
        </button>
        <button
          type="button"
          onClick={() => handleWindow('close')}
          title="关闭"
          className="flex w-[46px] items-center justify-center text-fg-muted transition-colors hover:bg-danger hover:text-white"
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    </div>
  )
}
