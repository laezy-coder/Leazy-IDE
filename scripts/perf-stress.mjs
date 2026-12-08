// 压力测试：生成临时 fixture（大工作区 / 超大文本 / 超大 JSON / 长会话），
// 用真实主进程服务测量耗时与内存。fixture 放在系统临时目录，不进入仓库。
// 用法：
//   node scripts/perf-stress.mjs [--files=10000] [--file-mb=60] [--turns=500] [--keep]

import { spawn } from 'node:child_process'
import { createWriteStream, promises as fsp, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import os from 'node:os'
import { once } from 'node:events'

const root = process.cwd()
const args = process.argv.slice(2)
const getArg = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const fileCount = Math.max(100, Number(getArg('files', '10000')))
const fileMB = Math.max(1, Number(getArg('file-mb', '60')))
const turnsPerThread = Math.max(10, Number(getArg('turns', '500')))
const keep = args.includes('--keep')
const electronExe = resolve(root, 'node_modules/electron/dist/electron.exe')

if (!existsSync(electronExe)) {
  console.error(`[stress] 找不到 Electron：${electronExe}`)
  process.exit(1)
}

const MB = 1024 * 1024
const round = (value) => Math.round(value * 10) / 10
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const tempRoot = join(os.tmpdir(), `leazy-perf-stress-${process.pid}`)
const workspaceRoot = join(tempRoot, 'workspace')
const resultsDir = join(root, 'perf-results')
await fsp.mkdir(workspaceRoot, { recursive: true })
await fsp.mkdir(resultsDir, { recursive: true })

function runElectron(env, timeoutMs = 180_000) {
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
      stderr += '\n[stress] run timeout, killing electron'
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

async function generateWorkspace(dir, count) {
  const topDirs = 50
  const subDirs = 10
  const perSub = Math.ceil(count / (topDirs * subDirs))
  const filler = 'const value = "lorem ipsum dolor sit amet"; // padding for fixture\n'
  const fileBody = filler.repeat(4)
  let written = 0
  const tasks = []
  for (let a = 0; a < topDirs && written < count; a += 1) {
    const top = join(dir, `pkg${String(a).padStart(2, '0')}`)
    for (let b = 0; b < subDirs && written < count; b += 1) {
      const sub = join(top, `mod${String(b).padStart(2, '0')}`)
      for (let c = 0; c < perSub && written < count; c += 1) {
        const file = join(sub, `file${String(c).padStart(3, '0')}.ts`)
        const needle = written % 10 === 0 ? 'const needle = "needle";\n' : ''
        tasks.push({ file, content: needle + fileBody })
        written += 1
      }
    }
  }
  // 分批创建目录并写入，避免同时打开过多句柄。
  const batchSize = 200
  for (let i = 0; i < tasks.length; i += batchSize) {
    const batch = tasks.slice(i, i + batchSize)
    await Promise.all(
      batch.map(async (task) => {
        await fsp.mkdir(join(task.file, '..'), { recursive: true })
        await fsp.writeFile(task.file, task.content, 'utf8')
      }),
    )
  }
  return tasks.length
}

async function writeChunked(path, totalBytes, makeChunk) {
  const stream = createWriteStream(path, { encoding: 'utf8' })
  let written = 0
  while (written < totalBytes) {
    const chunk = makeChunk(written)
    written += Buffer.byteLength(chunk)
    if (!stream.write(chunk)) await once(stream, 'drain')
  }
  stream.end()
  await once(stream, 'close')
  return written
}

async function generateHugeText(path, mb) {
  const target = mb * MB
  const line = 'lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.\n'
  let index = 0
  return writeChunked(path, target, () => {
    index += 1
    const needle = index % 5000 === 0 ? 'needle\n' : ''
    return needle + line.repeat(1000)
  })
}

async function generateHugeJson(path, mb) {
  const target = mb * MB
  const stream = createWriteStream(path, { encoding: 'utf8' })
  const payload = 'x'.repeat(120)
  let id = 0
  let written = 1
  stream.write('[')
  while (written < target) {
    const chunk = []
    for (let i = 0; i < 1000; i += 1) {
      const record = `${id === 0 ? '' : ','}{"id":${id},"name":"item-${id}","needle":${id % 1000 === 0},"payload":"${payload}"}`
      chunk.push(record)
      id += 1
    }
    const text = chunk.join('')
    written += Buffer.byteLength(text)
    if (!stream.write(text)) await once(stream, 'drain')
  }
  stream.write(']')
  stream.end()
  await once(stream, 'close')
  return { bytes: written, records: id }
}

async function generateSession(path, threads, turns) {
  const model = []
  for (let t = 0; t < threads; t += 1) {
    const list = []
    for (let i = 0; i < turns; i += 1) {
      const role = i % 2 === 0 ? 'user' : 'assistant'
      list.push({
        id: `t${t}-${i}`,
        role,
        content: `${role === 'user' ? '问题' : '回答'} ${i}: ${'这是一段用于压力测试的会话内容。'.repeat(4)}`,
      })
    }
    model.push({
      id: `thread-${t}`,
      title: `压力会话 ${t}`,
      workspaceId: null,
      workspacePath: workspaceRoot,
      workspaceName: 'perf-workspace',
      mode: 'chat',
      turns: list,
      updatedAt: Date.now() - t * 1000,
    })
  }
  const raw = JSON.stringify(model)
  await fsp.writeFile(path, raw, 'utf8')
  return { threads, turns: threads * turns, bytes: Buffer.byteLength(raw) }
}

console.log(`[stress] 生成 fixture（${fileCount} 文件 / ${fileMB}MB 文本与 JSON / ${turnsPerThread} 轮会话）…`)
const generatedFiles = await generateWorkspace(workspaceRoot, fileCount)
const hugeText = join(tempRoot, 'huge.txt')
const hugeJson = join(tempRoot, 'huge.json')
const sessionFile = join(tempRoot, 'session.json')
const hugeTextBytes = await generateHugeText(hugeText, fileMB)
const hugeJsonInfo = await generateHugeJson(hugeJson, fileMB)
const sessionInfo = await generateSession(sessionFile, 20, turnsPerThread)
const fixture = { workspace: workspaceRoot, hugeText, hugeJson, sessionFile, pattern: 'needle' }
const fixturePath = join(tempRoot, 'fixture.json')
await fsp.writeFile(fixturePath, JSON.stringify(fixture, null, 2))

const serviceOut = join(tempRoot, 'stress-service.json')
const windowOut = join(tempRoot, 'stress-window.json')

console.log('[stress] 运行主进程服务压力测试…')
const serviceExec = await runElectron({
  LEAZY_PERF: '1',
  LEAZY_PERF_STRESS: fixturePath,
  LEAZY_PERF_OUT: serviceOut,
  LEAZY_PERF_USER_DATA: join(tempRoot, 'userdata-service'),
}, 240_000)

console.log('[stress] 运行大工作区窗口基线（启动 + 打开后内存）…')
const windowExec = await runElectron({
  LEAZY_PERF: '1',
  LEAZY_PERF_WORKSPACE: workspaceRoot,
  LEAZY_PERF_OUT: windowOut,
  LEAZY_PERF_USER_DATA: join(tempRoot, 'userdata-window'),
  LEAZY_PERF_SETTLE_MS: '6000',
}, 180_000)

const readJson = async (path) => {
  try {
    return JSON.parse(await fsp.readFile(path, 'utf8'))
  } catch {
    return null
  }
}
const service = await readJson(serviceOut)
const windowResult = await readJson(windowOut)

if (!service) {
  console.error('[stress] 主进程压力测试没有产出结果。')
  console.error(serviceExec.stderr.trim().split('\n').slice(-12).join('\n'))
  process.exit(1)
}

const summary = {
  generatedAt: new Date().toISOString(),
  fixture: {
    files: generatedFiles,
    hugeTextBytes,
    hugeJson: hugeJsonInfo,
    session: sessionInfo,
    root: tempRoot,
  },
  service,
  window: windowResult,
}
await fsp.writeFile(join(resultsDir, `stress-${stamp}.json`), `${JSON.stringify(summary, null, 2)}\n`)
await fsp.writeFile(join(resultsDir, 'stress-latest.json'), `${JSON.stringify(summary, null, 2)}\n`)

console.log('\n=== Leazy IDE 压力测试 ===')
console.log(`fixture：${generatedFiles} 文件 / ${round(hugeTextBytes / MB)}MB 文本 / ${round(hugeJsonInfo.bytes / MB)}MB JSON / ${sessionInfo.threads}×${turnsPerThread} 轮会话`)
for (const step of service.steps ?? []) {
  const details = step.details ?? {}
  const memory = step.memory ?? {}
  const peak = memory.peak ? `，峰值 RSS ${memory.peak.rssMB}MB / heap ${memory.peak.heapUsedMB}MB` : ''
  console.log(`\n[${step.name}] ${step.elapsedMs}ms${peak}`)
  if (details.files !== undefined) {
    console.log(`  目录 ${details.directories}，文件 ${details.files}，${round(details.bytes / MB)}MB`)
  }
  if (details.engine !== undefined) {
    console.log(`  engine=${details.engine}，扫描 ${details.scanned}，命中 ${details.items}`)
  }
  if (details.contentLength !== undefined) {
    console.log(`  文件 ${round(details.size / MB)}MB，截断=${details.truncated}，读取字符 ${details.contentLength}`)
  }
  if (details.records !== undefined) {
    console.log(`  ${round(details.bytes / MB)}MB，记录 ${details.records}`)
  }
  if (details.turns !== undefined) {
    console.log(`  ${round(details.bytes / MB)}MB，线程 ${details.threads}，消息 ${details.turns}`)
  }
  if (details.error) console.log(`  错误：${details.error}`)
}

if (windowResult) {
  const marks = windowResult.startup ?? {}
  const memory = windowResult.memory ?? []
  const idle = memory.find((item) => item.label === 'idle')
  const after = memory.find((item) => item.label === 'after-workspace-open')
  console.log('\n大工作区窗口')
  console.log(`  ready-to-show ${marks['window-ready-to-show']?.uptimeMs ?? '—'}ms，renderer-ready ${marks['renderer-ready']?.uptimeMs ?? '—'}ms`)
  if (idle) console.log(`  空闲：主进程 RSS ${idle.main.rssMB}MB`)
  if (after) console.log(`  打开后：主进程 RSS ${after.main.rssMB}MB，渲染进程工作集 ${(after.processes ?? []).filter((p) => p.type === 'Tab' || p.type === 'Renderer').map((p) => p.workingSetMB).join('/') || '—'}MB`)
} else {
  console.log('\n大工作区窗口运行未产出结果。')
  console.log(windowExec.stderr.trim().split('\n').slice(-8).join('\n'))
}

if (!keep) {
  try {
    await fsp.rm(tempRoot, { recursive: true, force: true })
  } catch {
    // Windows 上文件被占用时留待系统清理
  }
} else {
  console.log(`\nfixture 保留在：${tempRoot}`)
}
console.log(`\n原始结果：${join(resultsDir, 'stress-latest.json')}`)
