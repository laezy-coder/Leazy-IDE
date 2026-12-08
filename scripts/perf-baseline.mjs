// 冷启动与内存基线：可重复执行 `npm run perf:baseline`。
// 用法：
//   node scripts/perf-baseline.mjs [--runs=3] [--workspace=<path>] [--no-sizes]
// 前置：已执行 `npm run build`（至少生成 out/ 与 dist-electron/）。
// 结果写入 perf-results/baseline-latest.json，并打印到控制台。

import { spawn } from 'node:child_process'
import { promises as fsp } from 'node:fs'
import { existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import os from 'node:os'

const root = process.cwd()
const args = process.argv.slice(2)
const getArg = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const runs = Math.max(1, Number(getArg('runs', '3')))
const workspaceArg = getArg('workspace', '')
const skipSizes = args.includes('--no-sizes')
const electronExe = resolve(root, 'node_modules/electron/dist/electron.exe')

if (!existsSync(electronExe)) {
  console.error(`[perf] 找不到 Electron：${electronExe}\n请先执行 npm install`)
  process.exit(1)
}
if (!existsSync(join(root, 'out/index.html')) || !existsSync(join(root, 'dist-electron/main/index.js'))) {
  console.error('[perf] 缺少 out/ 或 dist-electron/，请先执行 npm run build')
  process.exit(1)
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const resultsDir = join(root, 'perf-results')
await fsp.mkdir(resultsDir, { recursive: true })
const tempRoot = join(os.tmpdir(), `leazy-perf-baseline-${process.pid}`)
await fsp.mkdir(tempRoot, { recursive: true })

function runElectron(env, timeoutMs = 90_000) {
  return new Promise((resolvePromise) => {
    const child = spawn(electronExe, [root], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk) => (stdout += chunk.toString()))
    child.stderr?.on('data', (chunk) => (stderr += chunk.toString()))
    const timer = setTimeout(() => {
      stderr += '\n[perf] run timeout, killing electron'
      child.kill()
    }, timeoutMs)
    child.on('exit', (code, signal) => {
      clearTimeout(timer)
      resolvePromise({ code, signal, stdout, stderr })
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      resolvePromise({ code: -1, signal: null, stdout, stderr: `${stderr}\n${err.stack ?? err}` })
    })
  })
}

async function dirSize(dir) {
  let bytes = 0
  let files = 0
  const stack = [dir]
  while (stack.length > 0) {
    const current = stack.pop()
    let entries
    try {
      entries = await fsp.readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.isFile()) {
        try {
          const st = await fsp.stat(full)
          bytes += st.size
          files += 1
        } catch {
          // 忽略 transient 文件
        }
      }
    }
  }
  return { bytes, files }
}

async function fileSize(path) {
  try {
    const st = await fsp.stat(path)
    return st.size
  } catch {
    return null
  }
}

const MB = 1024 * 1024
const round = (value) => Math.round(value * 10) / 10
const median = (values) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

async function collectSizes() {
  const out = await dirSize(join(root, 'out'))
  const dist = await dirSize(join(root, 'dist-electron'))
  const unpacked = await dirSize(join(root, 'release/win-unpacked')).catch(() => ({ bytes: 0, files: 0 }))
  const asar = await fileSize(join(root, 'release/win-unpacked/resources/app.asar'))
  let installer = null
  try {
    const entries = await fsp.readdir(join(root, 'release'))
    const setup = entries.filter((name) => /Setup.*\.exe$/i.test(name)).sort().pop()
    if (setup) installer = await fileSize(join(root, 'release', setup))
  } catch {
    // release 尚未构建
  }
  return {
    rendererOutMB: round(out.bytes / MB),
    rendererOutFiles: out.files,
    electronMainMB: round(dist.bytes / MB),
    electronMainFiles: dist.files,
    electronBuilderUnpackedMB: round(unpacked.bytes / MB),
    electronBuilderUnpackedFiles: unpacked.files,
    appAsarMB: asar === null ? null : round(asar / MB),
    installerMB: installer === null ? null : round(installer / MB),
  }
}

const runsData = []
for (let i = 0; i < runs; i += 1) {
  const userData = join(tempRoot, `userdata-${i}`)
  await fsp.mkdir(userData, { recursive: true })
  const outPath = join(tempRoot, `baseline-${i}.json`)
  const env = {
    LEAZY_PERF: '1',
    LEAZY_PERF_OUT: outPath,
    LEAZY_PERF_USER_DATA: userData,
    LEAZY_PERF_SETTLE_MS: '3000',
    ELECTRON_DISABLE_GPU: '1',
  }
  delete env.ELECTRON_RUN_AS_NODE
  if (workspaceArg) env.LEAZY_PERF_WORKSPACE = resolve(workspaceArg)

  process.stdout.write(`[perf] run ${i + 1}/${runs} ... `)
  const exec = await runElectron(env)
  let data = null
  try {
    data = JSON.parse(await fsp.readFile(outPath, 'utf8'))
  } catch {
    console.log('no result')
  }
  if (data) {
    runsData.push(data)
    const marks = data.startup ?? {}
    console.log(
      `ok  app=${marks['app-ready']?.uptimeMs ?? '?'}ms ready=${marks['window-ready-to-show']?.uptimeMs ?? '?'}ms renderer=${marks['renderer-ready']?.uptimeMs ?? '?'}ms`,
    )
  } else {
    console.log(`failed (exit=${exec.code})`)
    const tail = exec.stderr.trim().split('\n').slice(-8).join('\n')
    if (tail) console.log(tail)
  }
}

