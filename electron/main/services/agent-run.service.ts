// Agent 运行状态持久化：消息、步骤与检查点引用。
// 存在 settings key 中，应用重启后仍可列出未完成的运行并执行回滚/重试。

import type {
  AgentRunRecord,
  AgentRunStatus,
  AiAgentStep,
  AiChatMessage,
  IpcResult,
} from '@shared/ipc.types'
import { ok } from '@shared/errors'
import * as persistence from './persistence.service'

const RUNS_KEY = 'agent.runs.v1'
const MAX_RUNS = 30
const MAX_MESSAGES = 24
const MAX_MESSAGE_CHARS = 6_000
const MAX_STEPS = 60
const MAX_STEP_TEXT = 4_000

/** 当前进程内仍在运行的 runId；用于区分“真的还在跑”和上次进程遗留的 running。 */
const activeRunIds = new Set<string>()
let writeQueue: Promise<unknown> = Promise.resolve()

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn)
  writeQueue = next.catch(() => undefined)
  return next
}

function clampText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.length > max ? value.slice(0, max) : value
}

function normalizeWorkspaceKey(path: string | null | undefined): string {
  return (path ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

function normalizeMessage(value: unknown): AiChatMessage | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<AiChatMessage>
  if (raw.role !== 'user' && raw.role !== 'assistant') return null
  if (typeof raw.content !== 'string') return null
  return { role: raw.role, content: clampText(raw.content, MAX_MESSAGE_CHARS) }
}

function normalizeStep(value: unknown): AiAgentStep | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<AiAgentStep>
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.tool !== 'string' || !raw.tool) return null
  if (typeof raw.title !== 'string' || !raw.title) return null
  const status =
    raw.status === 'running' ||
    raw.status === 'awaiting-approval' ||
    raw.status === 'done' ||
    raw.status === 'error' ||
    raw.status === 'denied'
      ? raw.status
      : 'error'
  const step: AiAgentStep = { id: raw.id, tool: raw.tool, title: raw.title, status }
  if (typeof raw.detail === 'string') step.detail = clampText(raw.detail, MAX_STEP_TEXT)
  if (typeof raw.preview === 'string') step.preview = clampText(raw.preview, MAX_STEP_TEXT)
  if (typeof raw.output === 'string') step.output = clampText(raw.output, MAX_STEP_TEXT)
  if (raw.autoApproved === true) step.autoApproved = true
  if (raw.autoApproveEligible === true) step.autoApproveEligible = true
  if (Array.isArray(raw.files)) {
    step.files = raw.files.filter((item): item is string => typeof item === 'string').slice(0, 20)
  }
  if (
    raw.patchStats &&
    typeof raw.patchStats.added === 'number' &&
    typeof raw.patchStats.removed === 'number'
  ) {
    step.patchStats = { added: raw.patchStats.added, removed: raw.patchStats.removed }
  }
  return step
}

function normalizeRun(value: unknown): AgentRunRecord | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<AgentRunRecord>
  if (typeof raw.runId !== 'string' || !raw.runId) return null
  if (typeof raw.workspacePath !== 'string' || !raw.workspacePath) return null
  const status: AgentRunStatus =
    raw.status === 'running' ||
    raw.status === 'completed' ||
    raw.status === 'stopped' ||
    raw.status === 'failed' ||
    raw.status === 'interrupted'
      ? raw.status
      : 'failed'
  return {
    runId: raw.runId,
    workspacePath: raw.workspacePath,
    title: typeof raw.title === 'string' ? clampText(raw.title, 120) : '',
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    status,
    messages: Array.isArray(raw.messages)
      ? raw.messages
          .map(normalizeMessage)
          .filter((item): item is AiChatMessage => item !== null)
          .slice(-MAX_MESSAGES)
      : [],
    steps: Array.isArray(raw.steps)
      ? raw.steps
          .map(normalizeStep)
          .filter((item): item is AiAgentStep => item !== null)
          .slice(-MAX_STEPS)
      : [],
    hasCheckpoint: raw.hasCheckpoint === true,
    ...(typeof raw.checkpointRunId === 'string'
      ? { checkpointRunId: raw.checkpointRunId }
      : {}),
    ...(typeof raw.rolledBackAt === 'number' ? { rolledBackAt: raw.rolledBackAt } : {}),
    ...(typeof raw.error === 'string' ? { error: clampText(raw.error, 1_000) } : {}),
  }
}

async function loadRuns(): Promise<AgentRunRecord[]> {
  const res = await persistence.getSetting(RUNS_KEY)
  if (!res.ok || !res.data) return []
  try {
    const parsed: unknown = JSON.parse(res.data)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(normalizeRun)
      .filter((run): run is AgentRunRecord => run !== null)
      .slice(0, MAX_RUNS)
  } catch {
    return []
  }
}

