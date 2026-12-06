export type ThemeMode = 'dark' | 'light'

export type ThemePresetId =
  | 'warm-dark'
  | 'warm-light'
  | 'blue-dark'
  | 'blue-light'
  | 'paper-light'
  | 'darcula-dark'
  | 'darcula-light'
  | 'solarized-dark'
  | 'solarized-light'
  | 'one-dark'
  | 'one-light'

export interface TerminalTheme {
  background: string
  foreground: string
  cursor: string
  selectionBackground: string
}

export interface ThemePreset {
  id: ThemePresetId
  label: string
  description: string
  mode: ThemeMode
  monacoTheme: string
  terminal: TerminalTheme
  swatches: [string, string, string]
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'warm-dark',
    label: '暖橙 · 深色',
    description: '默认 · VS Code 石墨 + 暖橙强调',
    mode: 'dark',
    monacoTheme: 'leazy-dark',
    terminal: {
      background: '#1F1F1F',
      foreground: '#CCCCCC',
      cursor: '#D97757',
      selectionBackground: '#D9775733',
    },
    swatches: ['#181818', '#1F1F1F', '#D97757'],
  },
  {
    id: 'warm-light',
    label: '暖橙 · 浅色',
    description: '高对比白底 + 暖橙强调',
    mode: 'light',
    monacoTheme: 'leazy-light',
    terminal: {
      background: '#FFFFFF',
      foreground: '#3B3B3B',
      cursor: '#B45309',
      selectionBackground: '#B4530933',
    },
    swatches: ['#F8F8F8', '#FFFFFF', '#B45309'],
  },
  {
    id: 'blue-dark',
    label: 'VS Code 蓝 · 深色',
    description: '正统蓝强调 · 深色',
    mode: 'dark',
    monacoTheme: 'leazy-dark-blue',
    terminal: {
      background: '#1F1F1F',
      foreground: '#CCCCCC',
      cursor: '#0078D4',
      selectionBackground: '#0078D433',
    },
    swatches: ['#181818', '#1F1F1F', '#0078D4'],
  },
  {
    id: 'blue-light',
    label: 'VS Code 蓝 · 浅色',
    description: '正统蓝强调 · 浅色',
    mode: 'light',
    monacoTheme: 'leazy-light-blue',
    terminal: {
      background: '#FFFFFF',
      foreground: '#3B3B3B',
      cursor: '#005FB8',
      selectionBackground: '#005FB833',
    },
    swatches: ['#F8F8F8', '#FFFFFF', '#005FB8'],
  },
  {
    id: 'paper-light',
    label: '纸感 · 浅色',
    description: '低蓝光纸面 · 适合长时间阅读',
    mode: 'light',
    monacoTheme: 'leazy-light-paper',
    terminal: {
      background: '#FAFAF9',
      foreground: '#3B3B3B',
      cursor: '#B45309',
      selectionBackground: '#B4530933',
    },
    swatches: ['#F2F2EE', '#FAFAF9', '#B45309'],
  },
  {
    id: 'darcula-dark',
    label: 'Darcula · 深色',
    description: 'JetBrains 灰阶 · 外框亮、编辑面暗',
    mode: 'dark',
    monacoTheme: 'leazy-darcula',
    terminal: {
      background: '#282828',
      foreground: '#C0C0C0',
      cursor: '#C0C0C0',
      selectionBackground: '#4B6EAF',
    },
    swatches: ['#3C3F41', '#282828', '#4A88C7'],
  },
  {
    id: 'darcula-light',
    label: 'IntelliJ · 浅色',
    description: 'JetBrains 浅色灰阶 · 蓝强调',
    mode: 'light',
    monacoTheme: 'leazy-intellij-light',
    terminal: {
      background: '#FFFFFF',
      foreground: '#000000',
      cursor: '#000000',
      selectionBackground: '#A9C9F5',
    },
    swatches: ['#F2F2F2', '#FFFFFF', '#3574F0'],
  },
  {
    id: 'solarized-dark',
    label: 'Solarized · 深色',
    description: '低对比青灰 · 沉稳护眼',
    mode: 'dark',
    monacoTheme: 'leazy-solarized-dark',
    terminal: {
      background: '#002B36',
      foreground: '#839496',
      cursor: '#93A1A1',
      selectionBackground: '#268BD240',
    },
    swatches: ['#002B36', '#073642', '#268BD2'],
  },
  {
    id: 'solarized-light',
    label: 'Solarized · 浅色',
    description: '暖沙纸面 · 经典 Solarized',
    mode: 'light',
    monacoTheme: 'leazy-solarized-light',
    terminal: {
      background: '#FDF6E3',
      foreground: '#586E75',
      cursor: '#586E75',
      selectionBackground: '#268BD233',
    },
    swatches: ['#FDF6E3', '#EEE8D5', '#268BD2'],
  },
  {
    id: 'one-dark',
    label: 'One Dark',
    description: 'Atom 深色 · 柔和蓝强调',
    mode: 'dark',
    monacoTheme: 'leazy-one-dark',
    terminal: {
      background: '#282C34',
      foreground: '#ABB2BF',
      cursor: '#528BFF',
      selectionBackground: '#3E4451',
    },
    swatches: ['#282C34', '#21252B', '#61AFEF'],
  },
  {
    id: 'one-light',
    label: 'One Light',
    description: 'Atom 浅色 · 清爽蓝强调',
    mode: 'light',
    monacoTheme: 'leazy-one-light',
    terminal: {
      background: '#FAFAFA',
      foreground: '#383A42',
      cursor: '#4078F2',
      selectionBackground: '#D0D7FF',
    },
    swatches: ['#FAFAFA', '#F0F0F0', '#4078F2'],
  },
]

export const DEFAULT_THEME_PRESET: ThemePresetId = 'warm-dark'

export function isThemePresetId(value: unknown): value is ThemePresetId {
  return typeof value === 'string' && THEME_PRESETS.some((preset) => preset.id === value)
}

export function getThemePreset(id: ThemePresetId | string | null | undefined): ThemePreset {
  return THEME_PRESETS.find((preset) => preset.id === id) ?? THEME_PRESETS[0]
}

/** 在同一个强调色家族里切换深/浅；纸感浅色切回暖橙深色。 */
export function toggleThemePreset(id: ThemePresetId): ThemePresetId {
  switch (id) {
    case 'warm-dark':
      return 'warm-light'
    case 'warm-light':
      return 'warm-dark'
    case 'blue-dark':
      return 'blue-light'
    case 'blue-light':
      return 'blue-dark'
    case 'paper-light':
      return 'warm-dark'
    case 'darcula-dark':
      return 'darcula-light'
    case 'darcula-light':
      return 'darcula-dark'
    case 'solarized-dark':
      return 'solarized-light'
    case 'solarized-light':
      return 'solarized-dark'
    case 'one-dark':
      return 'one-light'
    case 'one-light':
      return 'one-dark'
  }
}
