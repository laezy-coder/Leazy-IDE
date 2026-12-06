import { describe, expect, it } from 'vitest'
import {
  extractPathFragment,
  matchWorkspacePaths,
  MONACO_SNIPPETS,
  snippetsForLanguage,
} from '@/lib/monaco-snippets'

describe('snippets 数据', () => {
  it('标签唯一且包含占位符', () => {
    const labels = MONACO_SNIPPETS.map((s) => `${s.label}:${s.languages.join(',')}`)
    expect(new Set(labels).size).toBe(labels.length)
    for (const snippet of MONACO_SNIPPETS) {
      expect(snippet.insertText.length).toBeGreaterThan(0)
      expect(/\$0|\$\{1:/.test(snippet.insertText)).toBe(true)
      expect(snippet.languages.length).toBeGreaterThan(0)
    }
  })

  it('按语言过滤', () => {
    const ts = snippetsForLanguage('typescript')
    expect(ts.some((s) => s.label === 'log')).toBe(true)
    expect(ts.some((s) => s.label === 'def')).toBe(false)

    const py = snippetsForLanguage('python')
    expect(py.map((s) => s.label)).toEqual(['def', 'ifmain'])

    expect(snippetsForLanguage('plaintext')).toEqual([])
  })
})

describe('路径补全辅助', () => {
  it('提取引号内的路径片段', () => {
    expect(extractPathFragment("import x from './src/ut")).toBe('./src/ut')
    expect(extractPathFragment('import x from "@/lib/ma')).toBe('@/lib/ma')
    expect(extractPathFragment('const y = 1')).toBeNull()
  })

  it('按片段过滤工作区路径并限制数量', () => {
    const files = ['src/lib/a.ts', 'src/lib/b.ts', 'src/app/page.tsx', 'README.md']
    expect(matchWorkspacePaths(files, 'src/lib')).toEqual(['src/lib/a.ts', 'src/lib/b.ts'])
    expect(matchWorkspacePaths(files, '')).toHaveLength(4)
    expect(matchWorkspacePaths(files, '', 2)).toHaveLength(2)
    expect(matchWorkspacePaths(files, 'APP/PAGE')).toEqual(['src/app/page.tsx'])
  })
})