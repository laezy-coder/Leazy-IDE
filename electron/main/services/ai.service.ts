import type { WebContents } from 'electron'
import { EV } from '@shared/channels'
import { fail, failFromError, ok } from '@shared/errors'
import {
  buildContextPrompt,
  clampContextItems,
  MAX_CONTEXT_ITEM_CHARS,
  MAX_CONTEXT_ITEMS,
} from '@shared/ai-context'
import type {
  AiAgentApprovalInput,
  AiChatContextItem,
  AiChatErrorEvent,
  AiChatInput,
  AiChatMessage,
  AiChatMode,
  ApiProvider,
  IpcResult,
} from '@shared/ipc.types'
import { getApiKey } from './secret.service'
import { isPathAuthorized } from './workspace.service'
import { m } from '../i18n'
import {
  cancelApprovals,
  resolveApproval,
  runAgent,
} from './ai-agent.service'
import { finishRun } from './agent-run.service'

const MAX_MESSAGES = 60
const MAX_MESSAGE_CHARS = 120_000
const MAX_TOTAL_CHARS = 400_000
const MAX_REQUEST_ID = 128
const MAX_TOKENS = 16_000

const DEFAULT_MODELS: Record<ApiProvider, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-4o-mini',
  custom: 'gpt-4o-mini',
}

const SYSTEM_PROMPT = [
  '你是 Laezy，Leazy IDE 内置的 AI 助手。',
  '你帮助用户理解代码、排查错误、编写和重构代码，也可以回答一般性问题。',
  '回答使用与用户相同的语言。先给结论，再给必要的步骤。',
  '代码块使用 Markdown 围栏并标注语言。保持简洁、准确，不要编造 API 或文件内容。',
].join('\n')

const INLINE_SYSTEM_PROMPT = [
  '你是代码编辑引擎，不是聊天助手。',
  '只输出替换后的完整代码，不要解释、不要寒暄、不要使用 Markdown 代码围栏。',
  '严格保持用户原有缩进与换行风格；除非用户要求，不要改动无关代码。',
].join('\n')

const AGENT_SYSTEM_PROMPT = [
  '你正在以 Agent 模式工作，可以使用工具读取、搜索和修改工作区文件，并在用户确认后运行命令。',
  '先了解现有代码再修改，不要臆测文件内容。',
  '工具路径使用相对工作区根目录的路径。',
  '只改少数几行时优先使用 apply_patch（结构化 edits 或 unified diff），不要整文件覆盖。',
  '修改文件或执行命令通常需要用户确认；用户可能已配置自动批准白名单，但危险命令始终需要确认。被拒绝时不要重复同样的操作，换一种方式或询问用户。',
  '完成任务后用与用户相同的语言简要总结改动、涉及的文件和验证结果。',
].join('\n')

interface ChatSecret {
  provider: ApiProvider
  baseUrl: string | null
  model: string | null
  key: string
}

interface ActiveRequest {
  controller: AbortController
  sender: WebContents
}

interface ProviderRequest {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

const active = new Map<string, ActiveRequest>()

function keyFor(sender: WebContents, requestId: string): string {
  return `${sender.id}:${requestId}`
}

function send<T>(sender: WebContents, channel: string, payload: T): void {
  if (sender.isDestroyed()) return
  sender.send(channel, payload)
}

function validateContext(raw: unknown): { context: AiChatContextItem[] } | { error: string } {
  if (raw === undefined || raw === null) return { context: [] }
  if (!Array.isArray(raw)) return { error: m('mainProcess.invalidContext') }
  if (raw.length > MAX_CONTEXT_ITEMS) return { error: m('mainProcess.tooManyContextFiles') }
  const context: AiChatContextItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return { error: m('mainProcess.invalidContext') }
    const item = entry as Record<string, unknown>
    if (typeof item.path !== 'string' || !item.path || item.path.length > 1024) {
      return { error: m('mainProcess.invalidContextPath') }
    }
    if (typeof item.name !== 'string' || !item.name || item.name.length > 256) {
      return { error: m('mainProcess.invalidContextName') }
    }
    if (item.kind !== 'file' && item.kind !== 'selection') {
      return { error: m('mainProcess.invalidContextType') }
    }
    if (typeof item.content !== 'string') return { error: m('mainProcess.invalidContextContent') }
    if (item.content.length > MAX_CONTEXT_ITEM_CHARS * 8) return { error: m('mainProcess.contextTooLong') }
    const startLine =
      typeof item.startLine === 'number' && Number.isInteger(item.startLine) && item.startLine > 0
        ? item.startLine
        : undefined
    const endLine =
      typeof item.endLine === 'number' && Number.isInteger(item.endLine) && item.endLine > 0
        ? item.endLine
        : undefined
    context.push({
      path: item.path,
      name: item.name,
      kind: item.kind,
      content: item.content,
      startLine,
      endLine,
    })
  }
  return { context: clampContextItems(context) }
}

