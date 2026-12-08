const DEFAULT_FILE_BY_LANGUAGE: Record<string, string> = {
  html: 'index.html',
  htm: 'index.html',
  css: 'styles.css',
  scss: 'styles.scss',
  sass: 'styles.sass',
  less: 'styles.less',
  js: 'index.js',
  javascript: 'index.js',
  mjs: 'index.mjs',
  cjs: 'index.cjs',
  ts: 'index.ts',
  typescript: 'index.ts',
  tsx: 'App.tsx',
  jsx: 'App.jsx',
  json: 'data.json',
  md: 'README.md',
  markdown: 'README.md',
  mdx: 'page.mdx',
  py: 'main.py',
  python: 'main.py',
  go: 'main.go',
  rs: 'main.rs',
  java: 'Main.java',
  kt: 'Main.kt',
  c: 'main.c',
  cpp: 'main.cpp',
  cs: 'Program.cs',
  sh: 'script.sh',
  bash: 'script.sh',
  zsh: 'script.sh',
  ps1: 'script.ps1',
  yml: 'config.yml',
  yaml: 'config.yml',
  toml: 'config.toml',
  ini: 'config.ini',
  sql: 'query.sql',
  svg: 'image.svg',
  xml: 'document.xml',
  vue: 'App.vue',
  svelte: 'App.svelte',
  txt: 'notes.txt',
}

const INVALID_FILE_NAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]/
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i

/** 只允许工作区根目录下的普通文件名，避免路径穿越与非法字符。 */
export function isValidFileName(raw: string): boolean {
  const name = raw.trim()
  if (!name || name.length > 120) return false
  if (name === '.' || name === '..') return false
  if (INVALID_FILE_NAME_CHARS.test(name)) return false
  if (/[. ]$/.test(name)) return false
  if (WINDOWS_RESERVED_NAME.test(name)) return false
  return true
}

const SUGGESTION_PATTERNS = [
  /(?:保存为|命名为|文件名\s*[为是：:])\s*[`"'「『]?([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+)/,
  /(?:save\s+(?:it\s+)?as|name\s+(?:it\s+)?|file\s*name\s*[:：]?)\s*[`"']?([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+)/i,
]

/**
 * 从回复文本里猜一个文件名，例如「保存为 `laezy.html`」；
 * 猜不到时按代码语言给出常见默认名。
 */
export function suggestFileName(message: string, language: string | null): string {
  for (const pattern of SUGGESTION_PATTERNS) {
    const match = message.match(pattern)
    if (!match) continue
    // 只在工作区根目录创建，建议路径时取最后一段文件名。
    const candidate = match[1].split(/[/\\]/).filter(Boolean).pop() ?? match[1]
    if (isValidFileName(candidate)) return candidate
  }
  return DEFAULT_FILE_BY_LANGUAGE[(language ?? '').toLowerCase()] ?? 'snippet.txt'
}