async function saveRuns(runs: AgentRunRecord[]): Promise<void> {
  await persistence.setSetting(RUNS_KEY, JSON.stringify(runs.slice(0, MAX_RUNS)))
}

export interface BeginRunInput {
  runId: string
  workspacePath: string
  messages: AiChatMessage[]
  hasCheckpoint: boolean
}

export async function beginRun(input: BeginRunInput): Promise<IpcResult<void>> {
  activeRunIds.add(input.runId)
  return enqueue(async () => {
    const runs = await loadRuns()
    const messages = input.messages
      .map(normalizeMessage)
      .filter((item): item is AiChatMessage => item !== null)
      .slice(-MAX_MESSAGES)
    const lastUser = [...messages].reverse().find((item) => item.role === 'user')
    const record: AgentRunRecord = {
      runId: input.runId,
      workspacePath: input.workspacePath,
      title: lastUser ? clampText(lastUser.content.replace(/\s+/g, ' ').trim(), 80) : '',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      status: 'running',
      messages,
      steps: [],
      hasCheckpoint: input.hasCheckpoint,
      ...(input.hasCheckpoint ? { checkpointRunId: input.runId } : {}),
    }
    const next = [record, ...runs.filter((run) => run.runId !== input.runId)]
    await saveRuns(next)
    return ok(undefined)
  })
}

export async function recordStep(runId: string, step: AiAgentStep): Promise<void> {
  if (!activeRunIds.has(runId)) return
  await enqueue(async () => {
    const runs = await loadRuns()
    const index = runs.findIndex((run) => run.runId === runId)
    if (index < 0) return
    const run = runs[index]
    const normalized = normalizeStep(step)
    if (!normalized) return
    const steps = [...run.steps]
    const existing = steps.findIndex((item) => item.id === normalized.id)
    if (existing >= 0) steps[existing] = normalized
    else steps.push(normalized)
    runs[index] = {
      ...run,
      steps: steps.slice(-MAX_STEPS),
      updatedAt: Date.now(),
    }
    await saveRuns(runs)
  })
}

export async function finishRun(
  runId: string,
  status: Exclude<AgentRunStatus, 'running' | 'interrupted'>,
  finalText?: string,
  error?: string,
): Promise<void> {
  activeRunIds.delete(runId)
  await enqueue(async () => {
    const runs = await loadRuns()
    const index = runs.findIndex((run) => run.runId === runId)
    if (index < 0) return
    const run = runs[index]
    const messages = [...run.messages]
    const text = clampText(finalText, MAX_MESSAGE_CHARS).trim()
    if (text) {
      const last = messages[messages.length - 1]
      if (!last || last.role !== 'assistant' || last.content !== text) {
        messages.push({ role: 'assistant', content: text })
      }
    }
    runs[index] = {
      ...run,
      status,
      updatedAt: Date.now(),
      messages: messages.slice(-MAX_MESSAGES),
      ...(error ? { error: clampText(error, 1_000) } : {}),
    }
    await saveRuns(runs)
  })
}

export async function listRuns(workspacePath?: string | null): Promise<IpcResult<AgentRunRecord[]>> {
  return enqueue(async () => {
    const runs = await loadRuns()
    let changed = false
    const next = runs.map((run) => {
      // 上一个进程遗留的 running：标记为中断，但仍允许查看和回滚。
      if (run.status === 'running' && !activeRunIds.has(run.runId)) {
        changed = true
        return { ...run, status: 'interrupted' as const, updatedAt: Date.now() }
      }
      return run
    })
    if (changed) await saveRuns(next)
    const key = workspacePath ? normalizeWorkspaceKey(workspacePath) : null
    const filtered = key
      ? next.filter((run) => normalizeWorkspaceKey(run.workspacePath) === key)
      : next
    return ok([...filtered].sort((a, b) => b.updatedAt - a.updatedAt))
  })
}

export async function getRun(runId: string): Promise<AgentRunRecord | null> {
  if (typeof runId !== 'string' || !runId) return null
  const runs = await loadRuns()
  return runs.find((run) => run.runId === runId) ?? null
}

/** 回滚成功后把运行标记为完成，避免继续出现在“未完成运行”列表。 */
export async function markRunRolledBack(runId: string): Promise<void> {
  await enqueue(async () => {
    const runs = await loadRuns()
    const index = runs.findIndex((run) => run.runId === runId)
    if (index < 0) return
    runs[index] = {
      ...runs[index],
      status: 'completed',
      rolledBackAt: Date.now(),
      updatedAt: Date.now(),
    }
    await saveRuns(runs)
  })
}