function validate(input: AiChatInput):
  | {
      messages: AiChatMessage[]
      context: AiChatContextItem[]
      purpose: 'chat' | 'inline-edit'
      mode: AiChatMode
      workspacePath: string | null
    }
  | { error: string } {
  if (
    !input ||
    typeof input.requestId !== 'string' ||
    !input.requestId ||
    input.requestId.length > MAX_REQUEST_ID
  ) {
    return { error: m('mainProcess.aiInvalidRequestId') }
  }
  if (!Array.isArray(input.messages) || input.messages.length === 0) {
    return { error: m('mainProcess.messageEmpty') }
  }
  if (input.messages.length > MAX_MESSAGES) {
    return { error: m('mainProcess.conversationTooLong') }
  }

  const messages: AiChatMessage[] = []
  let total = 0
  for (const raw of input.messages) {
    if (!raw || (raw.role !== 'user' && raw.role !== 'assistant')) {
      return { error: m('mainProcess.invalidMessageRole') }
    }
    const content = typeof raw.content === 'string' ? raw.content : ''
    if (!content.trim()) return { error: m('mainProcess.messageContentEmpty') }
    total += content.length
    if (content.length > MAX_MESSAGE_CHARS || total > MAX_TOTAL_CHARS) {
      return { error: m('mainProcess.messageTooLong') }
    }
    messages.push({ role: raw.role, content })
  }
  if (messages[messages.length - 1]?.role !== 'user') {
    return { error: m('mainProcess.lastMessageMustBeUser') }
  }

  const contextResult = validateContext(input.context)
  if ('error' in contextResult) return contextResult

  const purpose = input.purpose === 'inline-edit' ? 'inline-edit' : 'chat'
  const mode: AiChatMode =
    purpose === 'inline-edit' ? 'chat' : input.mode === 'agent' ? 'agent' : 'chat'
  const rawWorkspace = input.workspacePath
  const workspacePath =
    typeof rawWorkspace === 'string' && rawWorkspace.trim() ? rawWorkspace.trim() : null
  if (workspacePath && workspacePath.length > 1024) {
    return { error: m('mainProcess.invalidWorkspacePath') }
  }
  if (mode === 'agent' && !workspacePath) {
    return { error: m('mainProcess.agentNeedsWorkspace') }
  }

  return {
    messages,
    context: contextResult.context,
    purpose,
    mode,
    workspacePath,
  }
}

