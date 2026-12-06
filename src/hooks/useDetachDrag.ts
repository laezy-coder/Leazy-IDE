'use client'

import { useCallback, useRef } from 'react'
import { getLeazy } from '@/lib/leazy'

/**
 * 把“拖出窗口”手势转换成面板分离：松手时由主进程判断光标是否离开窗口，
 * 避免在应用内拖动时误弹新窗口。
 */
export function useDetachDrag(onDetach: (() => void) | undefined) {
  const draggingRef = useRef(false)

  const onDragStart = useCallback(
    (event: React.DragEvent) => {
      if (!onDetach) return
      draggingRef.current = true
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', 'panel-detach')
    },
    [onDetach],
  )

  const onDragEnd = useCallback(async () => {
    if (!onDetach || !draggingRef.current) return
    draggingRef.current = false
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.window.isCursorOutside()
    if (res.ok && res.data) onDetach()
  }, [onDetach])

  if (!onDetach) return {}
  return { draggable: true, onDragStart, onDragEnd }
}
