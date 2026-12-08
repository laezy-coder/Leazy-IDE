import { describe, expect, it } from 'vitest'
import { isValidFileName, suggestFileName } from '@/lib/ai-file'

describe('AI 文件命名', () => {
  it('从回复中提取保存的文件名', () => {
    expect(suggestFileName('把代码保存为 `laezy.html`，双击打开。', 'html')).toBe('laezy.html')
    expect(suggestFileName('文件名：src/data.json', null)).toBe('data.json')
    expect(suggestFileName('Save as "server.ts" and run it.', 'ts')).toBe('server.ts')
  })

  it('提取不到时按语言给默认名', () => {
    expect(suggestFileName('这是一份页面。', 'html')).toBe('index.html')
    expect(suggestFileName('示例', 'tsx')).toBe('App.tsx')
    expect(suggestFileName('示例', null)).toBe('snippet.txt')
  })

  it('拒绝路径与非法文件名', () => {
    expect(isValidFileName('laezy.html')).toBe(true)
    expect(isValidFileName('src/app.ts')).toBe(false)
    expect(isValidFileName('..\\secret.txt')).toBe(false)
    expect(isValidFileName('a:b.txt')).toBe(false)
    expect(isValidFileName('CON')).toBe(false)
    expect(isValidFileName('trailing.')).toBe(false)
    expect(isValidFileName('')).toBe(false)
  })
})