function buildRequest(
  secret: ChatSecret,
  model: string,
  messages: AiChatMessage[],
  systemPrompt: string,
): ProviderRequest {
  if (secret.provider === 'anthropic') {
    return {
      url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'content-type': 'application/json',
        'x-api-key': secret.key,
        'anthropic-version': '2023-06-01',
      },
      body: {
        model,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        messages,
        stream: true,
      },
    }
  }

  const root = (secret.provider === 'openai' ? 'https://api.openai.com/v1' : secret.baseUrl ?? '')
    .trim()
    .replace(/\/+$/, '')
  if (!root) throw new Error(m('mainProcess.aiCustomUrl'))
  const url = root.endsWith('/chat/completions') ? root : `${root}/chat/completions`

  return {
    url,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${secret.key}`,
    },
    body: {
      model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      stream: true,
    },
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  let text = ''
  try {
    text = await response.text()
  } catch {
    return m('mainProcess.modelRequestFailed', { status: response.status })
  }
  try {
    const parsed = JSON.parse(text) as { error?: { message?: unknown }; message?: unknown }
    const message = parsed.error?.message ?? parsed.message
    if (typeof message === 'string' && message.trim()) return message
  } catch {
    // 非 JSON 响应，退回纯文本。
  }
  const trimmed = text.trim()
  return trimmed ? trimmed.slice(0, 500) : m('mainProcess.modelRequestFailed', { status: response.status })
}

async function streamChat(
  sender: WebContents,
  requestId: string,
  secret: ChatSecret,
  model: string,
  messages: AiChatMessage[],
  systemPrompt: string,
  signal: AbortSignal,
): Promise<string> {
  const request = buildRequest(secret, model, messages, systemPrompt)
  const response = await fetch(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(request.body),
    signal,
  })
  if (!response.ok) throw new Error(await readErrorMessage(response))
  if (!response.body) throw new Error(m('mainProcess.aiNoBody'))

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  let finished = false

  const handleLine = (rawLine: string): void => {
    const line = rawLine.replace(/\r$/, '')
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data) return
    if (data === '[DONE]') {
      finished = true
      return
    }

    let event: unknown
    try {
      event = JSON.parse(data)
    } catch {
      return
    }
    if (!event || typeof event !== 'object') return
    const record = event as Record<string, unknown>

    if (record.type === 'error') {
      const error = record.error as { message?: unknown } | undefined
      throw new Error(typeof error?.message === 'string' ? error.message : m('mainProcess.aiServiceError'))
    }
    if (record.error) {
      const error = record.error as { message?: unknown }
      throw new Error(typeof error?.message === 'string' ? error.message : m('mainProcess.aiServiceError'))
    }

    let delta = ''
    if (secret.provider === 'anthropic') {
      const deltaRecord = record.delta as { type?: unknown; text?: unknown } | undefined
      if (record.type === 'content_block_delta' && deltaRecord?.type === 'text_delta') {
        if (typeof deltaRecord.text === 'string') delta = deltaRecord.text
      }
      if (record.type === 'message_stop') finished = true
    } else {
      const choices = record.choices
      const choice = Array.isArray(choices) ? (choices[0] as Record<string, unknown> | undefined) : undefined
      const choiceDelta = choice?.delta as Record<string, unknown> | undefined
      if (typeof choiceDelta?.content === 'string') delta = choiceDelta.content
    }

    if (delta) {
      full += delta
      send(sender, EV.aiDelta, { requestId, text: delta })
    }
  }

  while (!finished) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline = buffer.indexOf('\n')
    while (!finished && newline >= 0) {
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      handleLine(line)
      newline = buffer.indexOf('\n')
    }
  }
  if (!finished && buffer.trim()) handleLine(buffer)

  return full
}

/**
 * 开始一次流式对话。立即返回 requestId，内容通过 ai:delta / ai:done / ai:error
 * 推送给发起窗口；API Key 只在主进程内解密使用。
 */
export async function startChat(
  sender: WebContents,
  input: AiChatInput,
): Promise<IpcResult<{ requestId: string }>> {
  const validated = validate(input)
  if ('error' in validated) return fail('E_INTERNAL', validated.error)

  try {
    const secret = await getApiKey()
    if (!secret) return fail('E_INTERNAL', m('mainProcess.aiNoKey'))

    const key = keyFor(sender, input.requestId)
    if (active.has(key)) return fail('E_CONFLICT', m('mainProcess.aiRequestActive'))

    const controller = new AbortController()
    active.set(key, { controller, sender })
    const onDestroyed = (): void => controller.abort()
    sender.once('destroyed', onDestroyed)

    const model = secret.model?.trim() || DEFAULT_MODELS[secret.provider]
    const baseSystem =
      validated.purpose === 'inline-edit'
        ? INLINE_SYSTEM_PROMPT
        : validated.mode === 'agent'
          ? `${SYSTEM_PROMPT}\n\n${AGENT_SYSTEM_PROMPT}`
          : SYSTEM_PROMPT
    const contextPrompt = buildContextPrompt(validated.context)
    const systemPrompt = contextPrompt ? `${baseSystem}\n\n${contextPrompt}` : baseSystem

    const isAgentRun = validated.mode === 'agent' && Boolean(validated.workspacePath)
    const run = isAgentRun
      ? runAgent({
          sender,
          requestId: input.requestId,
          secret,
          model,
          messages: validated.messages,
          systemPrompt,
          workspacePath: validated.workspacePath as string,
          signal: controller.signal,
        })
      : streamChat(
          sender,
          input.requestId,
          secret,
          model,
          validated.messages,
          systemPrompt,
          controller.signal,
        )

    void run
      .then(async (text) => {
        if (isAgentRun) {
          await finishRun(input.requestId, 'completed', text).catch(() => undefined)
        }
        send(sender, EV.aiDone, { requestId: input.requestId, text })
      })
      .catch(async (err: unknown) => {
        if (sender.isDestroyed()) return
        const cancelled = controller.signal.aborted
        const message = cancelled
          ? m('agentRuntime.errStopped')
          : err instanceof Error
            ? err.message
            : String(err)
        if (isAgentRun) {
          await finishRun(
            input.requestId,
            cancelled ? 'stopped' : 'failed',
            '',
            cancelled ? undefined : message,
          ).catch(() => undefined)
        }
        send<AiChatErrorEvent>(sender, EV.aiError, {
          requestId: input.requestId,
          message,
          cancelled,
        })
      })
      .finally(() => {
        active.delete(key)
        if (!sender.isDestroyed()) sender.removeListener('destroyed', onDestroyed)
      })

    return ok({ requestId: input.requestId })
  } catch (err) {
    return failFromError(err, m('mainProcess.startChatFailed'))
  }
}

export function cancelChat(sender: WebContents, requestId: string): IpcResult<void> {
  if (typeof requestId !== 'string' || !requestId) return fail('E_INTERNAL', m('mainProcess.aiInvalidRequestId'))
  cancelApprovals(sender, requestId)
  active.get(keyFor(sender, requestId))?.controller.abort()
  return ok(undefined)
}

/** 渲染层确认或拒绝 Agent 的工具调用。 */
export async function approveChat(
  sender: WebContents,
  input: AiAgentApprovalInput,
): Promise<IpcResult<void>> {
  return resolveApproval(sender, input)
}
