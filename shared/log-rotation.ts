// 按大小轮转的日志策略（纯函数，便于单测）。
//
// 命名约定：`main.log` 为当前文件，`main.1.log` 为最近一次轮转，
// 数字越大越旧；`maxFiles` 含当前文件，因此备份数 = maxFiles - 1。
// 例：maxFiles=5、maxBytes=5MB 时，磁盘上最多 5 个文件、共 25MB。

export interface RotationOptions {
  maxBytes: number
  /** 含当前文件在内的总文件数，至少为 1。 */
  maxFiles: number
}

export type RotationStep =
  | { op: 'remove'; path: string }
  | { op: 'rename'; from: string; to: string }

export function backupPath(logPath: string, index: number): string {
  const dot = logPath.lastIndexOf('.')
  if (dot <= 0) return `${logPath}.${index}`
  return `${logPath.slice(0, dot)}.${index}${logPath.slice(dot)}`
}

export function shouldRotate(
  currentBytes: number,
  incomingBytes: number,
  maxBytes: number,
): boolean {
  if (currentBytes <= 0) return false
  if (maxBytes <= 0) return true
  return currentBytes + Math.max(0, incomingBytes) > maxBytes
}

/**
 * 生成轮转步骤：先删最旧备份，再从大到小改名，最后把当前文件改名为 .1。
 * 顺序保证不会覆盖尚未搬走的备份。
 */
export function planRotation(
  logPath: string,
  currentBytes: number,
  incomingBytes: number,
  options: RotationOptions,
): RotationStep[] {
  if (!shouldRotate(currentBytes, incomingBytes, options.maxBytes)) return []
  const backups = Math.max(0, Math.floor(options.maxFiles) - 1)
  if (backups === 0) return [{ op: 'remove', path: logPath }]

  const steps: RotationStep[] = [{ op: 'remove', path: backupPath(logPath, backups) }]
  for (let i = backups - 1; i >= 1; i -= 1) {
    steps.push({
      op: 'rename',
      from: backupPath(logPath, i),
      to: backupPath(logPath, i + 1),
    })
  }
  steps.push({ op: 'rename', from: logPath, to: backupPath(logPath, 1) })
  return steps
}
