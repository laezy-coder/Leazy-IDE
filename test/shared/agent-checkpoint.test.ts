import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  AGENT_CHECKPOINT_MAX_FILE_BYTES,
  captureCheckpointFile,
  ensureAgentCheckpoint,
  listAgentCheckpoints,
  normalizeCheckpointRelPath,
  pruneAgentCheckpoints,
  readAgentCheckpoint,
  rollbackAgentCheckpoint,
} from '@shared/agent-checkpoint'

let baseDir: string
let workspace: string

beforeEach(async () => {
  baseDir = await fsp.mkdtemp(join(tmpdir(), 'leazy-checkpoint-'))
  workspace = join(baseDir, 'workspace')
  await fsp.mkdir(join(workspace, 'src'), { recursive: true })
})

afterEach(async () => {
  await fsp.rm(baseDir, { recursive: true, force: true })
})

describe('normalizeCheckpointRelPath', () => {
  it('accepts relative paths and rejects escapes', () => {
    expect(normalizeCheckpointRelPath('src/a.ts')).toBe('src/a.ts')
    expect(normalizeCheckpointRelPath('src\\a.ts')).toBe('src/a.ts')
    expect(normalizeCheckpointRelPath('../evil.ts')).toBeNull()
    expect(normalizeCheckpointRelPath('src/../../evil.ts')).toBeNull()
    expect(normalizeCheckpointRelPath('/abs.ts')).toBeNull()
    expect(normalizeCheckpointRelPath('C:/abs.ts')).toBeNull()
    expect(normalizeCheckpointRelPath('')).toBeNull()
  })
})

describe('agent checkpoints', () => {
  it('captures original bytes and rollback restores + deletes files', async () => {
    const runId = 'run_1'
    const ensured = await ensureAgentCheckpoint(join(baseDir, 'agent-checkpoints'), runId, workspace)
    expect(ensured.ok).toBe(true)

    const existingFile = join(workspace, 'src', 'app.ts')
    await fsp.writeFile(existingFile, 'original content', 'utf8')
    const original = await fsp.readFile(existingFile)

    const captured = await captureCheckpointFile(
      join(baseDir, 'agent-checkpoints'),
      runId,
      workspace,
      'src/app.ts',
      original,
    )
    expect(captured.ok).toBe(true)

    const createdFile = join(workspace, 'src', 'new.ts')
    const created = await captureCheckpointFile(
      join(baseDir, 'agent-checkpoints'),
      runId,
      workspace,
      'src/new.ts',
      null,
      12,
    )
    expect(created.ok).toBe(true)

    // 模拟 Agent 的写入。
    await fsp.writeFile(existingFile, 'changed content', 'utf8')
    await fsp.writeFile(createdFile, 'hello world', 'utf8')

    const rolledBack = await rollbackAgentCheckpoint(
      join(baseDir, 'agent-checkpoints'),
      runId,
      workspace,
    )
    expect(rolledBack.ok).toBe(true)
    if (!rolledBack.ok) return
    expect(rolledBack.report.restored).toContain('src/app.ts')
    expect(rolledBack.report.deleted).toContain('src/new.ts')
    expect(rolledBack.report.failed).toEqual([])
    expect(await fsp.readFile(existingFile, 'utf8')).toBe('original content')
    await expect(fsp.stat(createdFile)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('records each path only once per run', async () => {
    const runId = 'run_2'
    const dir = join(baseDir, 'agent-checkpoints')
    await ensureAgentCheckpoint(dir, runId, workspace)
    const first = await captureCheckpointFile(dir, runId, workspace, 'src/a.ts', null, 1)
    const second = await captureCheckpointFile(dir, runId, workspace, 'src/a.ts', Buffer.from('x'))
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    if (second.ok) expect(second.skipped).toBe(true)
    const manifest = await readAgentCheckpoint(dir, runId)
    expect(manifest?.files).toHaveLength(1)
  })

  it('rejects traversal and oversized files', async () => {
    const dir = join(baseDir, 'agent-checkpoints')
    const runId = 'run_3'
    await ensureAgentCheckpoint(dir, runId, workspace)
    const escape = await captureCheckpointFile(dir, runId, workspace, '../evil.ts', null, 1)
    expect(escape.ok).toBe(false)

    const tooBig = await captureCheckpointFile(
      dir,
      runId,
      workspace,
      'src/big.ts',
      Buffer.alloc(AGENT_CHECKPOINT_MAX_FILE_BYTES + 1),
    )
    expect(tooBig.ok).toBe(false)
  })

  it('refuses to roll back into unauthorized paths', async () => {
    const dir = join(baseDir, 'agent-checkpoints')
    const runId = 'run_4'
    await ensureAgentCheckpoint(dir, runId, workspace)
    await captureCheckpointFile(dir, runId, workspace, 'src/a.ts', Buffer.from('a'))

    const denied = await rollbackAgentCheckpoint(dir, runId, workspace, () => false)
    expect(denied.ok).toBe(true)
    if (!denied.ok) return
    expect(denied.report.restored).toEqual([])
    expect(denied.report.failed[0]?.message).toContain('未授权')
  })

  it('ignores malicious manifest entries outside the workspace', async () => {
    const dir = join(baseDir, 'agent-checkpoints')
    const runId = 'run_5'
    await ensureAgentCheckpoint(dir, runId, workspace)
    const manifestPath = join(dir, runId, 'manifest.json')
    const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8')) as {
      files: unknown[]
      totalBytes: number
    }
    manifest.files.push({
      path: '../outside.txt',
      existed: true,
      size: 1,
      stored: '',
      capturedAt: Date.now(),
    })
    await fsp.writeFile(manifestPath, JSON.stringify(manifest), 'utf8')

    const rolledBack = await rollbackAgentCheckpoint(dir, runId, workspace)
    expect(rolledBack.ok).toBe(true)
    if (!rolledBack.ok) return
    expect(rolledBack.report.failed[0]?.path).toBe('../outside.txt')
  })

  it('lists and prunes old runs', async () => {
    const dir = join(baseDir, 'agent-checkpoints')
    for (const runId of ['run_a', 'run_b', 'run_c']) {
      await ensureAgentCheckpoint(dir, runId, workspace)
      await new Promise((resolve) => setTimeout(resolve, 4))
    }
    const manifests = await listAgentCheckpoints(dir)
    expect(manifests).toHaveLength(3)
    await pruneAgentCheckpoints(dir, 1)
    expect(await listAgentCheckpoints(dir)).toHaveLength(1)
  })
})
