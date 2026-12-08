// 端到端验证诊断导出：启动一次 Electron，写入一条带假密钥的日志，
// 导出真实 zip，然后检查清单、日志与脱敏结果。
// 用法：node scripts/verify-diagnostics.mjs

import { spawn } from 'node:child_process'
import { promises as fsp, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import os from 'node:os'

const root = process.cwd()
const electronExe = resolve(root, 'node_modules/electron/dist/electron.exe')
if (!existsSync(electronExe)) {
  console.error(`[diagnostics] 找不到 Electron：${electronExe}`)
  process.exit(1)
}

const fakeSecret = 'sk-test-LEAKCANARY-0123456789abcdef'
const resultsDir = join(root, 'perf-results')
const outZip = join(resultsDir, 'diagnostics-sample.zip')
const tempRoot = join(os.tmpdir(), `leazy-diag-${process.pid}`)
await fsp.mkdir(resultsDir, { recursive: true })
await fsp.mkdir(join(tempRoot, 'userdata'), { recursive: true })

const env = {
  ...process.env,
  LEAZY_PERF: '1',
  LEAZY_PERF_OUT: join(tempRoot, 'result.json'),
  LEAZY_PERF_USER_DATA: join(tempRoot, 'userdata'),
  LEAZY_PERF_SETTLE_MS: '1500',
  LEAZY_PERF_DIAGNOSTICS_OUT: outZip,
  LEAZY_PERF_FAKE_SECRET: fakeSecret,
}
delete env.ELECTRON_RUN_AS_NODE

const exitCode = await new Promise((resolvePromise) => {
  const child = spawn(electronExe, [root], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let stderr = ''
  child.stderr.on('data', (chunk) => (stderr += chunk.toString()))
  const timer = setTimeout(() => child.kill(), 60_000)
  child.on('exit', (code) => {
    clearTimeout(timer)
    if (code !== 0) console.error(stderr.split('\n').slice(-8).join('\n'))
    resolvePromise(code)
  })
  child.on('error', (err) => {
    clearTimeout(timer)
    console.error(err)
    resolvePromise(-1)
  })
})

function readZip(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  let eocd = -1
  for (let i = buffer.byteLength - 22; i >= 0; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('EOCD not found')
  const count = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  const entries = new Map()
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('bad central header')
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const name = new TextDecoder().decode(buffer.subarray(offset + 46, offset + 46 + nameLength))
    if (method !== 0) throw new Error(`unsupported compression for ${name}`)
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const data = buffer.subarray(dataStart, dataStart + compressedSize)
    entries.set(name, new TextDecoder().decode(data))
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

const failures = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
}

if (exitCode === 0 && existsSync(outZip)) {
  const zipBuffer = await fsp.readFile(outZip)
  const entries = readZip(zipBuffer)
  const names = [...entries.keys()]
  console.log(`[diagnostics] zip 条目：${names.join(', ')}（${zipBuffer.length} bytes）`)

  check(names.includes('manifest.json'), '缺少 manifest.json')
  check(names.includes('README.txt'), '缺少 README.txt')
  check(names.includes('logs/main.log'), '缺少 logs/main.log')

  const manifest = JSON.parse(entries.get('manifest.json') ?? '{}')
  check(manifest.schemaVersion === 1, 'manifest.schemaVersion 应为 1')
  check(typeof manifest.workspaces?.count === 'number', 'manifest 缺少 workspaces.count')
  check(Array.isArray(manifest.logs) && manifest.logs.length > 0, 'manifest 缺少日志清单')
  check(Boolean(manifest.startup?.summary), 'manifest 缺少启动指标')
  check(Boolean(manifest.privacy), 'manifest 缺少隐私说明')
  check(manifest.privacy.includes('不会自动上传'), '隐私说明应明确不上传')

  const logText = entries.get('logs/main.log') ?? ''
  check(logText.includes('perf.redactionCheck'), '日志中没有脱敏检查记录')
  check(logText.includes('[REDACTED]'), '日志中没有脱敏标记')

  for (const [name, text] of entries) {
    check(!text.includes(fakeSecret), `${name} 泄露了假密钥`)
    check(!text.includes('LEAKCANARY'), `${name} 泄露了假密钥片段`)
  }

  const result = JSON.parse(await fsp.readFile(join(tempRoot, 'result.json'), 'utf8'))
  check(Boolean(result.diagnostics?.path), '基线结果未记录诊断导出')
  console.log(`[diagnostics] 启动指标：${JSON.stringify(result.startup?.['renderer-ready']?.uptimeMs ?? null)}ms`)
} else {
  failures.push(`Electron 运行失败（exit=${exitCode}）或未生成诊断包`)
}

await fsp.rm(tempRoot, { recursive: true, force: true }).catch(() => undefined)

if (failures.length > 0) {
  console.error('\n[diagnostics] FAIL')
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}
console.log('\n[diagnostics] PASS：诊断包清单完整，假密钥未出现在任何条目中。')
console.log(`[diagnostics] 示例路径：${outZip}`)
