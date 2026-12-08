// apply_patch 的纯解析与应用逻辑：unified diff 与结构化替换共用。
// 只做内容层面的校验；路径是否在工作区内由主进程另行校验。

export type PatchErrorCode =
  | 'invalid'
  | 'parse'
  | 'conflict'
  | 'not-found'
  | 'ambiguous'
  | 'unsupported'

export interface AgentPatchEdit {
  search: string
  replace: string
  all?: boolean
}

export interface ParsedPatchHunk {
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  lines: string[]
}

export interface ParsedPatchFile {
  path: string
  created: boolean
  hunks: ParsedPatchHunk[]
}

export interface PatchFileResult {
  path: string
  content: string
  added: number
  removed: number
  created: boolean
}

export type PatchFileOutcome =
  | { ok: true; result: PatchFileResult }
  | { ok: false; code: PatchErrorCode; error: string }

function fail(code: PatchErrorCode, error: string): PatchFileOutcome {
  return { ok: false, code, error }
}

function stripPath(raw: string): string {
  let value = raw.trim()
  const tab = value.indexOf('\t')
  if (tab >= 0) value = value.slice(0, tab)
  value = value.replace(/^"(.*)"$/, '$1')
  if (value.startsWith('a/') || value.startsWith('b/')) value = value.slice(2)
  return value
}

function isUnsafePath(path: string): boolean {
  if (!path || path === '.' || path === '/dev/null') return true
  if (path.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(path)) return true
  const parts = path.replace(/\\/g, '/').split('/')
  return parts.some((part) => part === '..')
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/**
 * 解析 unified diff。只接受普通文本补丁；删除文件（+++ /dev/null）不受支持。
 */
export function parseUnifiedPatch(
  text: string,
): { ok: true; files: ParsedPatchFile[] } | { ok: false; error: string } {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: '补丁内容为空。' }
  }
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const files: ParsedPatchFile[] = []
  let i = 0

  const skipFilePreamble = (): void => {
    while (i < lines.length) {
      const line = lines[i].trimEnd()
      if (
        line.startsWith('diff --git ') ||
        line.startsWith('index ') ||
        line.startsWith('new file mode ') ||
        line.startsWith('deleted file mode ') ||
        line.startsWith('old mode ') ||
        line.startsWith('new mode ') ||
        line.startsWith('similarity index ') ||
        line.startsWith('rename from ') ||
        line.startsWith('rename to ') ||
        line === ''
      ) {
        i += 1
        continue
      }
      return
    }
  }

  while (i < lines.length) {
    skipFilePreamble()
    if (i >= lines.length) break
    const header = lines[i]
    if (!header.startsWith('--- ')) {
      return { ok: false, error: `第 ${i + 1} 行不是补丁文件头（应为 --- / +++）。` }
    }
    i += 1
    if (i >= lines.length || !lines[i].startsWith('+++ ')) {
      return { ok: false, error: `第 ${i + 1} 行缺少 +++ 文件头。` }
    }
    const oldPath = stripPath(header.slice(4))
    const newPath = stripPath(lines[i].slice(4))
    i += 1

    if (newPath === '/dev/null') {
      return { ok: false, error: `不支持通过补丁删除文件：${oldPath}` }
    }
    const created = oldPath === '/dev/null'
    const path = created ? newPath : newPath || oldPath
    if (isUnsafePath(path)) {
      return { ok: false, error: `补丁中的文件路径无效：${path || '(空)'}` }
    }

    const hunks: ParsedPatchHunk[] = []
    while (i < lines.length) {
      const line = lines[i]
      if (!line.startsWith('@@')) break
      const match = HUNK_HEADER.exec(line)
      if (!match) return { ok: false, error: `第 ${i + 1} 行的块头格式无效：${line}` }
      i += 1
      const oldStart = Number(match[1])
      const oldCount = match[2] === undefined ? 1 : Number(match[2])
      const newStart = Number(match[3])
      const newCount = match[4] === undefined ? 1 : Number(match[4])
      if (!Number.isFinite(oldStart) || !Number.isFinite(newStart)) {
        return { ok: false, error: `第 ${i} 行的块头数字无效。` }
      }

      const hunkLines: string[] = []
      let oldRemaining = oldCount
      let newRemaining = newCount
      while (oldRemaining > 0 || newRemaining > 0) {
        if (i >= lines.length) {
          return { ok: false, error: `补丁在块 ${oldStart} 处提前结束。` }
        }
        const body = lines[i]
        const kind = body === '' ? ' ' : body[0]
        if (kind === '\\') {
          i += 1
          continue
        }
        if (kind === ' ') {
          oldRemaining -= 1
          newRemaining -= 1
        } else if (kind === '-') {
          oldRemaining -= 1
        } else if (kind === '+') {
          newRemaining -= 1
        } else {
          return {
            ok: false,
            error: `第 ${i + 1} 行的块内容无效（应以空格、+ 或 - 开头）：${body}`,
          }
        }
        if (oldRemaining < 0 || newRemaining < 0) {
          return { ok: false, error: `块 ${oldStart} 的实际行数超过块头声明。` }
        }
        hunkLines.push(kind === ' ' ? ` ${body.slice(1)}` : body)
        i += 1
      }
      if (i < lines.length && lines[i].startsWith('\\')) i += 1
      hunks.push({ oldStart, oldCount, newStart, newCount, lines: hunkLines })
    }

    files.push({ path: path.replace(/\\/g, '/'), created, hunks })
  }

  if (files.length === 0) return { ok: false, error: '补丁中没有可应用的文件块。' }
  return { ok: true, files }
}

