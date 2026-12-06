'use client'

export type IconTheme = 'mono' | 'color'

export function normalizeIconTheme(value: string | null | undefined): IconTheme {
  return value === 'color' ? 'color' : 'mono'
}

export const ICON_THEMES: Array<{ id: IconTheme; label: string; description: string }> = [
  { id: 'mono', label: '单色', description: '跟随文字颜色，统一克制' },
  { id: 'color', label: '彩色', description: '按文件类型着色，快速辨认' },
]
