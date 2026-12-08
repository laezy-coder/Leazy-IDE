import { app, net } from 'electron'
import { execFile as execFileCallback, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { IpcResult } from '@shared/ipc.types'
import { fail, failFromError, ok } from '@shared/errors'
import { m } from '../i18n'

const execFile = promisify(execFileCallback)

const CLI_VERSION = '1.1.0.27'
const CLI_URL = `https://www.voidtools.com/ES-${CLI_VERSION}.zip`
const CLI_ZIP_SHA256 = 'c8502d7c54a90340f3a1fdf6ca46783e3d548b6791f532ef98172d640a7b6449'
const CLI_EXE_SHA256 = '5101b3a6d9542de378e077f4b8c66c4e608d3bff088092427749b65fbb18b342'

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

/** Leazy 自己安装的 es.exe 位置（用户目录，无需写 Program Files）。 */
export function installedEverythingCliPath(): string {
  return join(app.getPath('userData'), 'tools', 'es.exe')
}

async function isTrustedCli(path: string): Promise<boolean> {
  try {
    const data = await fsp.readFile(path)
    return sha256(data) === CLI_EXE_SHA256
  } catch {
    return false
  }
}

async function findFile(root: string, name: string, depth: number): Promise<string | null> {
  if (depth < 0) return null
  let entries: import('node:fs').Dirent[]
  try {
    entries = await fsp.readdir(root, { withFileTypes: true })
  } catch {
    return null
  }
  for (const entry of entries) {
    const fullPath = join(root, entry.name)
    if (entry.isFile() && entry.name.toLowerCase() === name.toLowerCase()) return fullPath
    if (entry.isDirectory()) {
      const found = await findFile(fullPath, name, depth - 1)
      if (found) return found
    }
  }
  return null
}

function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** 下载 Everything 官方命令行工具 es.exe（一次性，约 500 KB）。 */
export async function installEverythingCli(): Promise<IpcResult<string>> {
  if (process.platform !== 'win32') {
    return fail('E_INTERNAL', m('mainProcess.everythingWindowsOnly'))
  }

  const target = installedEverythingCliPath()
  if (await isTrustedCli(target)) return ok(target)

  const workDir = await fsp.mkdtemp(join(tmpdir(), 'leazy-es-'))
  try {
    const response = await net.fetch(CLI_URL, { redirect: 'follow' })
    if (!response.ok) {
      return fail('E_INTERNAL', m('mainProcess.downloadEsFailed', { status: response.status }))
    }
    const zip = Buffer.from(await response.arrayBuffer())
    if (sha256(zip) !== CLI_ZIP_SHA256) {
      return fail('E_INTERNAL', m('mainProcess.packageChecksumFailed'))
    }

    const zipPath = join(workDir, `ES-${CLI_VERSION}.zip`)
    const extractDir = join(workDir, 'extract')
    await fsp.writeFile(zipPath, zip)
    await fsp.mkdir(extractDir, { recursive: true })
    await execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `Expand-Archive -LiteralPath ${psQuote(zipPath)} -DestinationPath ${psQuote(extractDir)} -Force`,
      ],
      { windowsHide: true, timeout: 60000 },
    )

    const extracted = await findFile(extractDir, 'es.exe', 3)
    if (!extracted) {
      return fail('E_INTERNAL', m('mainProcess.esMissingInPackage'))
    }
    if (!(await isTrustedCli(extracted))) {
      return fail('E_INTERNAL', m('mainProcess.esChecksumFailed'))
    }

    await fsp.mkdir(dirname(target), { recursive: true })
    await fsp.copyFile(extracted, target)
    return ok(target)
  } catch (err) {
    return failFromError(err, m('mainProcess.installEsFailed'))
  } finally {
    void fsp.rm(workDir, { recursive: true, force: true }).catch(() => {})
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await fsp.access(path)
    return true
  } catch {
    return false
  }
}

/** 启动用户选择的 Everything（最小化），让 es.exe 可以连接 IPC。 */
export async function startEverything(configuredPath?: string): Promise<IpcResult<void>> {
  if (process.platform !== 'win32') {
    return fail('E_INTERNAL', m('mainProcess.everythingWindowsOnly'))
  }

  const candidates: string[] = []
  if (configuredPath) {
    if (basename(configuredPath).toLowerCase() === 'es.exe') {
      candidates.push(join(dirname(configuredPath), 'Everything.exe'))
    } else {
      candidates.push(configuredPath)
    }
  }
  candidates.push(
    'C:\\Program Files\\Everything\\Everything.exe',
    'C:\\Program Files (x86)\\Everything\\Everything.exe',
    process.env.LOCALAPPDATA
      ? join(process.env.LOCALAPPDATA, 'Programs', 'Everything', 'Everything.exe')
      : '',
  )

  for (const candidate of candidates.filter(Boolean)) {
    if (!(await exists(candidate))) continue
    try {
      const child = spawn(candidate, ['-minimized'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
      child.on('error', () => {})
      child.unref()
      return ok(undefined)
    } catch {
      // 继续尝试下一个位置
    }
  }

  return fail('E_NOT_FOUND', m('mainProcess.everythingExeMissing'))
}
