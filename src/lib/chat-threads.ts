import type { AiAgentStep, AiChatMode } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'

export interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  /** Agent 模式下的工具步骤。 */
  steps?: AiAgentStep[]
  /** 发起该回复的请求标识，用于审批和判断是否仍在运行。 */
  requestId?: string
}

export interface ChatThread {
  id: string
  title: string
  workspaceId: string | null
  workspacePath: string | null
  workspaceName: string | null
  /** 会话模式，默认 chat。 */
  mode?: AiChatMode
  turns: ChatTurn[]
  updatedAt: number
}

const STORAGE_KEY = 'ai.threads.v1'
const CHANNEL_NAME = 'leazy-ai-threads'
const MAX_THREADS = 100

let channel: BroadcastChannel | null = null

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME)
  return channel
}

export function makeChatId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function deriveThreadTitle(text: string, fallback = ''): string {
  const first = text.replace(/\s+/g, ' ').trim()
  if (!first) return fallback
  return first.length > 24 ? `${first.slice(0, 24)}…` : first
}

export function normalizeWorkspacePath(path: string | null | undefined): string | null {
  if (!path) return null
  return path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

export function isSameWorkspace(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeWorkspacePath(a)
  const right = normalizeWorkspacePath(b)
  return left === right
}

export function threadsForWorkspace(
  threads: ChatThread[],
  workspacePath: string | null | undefined,
): ChatThread[] {
  return threads
    .filter((thread) => isSameWorkspace(thread.workspacePath, workspacePath))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

function normalizeStep(value: unknown): AiAgentStep | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<AiAgentStep>
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.tool !== 'string' || !raw.tool) return null
  if (typeof raw.title !== 'string' || !raw.title) return null
  const status = raw.status
  if (
    status !== 'running' &&
    status !== 'awaiting-approval' &&
    status !== 'done' &&
    status !== 'error' &&
    status !== 'denied'
  ) {
    return null
  }
  const step: AiAgentStep = {
    id: raw.id,
    tool: raw.tool,
    title: raw.title,
    status,
  }
  if (typeof raw.detail === 'string') step.detail = raw.detail
  if (typeof raw.preview === 'string') step.preview = raw.preview
  if (typeof raw.output === 'string') step.output = raw.output
  if (typeof raw.approvalId === 'string') step.approvalId = raw.approvalId
  if (raw.autoApproved === true) step.autoApproved = true
  if (raw.autoApproveEligible === true) step.autoApproveEligible = true
  if (Array.isArray(raw.files)) {
    const files = raw.files.filter((item): item is string => typeof item === 'string')
    if (files.length > 0) step.files = files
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

function normalizeTurn(value: unknown): ChatTurn | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<ChatTurn>
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (raw.role !== 'user' && raw.role !== 'assistant') return null
  if (typeof raw.content !== 'string') return null
  const turn: ChatTurn = { id: raw.id, role: raw.role, content: raw.content }
  if (Array.isArray(raw.steps)) {
    const steps = raw.steps
      .map(normalizeStep)
      .filter((step): step is AiAgentStep => step !== null)
    if (steps.length > 0) turn.steps = steps
  }
  if (typeof raw.requestId === 'string' && raw.requestId) turn.requestId = raw.requestId
  return turn
}

function normalizeThread(value: unknown): ChatThread | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<ChatThread>
  if (typeof raw.id !== 'string' || !raw.id) return null
  const turns = Array.isArray(raw.turns)
    ? raw.turns
        .map(normalizeTurn)
        .filter((turn): turn is ChatTurn => turn !== null)
    : []
  return {
    id: raw.id,
    title: typeof raw.title === 'string' && raw.title ? raw.title : '',
    workspaceId: typeof raw.workspaceId === 'string' ? raw.workspaceId : null,
    workspacePath: typeof raw.workspacePath === 'string' ? raw.workspacePath : null,
    workspaceName: typeof raw.workspaceName === 'string' ? raw.workspaceName : null,
    mode: raw.mode === 'agent' ? 'agent' : 'chat',
    turns,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  }
}

export async function loadChatThreads(): Promise<ChatThread[]> {
  const leazy = getLeazy()
  if (!leazy) return []
  const res = await leazy.settings.get({ key: STORAGE_KEY })
  if (!res.ok || !res.data) return []
  try {
    const parsed: unknown = JSON.parse(res.data)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(normalizeThread)
      .filter((thread): thread is ChatThread => thread !== null)
      .slice(0, MAX_THREADS)
  } catch {
    return []
  }
}

export async function saveChatThreads(threads: ChatThread[]): Promise<void> {
  const leazy = getLeazy()
  if (!leazy) return
  const res = await leazy.settings.set({
    key: STORAGE_KEY,
    value: JSON.stringify(threads.slice(0, MAX_THREADS)),
  })
  if (res.ok) getChannel()?.postMessage('changed')
}

/** 其他窗口写入会话后通知本窗口重新加载；返回取消订阅函数。 */
export function subscribeChatThreads(callback: () => void): () => void {
  const bus = getChannel()
  if (!bus) return () => {}
  const handler = (): void => callback()
  bus.addEventListener('message', handler)
  return () => bus.removeEventListener('message', handler)
}