function splitContent(content: string): { lines: string[]; eol: string } {
  if (content === '') return { lines: [], eol: '\n' }
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  return { lines: content.split(/\r?\n/), eol }
}

function joinContent(lines: string[], eol: string): string {
  return lines.join(eol)
}

/** 把一个文件的 parse 结果应用到原始内容；上下文不匹配时返回冲突。 */
export function applyPatchToFile(original: string, file: ParsedPatchFile): PatchFileOutcome {
  const { lines: src, eol } = splitContent(original)
  if (file.created && original !== '') {
    return fail('conflict', `补丁声明 ${file.path} 为新文件，但该文件已存在。`)
  }

  const out: string[] = []
  let cursor = 0
  let added = 0
  let removed = 0

  for (const hunk of file.hunks) {
    const start = hunk.oldCount === 0 && hunk.oldStart === 0 ? 0 : hunk.oldStart - 1
    if (start < cursor) {
      return fail('conflict', `块 ${hunk.oldStart} 与前一个块重叠。`)
    }
    if (start > src.length) {
      return fail(
        'conflict',
        `块 ${hunk.oldStart} 超出文件末尾（文件只有 ${src.length} 行）。`,
      )
    }
    while (cursor < start) {
      out.push(src[cursor])
      cursor += 1
    }

    let pos = start
    for (const raw of hunk.lines) {
      const kind = raw[0]
      const text = raw.slice(1)
      if (kind === ' ' || kind === '-') {
        if (pos >= src.length) {
          return fail('conflict', `块 ${hunk.oldStart} 引用的第 ${pos + 1} 行不存在。`)
        }
        if (src[pos] !== text) {
          return fail(
            'conflict',
            `第 ${pos + 1} 行上下文不匹配：期望「${text}」，实际「${src[pos]}」。`,
          )
        }
      }
      if (kind === ' ') {
        out.push(src[pos])
        pos += 1
      } else if (kind === '-') {
        pos += 1
        removed += 1
      } else if (kind === '+') {
        out.push(text)
        added += 1
      } else {
        return fail('parse', `无法识别的补丁行前缀：${kind}`)
      }
    }
    cursor = pos
  }

  while (cursor < src.length) {
    out.push(src[cursor])
    cursor += 1
  }

  return {
    ok: true,
    result: {
      path: file.path,
      content: joinContent(out, eol),
      added,
      removed,
      created: file.created,
    },
  }
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0
  let index = haystack.indexOf(needle)
  while (index >= 0) {
    count += 1
    index = haystack.indexOf(needle, index + needle.length)
  }
  return count
}

function countLines(text: string): number {
  if (text === '') return 0
  return text.split('\n').length
}

/** 结构化查找替换：依次应用，默认要求匹配唯一，可显式 all。 */
export function applyStructuredEdits(
  original: string,
  edits: readonly AgentPatchEdit[],
): PatchFileOutcome {
  if (!Array.isArray(edits) || edits.length === 0) {
    return fail('invalid', '没有提供任何替换块。')
  }
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  let text = original.replace(/\r\n/g, '\n')
  let added = 0
  let removed = 0

  for (let index = 0; index < edits.length; index += 1) {
    const edit = edits[index]
    if (!edit || typeof edit.search !== 'string' || typeof edit.replace !== 'string') {
      return fail('invalid', `第 ${index + 1} 处替换缺少 search / replace 字符串。`)
    }
    if (!edit.search) {
      return fail('invalid', `第 ${index + 1} 处替换的 search 为空。`)
    }
    const search = edit.search.replace(/\r\n/g, '\n')
    const replace = edit.replace.replace(/\r\n/g, '\n')
    if (search === replace) {
      return fail('invalid', `第 ${index + 1} 处替换的 search 与 replace 相同。`)
    }

    const occurrences = countOccurrences(text, search)
    if (occurrences === 0) {
      return fail(
        'not-found',
        `第 ${index + 1} 处替换未找到匹配内容：${search.slice(0, 80)}`,
      )
    }
    if (occurrences > 1 && !edit.all) {
      return fail(
        'ambiguous',
        `第 ${index + 1} 处替换匹配到 ${occurrences} 处，请提供更长的上下文，或设置 all: true。`,
      )
    }

    const times = edit.all ? occurrences : 1
    text = edit.all
      ? text.split(search).join(replace)
      : text.slice(0, text.indexOf(search)) +
        replace +
        text.slice(text.indexOf(search) + search.length)
    added += countLines(replace) * times
    removed += countLines(search) * times
  }

  return {
    ok: true,
    result: {
      path: '',
      content: eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text,
      added,
      removed,
      created: false,
    },
  }
}
