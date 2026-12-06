import type { SVGProps } from 'react'

export type IconName =
  | 'folder' | 'folder-open' | 'search' | 'workflow' | 'outline' | 'clock'
  | 'file-plus' | 'folder-plus' | 'refresh' | 'x' | 'settings' | 'moon' | 'sun'
  | 'chevron-right' | 'chevron-down' | 'chevron-up' | 'arrow-left' | 'arrow-right'
  | 'file' | 'file-code' | 'file-json' | 'file-css' | 'file-html'
  | 'file-markdown' | 'file-image' | 'file-text' | 'file-config' | 'file-database'
  | 'edit' | 'trash' | 'check' | 'ellipsis'
  | 'window-minimize' | 'window-maximize' | 'window-restore'
  | 'popout' | 'merge' | 'history' | 'git' | 'terminal' | 'debug' | 'problems' | 'key'
  | 'star' | 'diff' | 'sparkles' | 'send'

const PATHS: Record<IconName, string> = {
  folder: 'M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2z',
  'folder-open': 'M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2z M3 21l4-8h14l-4 8',
  search: 'M11 11m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M16 16l4 4',
  workflow: 'M6 3v12 M18 9v12 M6 9h12 M6 21a3 3 0 1 0 0-6 3 3 0 1 0 0 6z M18 9a3 3 0 1 0 0-6 3 3 0 1 0 0 6z',
  outline: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  clock: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 7v5l3 3',
  'file-plus': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M12 12v6 M9 15h6',
  'folder-plus': 'M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2z M12 11v6 M9 14h6',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8 M21 3v5h-5',
  x: 'M18 6L6 18 M6 6l12 12',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 1 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sun: 'M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M12 1v2 M12 21v2 M4.22 4.22l1.42 1.42 M18.36 18.36l1.42 1.42 M1 12h2 M21 12h2 M4.22 19.78l1.42-1.42 M18.36 5.64l1.42-1.42',
  'chevron-right': 'M9 18l6-6-6-6',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-up': 'M6 15l6-6 6 6',
  'arrow-left': 'M19 12H5 M12 19l-7-7 7-7',
  'arrow-right': 'M5 12h14 M12 5l7 7-7 7',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6',
  'file-code': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M10 12l-2 2 2 2 M14 12l2 2-2 2',
  'file-json': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13s-1 0-1 1v1s0 1-1 1 1 1 1 1v1s0 1 1 1 M16 13s1 0 1 1v1s0 1 1 1-1 1-1 1v1s0 1-1 1',
  'file-css': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 14h2s1 0 1 1-1 1-1 1 M8 18h2s1 0 1 1-1 1-1 1',
  'file-html': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M10 12l-2 2 2 2 M14 12l2 2-2 2',
  'file-markdown': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 18v-6l2 2 2-2v6 M16 12v6 M16 12l-2 2 M16 12l2 2',
  'file-image': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 18l3-3 2 2 3-3 2 2 M10 11a1 1 0 1 0 0-2 1 1 0 1 0 0 2z',
  'file-text': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8 M8 9h2',
  'file-config': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M9 12l3 3 3-3',
  'file-database': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 12a4 2 0 0 0 8 0 M8 12v4a4 2 0 0 0 8 0v-4',
  edit: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7 M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z',
  trash: 'M3 6h18 M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6 M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M10 11v6 M14 11v6',
  check: 'M20 6L9 17l-5-5',
  ellipsis: 'M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0 M19 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0 M5 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
  'window-minimize': 'M5 14h14',
  'window-maximize': 'M5 5h14v14H5z',
  'window-restore': 'M8 8h12v12H8z M4 4h12 M4 4v12',
  popout: 'M14 3h7v7 M21 3l-8 8 M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6',
  merge: 'M3 4h18v16H3z M7 12h10 M13 8l4 4-4 4',
  history: 'M3 12a9 9 0 1 0 9-9 M3 3v6h6 M12 7v5l3 2',
  git: 'M6 3v12 M6 15a3 3 0 1 0 0 6 3 3 0 1 0 0-6 M18 9a3 3 0 1 0 0-6 3 3 0 1 0 0 6 M18 9a9 9 0 0 1-9 9',
  terminal: 'M4 17l6-6-6-6 M12 19h8',
  debug: 'M12 8a4 4 0 0 0-4 4v3a4 4 0 0 0 8 0v-3a4 4 0 0 0-4-4z M9 4v4 M15 4v4 M4 10h4 M16 10h4 M4 15h4 M16 15h4',
  problems: 'M12 3L2 21h20L12 3z M12 9v5 M12 17h.01',
  key: 'M21 2l-2 2 M11 13.5l-8 8 M14.5 7.5a3.5 3.5 0 1 1-7 7 3.5 3.5 0 0 1 7-7z M16 6l2 2 M18 4l2 2',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
  diff: 'M9 3v18 M6 6l3-3 3 3 M15 21V3 M18 18l-3 3-3-3',
  sparkles: 'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z M5 3l.7 1.8L7.5 5.5l-1.8.7L5 8l-.7-1.8L2.5 5.5l1.8-.7z',
  send: 'M22 2L11 13 M22 2l-7 20-4-9-9-4z',
}

