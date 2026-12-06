import { describe, expect, it } from 'vitest'
import { parseStatusPorcelain } from '@shared/git-parse'

describe('parseStatusPorcelain', () => {
  it('解析干净工作区与分支名', () => {
    const status = parseStatusPorcelain('## main...origin/main\n')
    expect(status.isRepo).toBe(true)
    expect(status.branch).toBe('main')
    expect(status.ahead).toBe(0)
    expect(status.behind).toBe(0)
    expect(status.files).toEqual([])
  })

  it('解析 ahead / behind 计数', () => {
    const status = parseStatusPorcelain('## dev...origin/dev [ahead 3, behind 2]\n')
    expect(status.branch).toBe('dev')
    expect(status.ahead).toBe(3)
    expect(status.behind).toBe(2)
  })

  it('区分暂存与未暂存文件', () => {
    const status = parseStatusPorcelain(
      ['## main', ' M unstaged.ts', 'M  staged.ts', 'MM both.ts', '?? new.ts', 'A  added.ts'].join('\n'),
    )
    expect(status.files).toHaveLength(5)
    expect(status.files.find((f) => f.path === 'unstaged.ts')).toMatchObject({
      indexStatus: ' ',
      workStatus: 'M',
      staged: false,
    })
    expect(status.files.find((f) => f.path === 'staged.ts')).toMatchObject({
      indexStatus: 'M',
      workStatus: ' ',
      staged: true,
    })
    expect(status.files.find((f) => f.path === 'both.ts')).toMatchObject({
      indexStatus: 'M',
      workStatus: 'M',
      staged: true,
    })
    expect(status.files.find((f) => f.path === 'new.ts')).toMatchObject({
      indexStatus: '?',
      workStatus: '?',
      staged: false,
    })
    expect(status.files.find((f) => f.path === 'added.ts')?.staged).toBe(true)
  })

  it('重命名只保留新路径', () => {
    const status = parseStatusPorcelain('## main\nR  old/name.ts -> new/name.ts\n')
    expect(status.files).toHaveLength(1)
    expect(status.files[0].path).toBe('new/name.ts')
    expect(status.files[0].staged).toBe(true)
  })

  it('忽略空行且保留顺序', () => {
    const status = parseStatusPorcelain('## main\n\n M a.ts\n\n M b.ts\n')
    expect(status.files.map((f) => f.path)).toEqual(['a.ts', 'b.ts'])
  })

  it('无分支行时不崩溃', () => {
    const status = parseStatusPorcelain('?? orphan.ts\n')
    expect(status.branch).toBe('')
    expect(status.files).toHaveLength(1)
  })
})