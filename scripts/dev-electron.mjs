import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const exe = resolve('node_modules/electron/dist/electron.exe')
const root = process.cwd()
const isDev = process.argv.includes('--dev')

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
if (isDev) env.LEAZY_DEV = '1'

const child = spawn(exe, [root], { stdio: 'inherit', env })

child.on('exit', (code) => {
  process.exit(code ?? 0)
})