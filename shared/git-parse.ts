import type { GitFileChange, GitStatus } from './ipc.types'

/**
 * 解析 `git status --porcelain=v1 -b` 输出为结构化状态。
 * 纯函数，便于单元测试与复用。
 */
export function parseStatusPorcelain(stdout: string): GitStatus {
  const lines = stdout.split('\n').filter((line) => line.length > 0)
  let branch = ''
  let ahead = 0
  let behind = 0
  const files: GitFileChange[] = []

  for (const line of lines) {
    if (line.startsWith('## ')) {
      const head = line.slice(3).trim()
      branch = head.split('...')[0].trim()
      const bracket = head.match(/\[(.+)\]/)
      if (bracket) {
        const a = bracket[1].match(/ahead (\d+)/)
        const b = bracket[1].match(/behind (\d+)/)
        if (a) ahead = Number(a[1])
        if (b) behind = Number(b[1])
      }
      continue
    }
    const indexStatus = line[0] ?? ' '
    const workStatus = line[1] ?? ' '
    let path = line.slice(3)
    const arrow = path.indexOf(' -> ')
    if (arrow !== -1) path = path.slice(arrow + 4)
    files.push({
      path,
      indexStatus,
      workStatus,
      staged: indexStatus !== ' ' && indexStatus !== '?',
    })
  }

  return { isRepo: true, branch, ahead, behind, files }
}