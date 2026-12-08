import { execSync } from 'node:child_process'
import { app } from 'electron'
import { m } from './i18n'

const REG_KEY_FILE = 'HKCR\\*\\shell\\LeazyIDE'
const REG_KEY_DIR = 'HKCR\\Directory\\shell\\LeazyIDE'
const REG_KEY_BG = 'HKCR\\Directory\\Background\\shell\\LeazyIDE'

function getExePath(): string {
  if (app.isPackaged) return app.getPath('exe')
  return process.execPath
}

function regAdd(key: string, value: string, data: string): void {
  execSync(`reg add "${key}" /ve /d "${data}" /f`, { stdio: 'ignore' })
  execSync(`reg add "${key}\\command" /ve /d "${value}" /f`, { stdio: 'ignore' })
}

export function registerShellMenu(): void {
  if (process.platform !== 'win32') return
  if (isShellMenuRegistered()) return
  const exe = getExePath().replace(/"/g, '\\"')
  const label = m('mainProcess.openWithLeazy')

  regAdd(REG_KEY_FILE, `"${exe}" --open "%1"`, label)
  regAdd(REG_KEY_DIR, `"${exe}" --open "%1"`, label)
  regAdd(REG_KEY_BG, `"${exe}" --open "%V"`, label)
}

function isShellMenuRegistered(): boolean {
  if (process.platform !== 'win32') return false
  try {
    execSync(`reg query "${REG_KEY_FILE}"`, { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}
