/**
 * 轻量符号扫描：不依赖语言服务器，用词边界 + 声明关键字判断定义。
 * 主进程与测试共用，保持纯函数、无 IO。
 */

export interface RawOccurrence {
  /** 1-based */
  line: number
  /** 1-based，相对整行 */
  column: number
  length: number
  preview: string
}

const CODE_EXTENSIONS = new Set([
  'ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs',
  'py', 'pyi', 'go', 'rs', 'java', 'kt', 'kts', 'scala', 'swift',
  'c', 'h', 'cpp', 'hpp', 'cc', 'hh', 'cs', 'php', 'rb', 'pl', 'lua',
  'sh', 'bash', 'zsh', 'ps1', 'vue', 'svelte', 'astro', 'ex', 'exs',
])

/** 只扫描可能包含代码符号的文件，避免把文档/锁文件读进内存。 */
export function isCodeFileName(name: string): boolean {
  const lower = name.toLowerCase()
  if (lower.endsWith('.min.js') || lower.endsWith('.min.css')) return false
  const dot = lower.lastIndexOf('.')
  if (dot < 0) {
    return lower === 'dockerfile' || lower === 'makefile'
  }
  return CODE_EXTENSIONS.has(lower.slice(dot + 1))
}

export function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const IDENT_CHAR = /[\p{L}\p{N}_$]/u

function isIdentifierBoundary(line: string, index: number, length: number): boolean {
  const before = index > 0 ? line[index - 1] : ''
  const after = line[index + length] ?? ''
  return !IDENT_CHAR.test(before) && !IDENT_CHAR.test(after)
}

/** 行内所有完整标识符出现位置。 */
function occurrencesInLine(line: string, name: string): number[] {
  const indexes: number[] = []
  let from = 0
  for (;;) {
    const idx = line.indexOf(name, from)
    if (idx < 0) break
    if (isIdentifierBoundary(line, idx, name.length)) indexes.push(idx)
    from = idx + name.length
  }
  return indexes
}

/** 出现位置之前的代码片段是否以声明关键字结尾。 */
function looksLikeDeclaration(prefix: string): boolean {
  const p = prefix.replace(/\s+$/, '')
  if (!p) return false

  const tail = p.split(/[;{}]/).pop() ?? p

  // function/class/def/func/fn/struct/... 声明
  if (
    /(?:^|[\s(])(?:function|class|interface|type|enum|namespace|module|def|func|fn|struct|trait|const|let|var|static)\s*\*?\s*(?:\([^)]*\)\s*)?$/.test(
      tail,
    )
  ) {
    return true
  }
  // Rust 的 pub fn / async fn / unsafe fn / macro_rules!
  if (/(?:^|\s)(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:fn|struct|enum|trait|type|const|static|mod|macro_rules!)\s*$/.test(tail)) {
    return true
  }
  // 变量声明：const/let/var 后紧跟标识符
  if (/(?:^|\s)(?:const|let|var)\s*$/.test(tail)) return true
  // Python / Ruby 的 def，允许 async 前缀
  if (/(?:^|\s)(?:async\s+)?def\s*$/.test(tail)) return true
  // Go 的 func (recv T) Name
  if (/(?:^|\s)func\s+(?:\([^)]*\)\s*)?$/.test(tail)) return true
  return false
}

function toOccurrence(line: string, index: number, name: string): RawOccurrence {
  return {
    line: 0,
    column: index + 1,
    length: name.length,
    preview: line.trim().slice(0, 200),
  }
}

/** 单文件内的定义位置。 */
export function extractDefinitions(content: string, name: string): RawOccurrence[] {
  if (!name) return []
  const result: RawOccurrence[] = []
  const lines = content.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.includes(name)) continue
    if (line.length > 4000) continue
    for (const index of occurrencesInLine(line, name)) {
      if (!looksLikeDeclaration(line.slice(0, index))) continue
      result.push({ ...toOccurrence(line, index, name), line: i + 1 })
    }
  }
  return result
}

/** 单文件内的全部引用位置（含定义行）。 */
export function extractReferences(
  content: string,
  name: string,
  max = 200,
): RawOccurrence[] {
  if (!name || max <= 0) return []
  const result: RawOccurrence[] = []
  const lines = content.split(/\r?\n/)
  for (let i = 0; i < lines.length && result.length < max; i++) {
    const line = lines[i]
    if (!line.includes(name)) continue
    if (line.length > 4000) continue
    for (const index of occurrencesInLine(line, name)) {
      result.push({ ...toOccurrence(line, index, name), line: i + 1 })
      if (result.length >= max) break
    }
  }
  return result
}
