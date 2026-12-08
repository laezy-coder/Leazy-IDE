/**
 * 内置代码片段（snippets）。纯数据 + 纯函数，便于测试与在 monaco-config 中注册。
 */

import type { MessageKey } from '@/i18n/types'

interface MonacoSnippet {
  label: string
  detail: string
  documentationKey: MessageKey
  insertText: string
  languages: string[]
}

const JS_TS = ['javascript', 'typescript', 'javascriptreact', 'typescriptreact']

export const MONACO_SNIPPETS: MonacoSnippet[] = [
  {
    label: 'log',
    detail: 'console.log',
    documentationKey: 'editor.snippetLog',
    insertText: 'console.log(${1:value})',
    languages: JS_TS,
  },
  {
    label: 'fn',
    detail: 'function',
    documentationKey: 'editor.snippetFunction',
    insertText: 'function ${1:name}(${2:args}) {\n\t$0\n}',
    languages: JS_TS,
  },
  {
    label: 'afn',
    detail: 'arrow function',
    documentationKey: 'editor.snippetArrow',
    insertText: 'const ${1:name} = (${2:args}) => {\n\t$0\n}',
    languages: JS_TS,
  },
  {
    label: 'if',
    detail: 'if statement',
    documentationKey: 'editor.snippetIf',
    insertText: 'if (${1:condition}) {\n\t$0\n}',
    languages: JS_TS,
  },
  {
    label: 'for',
    detail: 'for loop',
    documentationKey: 'editor.snippetFor',
    insertText: 'for (let ${1:i} = 0; ${1:i} < ${2:length}; ${1:i}++) {\n\t$0\n}',
    languages: JS_TS,
  },
  {
    label: 'try',
    detail: 'try/catch',
    documentationKey: 'editor.snippetTry',
    insertText: 'try {\n\t$0\n} catch (err) {\n\tconsole.error(err)\n}',
    languages: JS_TS,
  },
  {
    label: 'imp',
    detail: 'import',
    documentationKey: 'editor.snippetImport',
    insertText: "import { ${1:name} } from '${2:module}'",
    languages: JS_TS,
  },
  {
    label: 'exp',
    detail: 'export default',
    documentationKey: 'editor.snippetExport',
    insertText: 'export default ${1:function} ${2:name}() {\n\t$0\n}',
    languages: JS_TS,
  },
  {
    label: 'useState',
    detail: 'React useState',
    documentationKey: 'editor.snippetUseState',
    insertText: 'const [${1:state}, set${2:State}] = useState<${3:type}>(${4:initial})',
    languages: ['javascriptreact', 'typescriptreact'],
  },
  {
    label: 'useEffect',
    detail: 'React useEffect',
    documentationKey: 'editor.snippetUseEffect',
    insertText: 'useEffect(() => {\n\t$0\n}, [${1:deps}])',
    languages: ['javascriptreact', 'typescriptreact'],
  },
  {
    label: 'def',
    detail: 'def',
    documentationKey: 'editor.snippetPyFunction',
    insertText: 'def ${1:name}(${2:args}):\n\t$0',
    languages: ['python'],
  },
  {
    label: 'ifmain',
    detail: '__main__',
    documentationKey: 'editor.snippetMain',
    insertText: "if __name__ == '__main__':\n\t$0",
    languages: ['python'],
  },
  {
    label: 'func',
    detail: 'func',
    documentationKey: 'editor.snippetGoFunction',
    insertText: 'func ${1:name}(${2:args}) ${3:error} {\n\t$0\n}',
    languages: ['go'],
  },
  {
    label: 'fn',
    detail: 'fn',
    documentationKey: 'editor.snippetRustFunction',
    insertText: 'fn ${1:name}(${2:args}) {\n\t$0\n}',
    languages: ['rust'],
  },
]

/** 按语言过滤可用片段。 */
export function snippetsForLanguage(languageId: string): MonacoSnippet[] {
  return MONACO_SNIPPETS.filter((s) => s.languages.includes(languageId))
}

/**
 * 从当前行前缀中提取 import/require 的路径片段，用于文件路径补全。
 * 例如 `import x from './src/ut` → `./src/ut`；非路径上下文返回 null。
 */
export function extractPathFragment(linePrefix: string): string | null {
  const quoteMatch = linePrefix.match(/['"`]([^'"`]*)$/)
  if (!quoteMatch) return null
  const fragment = quoteMatch[1]
  if (!/^(\.{0,2}\/|[a-zA-Z0-9_@-]*)/.test(fragment)) return null
  return fragment
}

/** 过滤工作区相对路径：按片段匹配并最多返回 limit 条。 */
export function matchWorkspacePaths(files: string[], fragment: string, limit = 20): string[] {
  const normalized = fragment.replace(/\\/g, '/').toLowerCase()
  const result: string[] = []
  for (const file of files) {
    const path = file.replace(/\\/g, '/')
    if (normalized && !path.toLowerCase().includes(normalized)) continue
    result.push(path)
    if (result.length >= limit) break
  }
  return result
}
