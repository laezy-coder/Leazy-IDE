import { screen, type BrowserWindow } from 'electron'
import type { PanelBounds, PanelType } from '@shared/ipc.types'
import { getSetting, setSetting } from './persistence.service'

const SETTING_KEY = 'ui.panelWindowBounds'
const MIN_WIDTH = 360
const MIN_HEIGHT = 300

type BoundsMap = Partial<Record<PanelType, PanelBounds>>

let cache: BoundsMap | null = null
let loading: Promise<void> | null = null
let persistTimer: ReturnType<typeof setTimeout> | null = null

async function loadBounds(): Promise<void> {
  if (cache) return
  if (!loading) {
    loading = (async () => {
      const res = await getSetting(SETTING_KEY)
      const next: BoundsMap = {}
      if (res.ok && res.data) {
        try {
          const parsed = JSON.parse(res.data) as Record<string, PanelBounds>
          for (const [key, value] of Object.entries(parsed)) {
            if (!value || typeof value !== 'object') continue
            if (
              typeof value.x !== 'number' ||
              typeof value.y !== 'number' ||
              typeof value.width !== 'number' ||
              typeof value.height !== 'number'
            ) {
              continue
            }
            next[key as PanelType] = {
              x: value.x,
              y: value.y,
              width: value.width,
              height: value.height,
              maximized: Boolean(value.maximized),
            }
          }
        } catch {
          // 损坏的设置忽略，回退到默认尺寸
        }
      }
      cache = next
    })().finally(() => {
      loading = null
    })
  }
  await loading
}

/** 找到最近的显示器并保证窗口完整落在工作区内。 */
function clampToDisplay(bounds: PanelBounds): PanelBounds {
  const display = screen.getDisplayMatching({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  })
  const area = display.workArea
  const width = Math.min(Math.max(bounds.width, MIN_WIDTH), area.width)
  const height = Math.min(Math.max(bounds.height, MIN_HEIGHT), area.height)
  const x = Math.min(Math.max(bounds.x, area.x), area.x + area.width - width)
  const y = Math.min(Math.max(bounds.y, area.y), area.y + area.height - height)
  return { x, y, width, height, maximized: bounds.maximized }
}

export async function getPanelBounds(type: PanelType): Promise<PanelBounds | null> {
  await loadBounds()
  const saved = cache?.[type]
  return saved ? clampToDisplay(saved) : null
}

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    if (cache) void setSetting(SETTING_KEY, JSON.stringify(cache))
  }, 300)
}

/** 记录非最大化状态下的位置与尺寸；最大化状态单独保存。 */
export function recordPanelBounds(type: PanelType, win: BrowserWindow): void {
  if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return
  const normal = win.getNormalBounds()
  cache = {
    ...(cache ?? {}),
    [type]: {
      x: normal.x,
      y: normal.y,
      width: normal.width,
      height: normal.height,
      maximized: win.isMaximized(),
    },
  }
  schedulePersist()
}
