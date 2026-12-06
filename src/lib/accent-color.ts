'use client'

/** 把 #rgb / #rrggbb 规整为 #rrggbb；非法输入返回 null。 */
export function normalizeAccentHex(input: string | null | undefined): string | null {
  if (!input) return null
  const raw = input.trim()
  const short = /^#([0-9a-f]{3})$/i.exec(raw)
  if (short) {
    return `#${short[1][0]}${short[1][0]}${short[1][1]}${short[1][1]}${short[1][2]}${short[1][2]}`.toLowerCase()
  }
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase()
  return null
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function shift(color: number, target: number, amount: number): number {
  return Math.round(color + (target - color) * amount)
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((n) => {
    const s = n / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 自定义强调色是否偏亮，用于决定其上覆盖文字用深色还是白色。 */
export function isLightAccent(hex: string): boolean {
  const normalized = normalizeAccentHex(hex)
  if (!normalized) return false
  return luminance(normalized) > 0.58
}

/**
 * 自定义强调色：只覆盖强调色相关变量，底色与前景仍由主题预设提供。
 * 传 null 时清除内联变量，回到当前主题预设的强调色。
 */
export function applyAccentColor(hex: string | null, mode: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const normalized = normalizeAccentHex(hex)
  if (!normalized) {
    for (const key of ['--accent', '--accent-hover', '--accent-fg', '--accent-soft', '--ring', '--flow-active']) {
      root.style.removeProperty(key)
    }
    return
  }
  const rgb = hexToRgb(normalized)
  const target = mode === 'dark' ? 255 : 0
  const hover = toHex([
    shift(rgb[0], target, 0.14),
    shift(rgb[1], target, 0.14),
    shift(rgb[2], target, 0.14),
  ])
  const fg = luminance(normalized) > 0.58 ? '#10151c' : '#ffffff'
  const softAlpha = mode === 'dark' ? 0.16 : 0.1
  const ringAlpha = mode === 'dark' ? 0.52 : 0.44
  root.style.setProperty('--accent', normalized)
  root.style.setProperty('--accent-hover', hover)
  root.style.setProperty('--accent-fg', fg)
  root.style.setProperty('--accent-soft', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${softAlpha})`)
  root.style.setProperty('--ring', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${ringAlpha})`)
  root.style.setProperty('--flow-active', normalized)
}

export const ACCENT_SWATCHES = ['#d97757', '#0078d4', '#268bd2', '#859900', '#c678dd', '#e06c75', '#e5c07b']
