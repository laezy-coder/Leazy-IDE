import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import net from 'node:net'

const root = process.cwd()
const npmCmd = 'C:\\Program Files\\nodejs\\npm.cmd'
const electronExe = resolve('node_modules/electron/dist/electron.exe')

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
env.PATH = 'C:\\Program Files\\nodejs;' + (env.PATH || '')

console.log('[dev] starting next dev...')
const nextProc = spawn(npmCmd, ['run', 'dev:next'], {
  cwd: root,
  stdio: 'inherit',
  env,
  shell: true,
})

let electronStarted = false
let retryCount = 0

function waitForPortAndStartElectron() {

  const sock = net.connect(3000, '127.0.0.1')
  sock.on('connect', () => {
    sock.destroy()
    if (electronStarted) return
    electronStarted = true
    console.log('[dev] port 3000 ready, building electron...')
    const build = spawn('node', ['scripts/build-electron.mjs'], {
      cwd: root,
      stdio: 'inherit',
      env,
    })
    build.on('exit', (code) => {
      if (code !== 0) { console.error('[dev] build failed'); return }
      console.log('[dev] starting electron...')
      const electronEnv = { ...env, LEAZY_DEV: '1' }
      const electronProc = spawn(electronExe, [root], {
        cwd: root,
        stdio: 'inherit',
        env: electronEnv,
      })
      electronProc.on('exit', (c) => {
        console.log(`[dev] electron exited ${c}`)
        nextProc.kill()
        process.exit(c ?? 0)
      })
    })
  })
  sock.on('error', () => {
    retryCount++
    if (retryCount > 60) { console.error('[dev] timeout waiting for port 3000'); process.exit(1) }
    setTimeout(waitForPortAndStartElectron, 500)
  })
}

waitForPortAndStartElectron()

nextProc.on('exit', (code) => {
  console.log(`[dev] next exited ${code}`)
  process.exit(code ?? 0)
})