import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { BrowserWindow } from 'electron'
import { EV } from '@shared/channels'
import type { IpcResult } from '@shared/ipc.types'
import { fail, ok } from '@shared/errors'
import { isPathAuthorized } from './workspace.service'
import { m } from '../i18n'

interface TerminalSession {
  id: string
  proc: ChildProcessWithoutNullStreams
  cwd: string
  /** 拥有该终端的窗口，窗口关闭时一并结束，避免遗留 shell 进程。 */
  ownerWebContentsId: number
}

const sessions = new Map<string, TerminalSession>()
let nextSeq = 1

function shellCommand(): { command: string; args: string[] } {
  if (process.platform === 'win32') {
    // /Q 关闭 cmd 对管道输入的整行回显，/K 先切到 UTF-8，均不产生启动横幅。
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/Q', '/K', 'chcp 65001>nul'],
    }
  }
  return { command: process.env.SHELL || '/bin/bash', args: ['-i'] }
}

function sendToWindow(
  getWindow: () => BrowserWindow | null,
  channel: string,
  payload: unknown,
): void {
  const win = getWindow()
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

/** 新建终端会话：spawn 一个系统 shell，输出通过事件流式下发。 */
export function createTerminal(
  getWindow: () => BrowserWindow | null,
  input: { cwd: string },
): IpcResult<{ sessionId: string }> {
  if (!input.cwd || !isPathAuthorized(input.cwd)) {
    return fail('E_PATH_OUT_OF_SCOPE', m('mainProcess.pathUnauthorized'))
  }
  try {
    const { command, args } = shellCommand()
    const proc = spawn(command, args, {
      cwd: input.cwd,
      env: { ...process.env, TERM: 'xterm-256color' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const id = `term-${nextSeq++}`
    const ownerWebContentsId = getWindow()?.webContents.id ?? -1
    sessions.set(id, { id, proc, cwd: input.cwd, ownerWebContentsId })

    const send = (data: string) =>
      sendToWindow(getWindow, EV.terminalData, { sessionId: id, data })

    proc.stdout.on('data', (chunk: Buffer) => send(chunk.toString('utf8')))
    proc.stderr.on('data', (chunk: Buffer) => send(chunk.toString('utf8')))
    proc.on('error', (err) => send(`\r\n[terminal] ${err.message}\r\n`))
    proc.on('exit', (code) => {
      sessions.delete(id)
      sendToWindow(getWindow, EV.terminalExit, { sessionId: id, code })
    })

    return ok({ sessionId: id })
  } catch (err) {
    return fail('E_INTERNAL', err instanceof Error ? err.message : String(err))
  }
}

/** 向终端写入输入。 */
export function writeTerminal(input: { sessionId: string; data: string }): IpcResult<void> {
  const session = sessions.get(input.sessionId)
  if (!session) return fail('E_NOT_FOUND', m('mainProcess.terminalSessionGone'))
  try {
    // xterm 的回车是裸 \r；管道启动的 cmd/bash 需要完整换行才能执行。
    const data =
      process.platform === 'win32'
        ? input.data.replace(/\r(?!\n)/g, '\r\n')
        : input.data.replace(/\r\n?/g, '\n')
    session.proc.stdin.write(data)
    return ok(undefined)
  } catch (err) {
    return fail('E_INTERNAL', err instanceof Error ? err.message : String(err))
  }
}

/** 结束终端会话。 */
export function disposeTerminal(input: { sessionId: string }): IpcResult<void> {
  const session = sessions.get(input.sessionId)
  if (session) {
    session.proc.kill()
    sessions.delete(input.sessionId)
  }
  return ok(undefined)
}

export function disposeAllTerminals(): void {
  for (const session of sessions.values()) session.proc.kill()
  sessions.clear()
}

/** 窗口关闭时结束它创建的终端会话。 */
export function disposeTerminalsFor(webContentsId: number): void {
  for (const [id, session] of sessions) {
    if (session.ownerWebContentsId !== webContentsId) continue
    session.proc.kill()
    sessions.delete(id)
  }
}