const FILLED: Set<IconName> = new Set(['folder', 'folder-open'])

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName
  size?: number
}

export function Icon({ name, size = 16, ...props }: IconProps) {
  const filled = FILLED.has(name)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={filled ? 1.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d={PATHS[name]} fill={filled ? 'currentColor' : 'none'} />
    </svg>
  )
}

export function getFileIcon(name: string): IconName {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const lower = name.toLowerCase()
  if (lower === 'dockerfile' || lower === 'makefile' || lower === '.gitignore' || lower === '.env') return 'file-config'
  const map: Record<string, IconName> = {
    ts: 'file-code', tsx: 'file-code', js: 'file-code', jsx: 'file-code',
    mjs: 'file-code', cjs: 'file-code', json: 'file-json',
    css: 'file-css', scss: 'file-css', sass: 'file-css', less: 'file-css',
    html: 'file-html', htm: 'file-html', xml: 'file-html', svg: 'file-image',
    md: 'file-markdown', markdown: 'file-markdown', mdx: 'file-markdown',
    txt: 'file-text',
    py: 'file-code', go: 'file-code', rs: 'file-code', java: 'file-code',
    c: 'file-code', h: 'file-code', cpp: 'file-code', hpp: 'file-code',
    sh: 'file-code', bash: 'file-code', zsh: 'file-code', ps1: 'file-code',
    yml: 'file-config', yaml: 'file-config', toml: 'file-config', ini: 'file-config',
    cfg: 'file-config', conf: 'file-config',
    sql: 'file-database', prisma: 'file-database',
    png: 'file-image', jpg: 'file-image', jpeg: 'file-image', gif: 'file-image',
    bmp: 'file-image', ico: 'file-image', webp: 'file-image', avif: 'file-image',
  }
  return map[ext] ?? 'file'
}

export type FileIconKind =
  | 'code' | 'json' | 'css' | 'html' | 'markdown'
  | 'image' | 'text' | 'config' | 'database' | 'file'

const KIND_BY_ICON: Record<string, FileIconKind> = {
  'file-code': 'code',
  'file-json': 'json',
  'file-css': 'css',
  'file-html': 'html',
  'file-markdown': 'markdown',
  'file-image': 'image',
  'file-text': 'text',
  'file-config': 'config',
  'file-database': 'database',
}

export function getFileIconInfo(name: string): { icon: IconName; kind: FileIconKind } {
  const icon = getFileIcon(name)
  return { icon, kind: KIND_BY_ICON[icon] ?? 'file' }
}

/** 文件类型图标：图标主题为「彩色」时按文件类别着色。 */
export function FileIcon({
  name,
  size = 14,
  className,
}: {
  name: string
  size?: number
  className?: string
}) {
  const { icon, kind } = getFileIconInfo(name)
  return (
    <span className={`file-icon file-icon-${kind} inline-flex shrink-0 items-center justify-center ${className ?? ''}`}>
      <Icon name={icon} size={size} />
    </span>
  )
}