if (runsData.length === 0) {
  console.error('[perf] 没有拿到任何基线结果。请检查 Electron 是否能正常启动。')
  process.exit(1)
}

const marksOf = (name) =>
  runsData
    .map((item) => item.startup?.[name]?.uptimeMs)
    .filter((value) => typeof value === 'number')

const memorySamplesOf = (label) => {
  const samples = []
  for (const run of runsData) {
    const sample = (run.memory ?? []).find((item) => item.label === label)
    if (sample) samples.push(sample)
  }
  return samples
}

const idle = memorySamplesOf('idle')
const afterWorkspace = memorySamplesOf('after-workspace-open')
const rendererProcesses = (samples) => {
  const values = []
  for (const sample of samples) {
    for (const proc of sample.processes ?? []) {
      if (proc.type === 'Tab' || proc.type === 'Renderer') values.push(proc.workingSetMB)
    }
  }
  return values
}

const summary = {
  generatedAt: new Date().toISOString(),
  environment: runsData[0].environment,
  runs: runsData.length,
  workspace: workspaceArg ? resolve(workspaceArg) : null,
  startupMs: {
    appReady: median(marksOf('app-ready')),
    windowReadyToShow: median(marksOf('window-ready-to-show')),
    windowDidFinishLoad: median(marksOf('window-did-finish-load')),
    rendererReady: median(marksOf('renderer-ready')),
  },
  memoryMB: {
    mainRssIdle: median(idle.map((sample) => sample.main.rssMB)),
    rendererWorkingSetIdle: median(rendererProcesses(idle)),
    mainRssAfterWorkspace: median(afterWorkspace.map((sample) => sample.main.rssMB)),
    rendererWorkingSetAfterWorkspace: median(rendererProcesses(afterWorkspace)),
  },
  packages: skipSizes ? null : await collectSizes(),
  raw: runsData,
}

await fsp.writeFile(join(resultsDir, `baseline-${stamp}.json`), `${JSON.stringify(summary, null, 2)}\n`)
await fsp.writeFile(join(resultsDir, 'baseline-latest.json'), `${JSON.stringify(summary, null, 2)}\n`)
await fsp.rm(tempRoot, { recursive: true, force: true }).catch(() => undefined)

console.log('\n=== Leazy IDE 性能基线 ===')
console.log(`环境：${summary.environment.platform} ${summary.environment.osRelease} / ${summary.environment.cpu} × ${summary.environment.cpuCount}`)
console.log(`Electron ${summary.environment.electron} / Node ${summary.environment.node} / 应用 ${summary.environment.appVersion}`)
console.log(`样本：${summary.runs} 次冷启动`)
console.log('\n启动耗时（中位数，ms）')
console.log(`  app-ready            ${summary.startupMs.appReady ?? '—'}`)
console.log(`  主窗口 ready-to-show ${summary.startupMs.windowReadyToShow ?? '—'}`)
console.log(`  渲染完成可交互       ${summary.startupMs.rendererReady ?? '—'}`)
console.log('\n空闲内存（中位数，MB）')
console.log(`  主进程 RSS           ${summary.memoryMB.mainRssIdle ?? '—'}`)
console.log(`  渲染进程工作集       ${summary.memoryMB.rendererWorkingSetIdle ?? '—'}`)
if (summary.workspace) {
  console.log(`\n打开工作区后（${summary.workspace}）`)
  console.log(`  主进程 RSS           ${summary.memoryMB.mainRssAfterWorkspace ?? '—'}`)
  console.log(`  渲染进程工作集       ${summary.memoryMB.rendererWorkingSetAfterWorkspace ?? '—'}`)
}
if (summary.packages) {
  console.log('\n包体')
  console.log(`  out/（renderer）     ${summary.packages.rendererOutMB} MB / ${summary.packages.rendererOutFiles} 文件`)
  console.log(`  dist-electron/       ${summary.packages.electronMainMB} MB`)
  console.log(`  electron-builder     ${summary.packages.electronBuilderUnpackedMB} MB（未压缩目录）`)
  console.log(`  app.asar             ${summary.packages.appAsarMB ?? '—'} MB`)
  console.log(`  安装包               ${summary.packages.installerMB ?? '—'} MB`)
}
console.log(`\n原始结果：${join(resultsDir, 'baseline-latest.json')}`)
