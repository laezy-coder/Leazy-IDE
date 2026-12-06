import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const exe = resolve('node_modules/electron/dist/electron.exe')
const root = process.cwd()

const env = { ...process.env, LEAZY_SMOKE: '1', ELECTRON_ENABLE_LOGGING: '1' }
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(exe, [root], {
  stdio: 'inherit',
  env,
})

child.on('exit', (code, signal) => {
  console.log(`[smoke-run] exit code=${code} signal=${signal}`)
})