import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type {
  GitBranches,
  GitCommit,
  GitStatus,
  IpcResult,
} from '@shared/ipc.types'
import { fail, ok } from '@shared/errors'
import { parseStatusPorcelain } from '@shared/git-parse'
import { isPathAuthorized } from './workspace.service'

const execFileAsync = promisify(execFile)

const GIT_TIMEOUT = 15000
const MAX_BUFFER = 10 * 1024 * 1024

interface GitRunResult {
  stdout: string
  stderr: string
}

async function runGit(cwd: string, args: string[]): Promise<GitRunResult> {
  const result = await execFileAsync('git', args, {
    cwd,
    timeout: GIT_TIMEOUT,
    maxBuffer: MAX_BUFFER,
    windowsHide: true,
    encoding: 'utf8',
  })
  return { stdout: result.stdout, stderr: result.stderr }
}

function mapGitError(err: unknown, fallback: string): IpcResult<never> {
  const e = err as { message?: string; stderr?: string; code?: string | number }
  const text = `${e.stderr ?? ''} ${e.message ?? ''}`
  if (e.code === 'ENOENT' || text.includes('ENOENT')) {
    return fail('E_NOT_FOUND', '未找到 git 命令，请确认已安装 Git')
  }
  if (text.includes('not a git repository')) {
    return fail('E_NOT_FOUND', '当前目录不是 Git 仓库')
  }
  const detail = (e.stderr ?? e.message ?? '').trim()
  return fail('E_INTERNAL', detail || fallback)
}

function guardScope(cwd: string): IpcResult<never> | null {
  if (!cwd) return fail('E_PATH_OUT_OF_SCOPE', '未指定工作目录')
  if (!isPathAuthorized(cwd)) return fail('E_PATH_OUT_OF_SCOPE', '路径不在已授权的工作区内')
  return null
}

/** 读取仓库状态（分支、ahead/behind、变更文件）。 */
export async function status(input: { cwd: string }): Promise<IpcResult<GitStatus>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  try {
    const { stdout } = await runGit(input.cwd, ['status', '--porcelain=v1', '-b'])
    return ok(parseStatusPorcelain(stdout))
  } catch (err) {
    const e = err as { stderr?: string; message?: string }
    const text = `${e.stderr ?? ''} ${e.message ?? ''}`
    if (text.includes('not a git repository')) {
      return ok({ isRepo: false, branch: '', ahead: 0, behind: 0, files: [] })
    }
    return mapGitError(err, 'git status 失败')
  }
}

/** 最近提交历史。 */
export async function log(input: {
  cwd: string
  limit?: number
}): Promise<IpcResult<GitCommit[]>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  const limit = Math.max(1, Math.min(input.limit ?? 20, 100))
  try {
    const { stdout } = await runGit(input.cwd, [
      'log',
      `-n${limit}`,
      '--pretty=format:%H%x09%h%x09%an%x09%ad%x09%s',
      '--date=short',
    ])
    const commits: GitCommit[] = stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, shortHash, author, date, ...rest] = line.split('\t')
        return { hash, shortHash, author, date, message: rest.join('\t') }
      })
    return ok(commits)
  } catch (err) {
    return mapGitError(err, 'git log 失败')
  }
}

/** 查看单个文件或整仓的 diff。 */
export async function diff(input: {
  cwd: string
  path?: string
  staged?: boolean
}): Promise<IpcResult<string>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  try {
    const args = ['diff', '--no-color']
    if (input.staged) args.push('--cached')
    if (input.path) args.push('--', input.path)
    const { stdout } = await runGit(input.cwd, args)
    return ok(stdout)
  } catch (err) {
    return mapGitError(err, 'git diff 失败')
  }
}

/** 暂存文件。 */
export async function stage(input: {
  cwd: string
  paths: string[]
}): Promise<IpcResult<void>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  if (input.paths.length === 0) return fail('E_INTERNAL', '未选择文件')
  try {
    await runGit(input.cwd, ['add', '--', ...input.paths])
    return ok(undefined)
  } catch (err) {
    return mapGitError(err, '暂存失败')
  }
}

/** 取消暂存文件。 */
export async function unstage(input: {
  cwd: string
  paths: string[]
}): Promise<IpcResult<void>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  if (input.paths.length === 0) return fail('E_INTERNAL', '未选择文件')
  try {
    try {
      await runGit(input.cwd, ['reset', 'HEAD', '--', ...input.paths])
    } catch {
      await runGit(input.cwd, ['rm', '--cached', '-r', '--', ...input.paths])
    }
    return ok(undefined)
  } catch (err) {
    return mapGitError(err, '取消暂存失败')
  }
}

/** 提交暂存区。 */
export async function commit(input: {
  cwd: string
  message: string
}): Promise<IpcResult<void>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  const message = input.message.trim()
  if (!message) return fail('E_INTERNAL', '提交信息不能为空')
  try {
    await runGit(input.cwd, ['commit', '-m', message])
    return ok(undefined)
  } catch (err) {
    return mapGitError(err, '提交失败')
  }
}

/** 列出本地分支。 */
export async function branches(input: { cwd: string }): Promise<IpcResult<GitBranches>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  try {
    const { stdout } = await runGit(input.cwd, ['branch', '--format=%(refname:short)'])
    const all = stdout.split('\n').map((s) => s.trim()).filter(Boolean)
    const currentRes = await runGit(input.cwd, ['branch', '--show-current'])
    return ok({ current: currentRes.stdout.trim(), all })
  } catch (err) {
    return mapGitError(err, '读取分支失败')
  }
}

/** 切换分支。 */
export async function checkout(input: {
  cwd: string
  branch: string
}): Promise<IpcResult<void>> {
  const guard = guardScope(input.cwd)
  if (guard) return guard
  const branch = input.branch.trim()
  if (!branch) return fail('E_INTERNAL', '分支名不能为空')
  try {
    await runGit(input.cwd, ['checkout', branch])
    return ok(undefined)
  } catch (err) {
    return mapGitError(err, '切换分支失败')
  }
}