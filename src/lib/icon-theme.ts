export type IconTheme = 'mono' | 'color'

export function normalizeIconTheme(value: string | null | undefined): IconTheme {
  return value === 'color' ? 'color' : 'mono'
}

export const ICON_THEMES: Array<{ id: IconTheme }> = [
  { id: 'mono' },
  { id: 'color' },
]
