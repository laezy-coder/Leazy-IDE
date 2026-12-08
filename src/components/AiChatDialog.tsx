'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type {
  AgentRunRecord,
  AiChatContextItem,
  AiChatMode,
  ApiKeyStatus,
  ApiProvider,
} from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { renderMarkdown } from '@/lib/markdown'
import { useI18n, type MessageKey } from '@/i18n'
import { relativeTime } from '@/i18n/keys'
import {
  deriveThreadTitle,
  loadChatThreads,
  makeChatId,
  saveChatThreads,
  subscribeChatThreads,
  threadsForWorkspace,
  type ChatThread,
  type ChatTurn,
} from '@/lib/chat-threads'
import { Icon } from './Icon'
import { AgentStepList } from './AgentStepList'
import { AgentRunList } from './AgentRunList'
import { AiCreateFileDialog } from './AiCreateFileDialog'
import { suggestFileName } from '@/lib/ai-file'

export interface AiChatWorkspace {
  id: string
  path: string
  name: string
}

export interface AiChatActiveFile {
  path: string
  name: string
  content: string
  selection?: { startLine: number; endLine: number; text: string } | null
}

interface AiChatDialogProps {
  open: boolean
  onClose: () => void
  onConfigure: () => void
  workspace?: AiChatWorkspace | null
  mode?: 'drawer' | 'page'
  initialThreadId?: string | null
  /** 配置窗口关闭后递增，用于刷新模型状态。 */
  refreshSignal?: number
  /** 当前编辑器文件与选区，自动作为对话上下文。 */
  activeFile?: AiChatActiveFile | null
  /** 工作区文件（相对路径），用于 @ 附加文件。 */
  workspaceFiles?: string[]
  /** 把回复中的代码块应用到编辑器；返回错误文案表示未能应用。 */
  onApplyCode?: (code: string, language: string | null) => string | null
  /** 创建文件后打开它。 */
  onOpenFile?: (path: string) => void
}

const PROVIDER_NAME: Record<ApiProvider, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  custom: '',
}

function providerName(provider: ApiProvider, t: (key: MessageKey) => string): string {
  return provider === 'custom' ? t('chat.providerCustom') : PROVIDER_NAME[provider]
}

const DEFAULT_MODEL: Record<ApiProvider, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-4o-mini',
  custom: 'gpt-4o-mini',
}

const SUGGESTION_KEYS: MessageKey[] = ['chat.suggestions.s1', 'chat.suggestions.s2', 'chat.suggestions.s3']

const AGENT_SUGGESTION_KEYS: MessageKey[] = [
  'chat.suggestions.a1',
  'chat.suggestions.a2',
  'chat.suggestions.a3',
]

const AI_DRAWER_MIN_WIDTH = 320
const AI_DRAWER_MAX_WIDTH = 720
const AI_DRAWER_DEFAULT_WIDTH = 440

const MAX_ATTACHMENTS = 8
const TEXT_EXTENSIONS =
  /\.(ts|tsx|js|jsx|mjs|cjs|json|json5|css|scss|less|html|htm|xml|svg|md|mdx|txt|yml|yaml|toml|ini|conf|env|sql|py|go|rs|java|kt|kts|c|h|cpp|hpp|cc|cs|rb|php|sh|bash|ps1|bat|cmd|vue|svelte|astro|prisma|graphql|gql|dockerfile|gitignore|editorconfig)$/i

interface AttachedFile {
  path: string
  name: string
  content: string
}

function clampDrawerWidth(width: number): number {
  if (!Number.isFinite(width)) return AI_DRAWER_DEFAULT_WIDTH
  return Math.min(Math.max(Math.round(width), AI_DRAWER_MIN_WIDTH), AI_DRAWER_MAX_WIDTH)
}

function samePath(a: string, b: string): boolean {
  return a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()
}

function basenameOf(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path
}

/** 请求结束时把未完成的步骤标记为中断，避免一直停留在“执行中”。 */
function settleSteps(turn: ChatTurn, message: string): ChatTurn {
  if (!turn.steps?.length) return turn
  let changed = false
  const steps = turn.steps.map((step) => {
    if (step.status !== 'running' && step.status !== 'awaiting-approval') return step
    changed = true
    return {
      ...step,
      status: 'error' as const,
      output: step.output ? `${step.output}\n${message}` : message,
      approvalId: undefined,
    }
  })
  return changed ? { ...turn, steps } : turn
}

function AssistantMarkdown({
  content,
  codeActions,
  createFileActions,
  onApplyCode,
  onCreateFile,
}: {
  content: string
  codeActions: boolean
  createFileActions: boolean
  onApplyCode?: (code: string, language: string | null) => void
  onCreateFile?: (code: string, language: string | null, message: string) => void
}) {
  const { t } = useI18n()
  const html = useMemo(
    () =>
      renderMarkdown(content, {
        codeActions,
        createFileActions,
        applyCodeLabel: t('chat.applyCode'),
        createFileLabel: t('chat.createFile'),
        createFileTitle: t('chat.createFileTitle'),
      }),
    [content, codeActions, createFileActions, t],
  )

  const handleClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const actionButton = target.closest('[data-apply-code], [data-create-code]')
      if (actionButton) {
        event.preventDefault()
        const codeElement = actionButton.closest('.md-code-block')?.querySelector('code')
        const code = codeElement?.textContent ?? ''
        if (!code.trim()) return
        const langClass = Array.from(codeElement?.classList ?? []).find((name) =>
          name.startsWith('lang-'),
        )
        const language = langClass ? langClass.slice(5) || null : null
        if (actionButton.hasAttribute('data-create-code')) {
          onCreateFile?.(code, language, content)
        } else {
          onApplyCode?.(code, language)
        }
        return
      }
      const anchor = target.closest('a')
      if (!anchor) return
      event.preventDefault()
      const href = anchor.getAttribute('href') ?? ''
      if (/^(https?:|mailto:)/.test(href)) void getLeazy()?.app.openExternal({ url: href })
    },
    [content, onApplyCode, onCreateFile],
  )

  return (
    <div
      className="chat-md md-body"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

export function AiChatDialog({
  open,
  onClose,
  onConfigure,
  workspace = null,
  mode = 'drawer',
  initialThreadId = null,
  refreshSignal = 0,
  activeFile = null,
  workspaceFiles = [],
  onApplyCode,
  onOpenFile,
}: AiChatDialogProps) {
  const { t } = useI18n()
  const isPage = mode === 'page'
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const activeRequestRef = useRef<string | null>(null)
  const activeAssistantRef = useRef<string | null>(null)
  const activeThreadRef = useRef<string | null>(null)
  const lastSavedRef = useRef<string | null>(null)
  const initializedRef = useRef(false)
  const workspaceKeyRef = useRef<string | null | undefined>(undefined)

  const [threads, setThreads] = useState<ChatThread[]>([])
  const [threadsLoaded, setThreadsLoaded] = useState(false)
  const [activeThreadId, setActiveThreadId] = useState<string | null>(initialThreadId)
  const [draftMode, setDraftMode] = useState<AiChatMode>('chat')
  const [threadsOpen, setThreadsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<ApiKeyStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [width, setWidth] = useState(AI_DRAWER_DEFAULT_WIDTH)
  const [resizing, setResizing] = useState(false)
  const [attachments, setAttachments] = useState<AttachedFile[]>([])
  const [dismissedPath, setDismissedPath] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [pickerIndex, setPickerIndex] = useState(0)
  const [attaching, setAttaching] = useState(false)
  const [createTarget, setCreateTarget] = useState<{
    name: string
    language: string | null
    content: string
  } | null>(null)
  const [createdNotice, setCreatedNotice] = useState<{ name: string; path: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [agentRuns, setAgentRuns] = useState<AgentRunRecord[]>([])
  const [rollbackBusy, setRollbackBusy] = useState<string | null>(null)

  const activeThread = threads.find((thread) => thread.id === activeThreadId) ?? null
  const turns = activeThread?.turns ?? []
  const activeMode: AiChatMode = activeThread
    ? activeThread.mode === 'agent'
      ? 'agent'
      : 'chat'
    : draftMode
  const workspaceThreads = useMemo(
    () => threadsForWorkspace(threads, workspace?.path ?? null),
    [threads, workspace?.path],
  )
  const missingThread = Boolean(
    isPage && threadsLoaded && initialThreadId && !threads.some((thread) => thread.id === initialThreadId),
  )

  const selection =
    activeFile?.selection && activeFile.selection.text.trim() ? activeFile.selection : null
  const autoContext = useMemo<AiChatContextItem | null>(() => {
    if (!activeFile || !activeFile.content.trim() || dismissedPath === activeFile.path) return null
    if (selection) {
      return {
        path: activeFile.path,
        name: activeFile.name,
        kind: 'selection',
        content: selection.text,
        startLine: selection.startLine,
        endLine: selection.endLine,
      }
    }
    return {
      path: activeFile.path,
      name: activeFile.name,
      kind: 'file',
      content: activeFile.content,
    }
  }, [activeFile, dismissedPath, selection])

  const pickerFiles = useMemo(() => {
    const textFiles = workspaceFiles.filter(
      (path) => TEXT_EXTENSIONS.test(path) || !/[^/\\]+\.[^/\\]+$/.test(path),
    )
    const query = pickerQuery.trim().toLowerCase()
    const filtered = query
      ? textFiles.filter((path) => path.toLowerCase().includes(query))
      : textFiles
    return filtered.slice(0, 40)
  }, [workspaceFiles, pickerQuery])

  useEffect(() => {
    setAttachments([])
    setDismissedPath(null)
    setPickerOpen(false)
    setPickerQuery('')
  }, [workspace?.path])

  useEffect(() => {
    setDismissedPath((prev) => (prev && prev !== activeFile?.path ? null : prev))
  }, [activeFile?.path])

  const attachWorkspaceFile = useCallback(
    async (relativePath: string) => {
      const leazy = getLeazy()
      if (!leazy || !workspace) return
      const normalized = relativePath.replace(/\\/g, '/')
      const absolute = `${workspace.path.replace(/[\\/]+$/, '')}/${normalized}`
      setPickerOpen(false)
      setPickerQuery('')
      if (attachments.some((file) => samePath(file.path, absolute))) return
      if (attachments.length >= MAX_ATTACHMENTS) {
        setError(t('chat.maxAttachments', { count: MAX_ATTACHMENTS }))
        return
      }
      setAttaching(true)
      const res = await leazy.fs.readText({ path: absolute })
      setAttaching(false)
      if (!res.ok) {
        setError(t('chat.readFailed', { path: normalized, message: res.error.message }))
        return
      }
      setAttachments((prev) => [
        ...prev,
        { path: absolute, name: basenameOf(normalized), content: res.data.content },
      ])
      setError(null)
      setInput((prev) => prev.replace(/(^|\s)@[^\s@]*$/, '$1').replace(/\s+$/, ''))
      window.requestAnimationFrame(() => inputRef.current?.focus())
    },
    [attachments, workspace, t],
  )

  const removeAttachment = useCallback((path: string) => {
    setAttachments((prev) => prev.filter((file) => file.path !== path))
  }, [])

  const handleApplyCode = useCallback(
    (code: string, language: string | null) => {
      if (!onApplyCode) return
      const message = onApplyCode(code, language)
      if (message) setError(message)
      else setError(null)
    },
    [onApplyCode],
  )

  const handleCreateCode = useCallback(
    (code: string, language: string | null, message: string) => {
      if (!workspace) return
      setCreateTarget({ name: suggestFileName(message, language), language, content: code })
    },
    [workspace],
  )

  const handleFileCreated = useCallback(
    (name: string, path: string) => {
      setCreateTarget(null)
      setCreatedNotice({ name, path })
      onOpenFile?.(path)
    },
    [onOpenFile],
  )

  const handleInputChange = useCallback(
    (value: string) => {
      setInput(value)
      if (!workspace) return
      const match = /(^|\s)@([^\s@]*)$/.exec(value)
      if (match) {
        setPickerOpen(true)
        setPickerQuery(match[2])
        setPickerIndex(0)
      }
    },
    [workspace],
  )

  const refreshStatus = useCallback(() => {
    const leazy = getLeazy()
    if (!leazy) {
      setStatus(null)
      return
    }
    setStatusLoading(true)
    void leazy.secrets
      .status()
      .then((res) => {
        if (res.ok) setStatus(res.data)
        else setError(res.error.message)
      })
      .finally(() => setStatusLoading(false))
  }, [])

  const refreshAgentRuns = useCallback(async () => {
    const leazy = getLeazy()
    const path = workspace?.path
    if (!leazy?.agent || !path) {
      setAgentRuns([])
      return
    }
    const res = await leazy.agent.runsList({ workspacePath: path })
    if (res.ok) {
      setAgentRuns(res.data.filter((run) => run.status !== 'completed'))
    }
  }, [workspace?.path])

  /** 回滚一次 Agent 运行：先展示影响文件，再精确恢复/删除。 */
  const handleRollback = useCallback(
    async (runId: string) => {
      const leazy = getLeazy()
      if (!leazy?.agent) return
      const preview = await leazy.agent.rollbackPreview({ runId })
      if (!preview.ok) {
        setError(preview.error.message)
        return
      }
      if (preview.data.files.length === 0) {
        setError(t('agent.noFiles'))
        return
      }
      const shown = preview.data.files
        .slice(0, 30)
        .map((file) => `${file.action === 'restore' ? '↺' : '×'} ${file.path}`)
      if (preview.data.files.length > 30) {
        shown.push(`… (+${preview.data.files.length - 30})`)
      }
      if (!window.confirm(t('agent.rollbackConfirm', { files: shown.join('\n') }))) return
      setRollbackBusy(runId)
      setError(null)
      const res = await leazy.agent.rollbackRun({ runId })
      setRollbackBusy(null)
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      if (res.data.failed.length > 0) {
        setError(t('agent.rollbackFailed', { count: res.data.failed.length }))
      } else {
        setNotice(
          t('agent.rollbackDone', {
            restored: res.data.restored.length,
            deleted: res.data.deleted.length,
          }),
        )
      }
      await refreshAgentRuns()
    },
    [refreshAgentRuns, t],
  )

  const reloadThreads = useCallback(async () => {
    const workspaceKey = workspace?.path ?? null
    if (workspaceKeyRef.current !== workspaceKey) {
      workspaceKeyRef.current = workspaceKey
      initializedRef.current = false
    }
    const loaded = await loadChatThreads()
    lastSavedRef.current = JSON.stringify(loaded)
    setThreads(loaded)
    setThreadsLoaded(true)
    const visible = threadsForWorkspace(loaded, workspaceKey)
    // 自动选中只在首次加载时发生；副作用放在 updater 外，避免 StrictMode
    // 重复调用 updater 时把 initializedRef 提前置真。
    const shouldAutoSelect = !initializedRef.current
    initializedRef.current = true
    setActiveThreadId((prev) => {
      if (initialThreadId) {
        return loaded.some((thread) => thread.id === initialThreadId) ? initialThreadId : prev
      }
      if (isPage) {
        return prev && loaded.some((thread) => thread.id === prev) ? prev : null
      }
      if (prev && visible.some((thread) => thread.id === prev)) return prev
      return shouldAutoSelect ? visible[0]?.id ?? null : null
    })
  }, [initialThreadId, isPage, workspace?.path])

  useEffect(() => {
    if (!open) return
    refreshStatus()
  }, [open, refreshSignal, refreshStatus])

  useEffect(() => {
    if (!open) return
    void refreshAgentRuns()
  }, [open, refreshAgentRuns])

  useEffect(() => {
    if (!open) return
    void reloadThreads()
  }, [open, reloadThreads])

  useEffect(() => {
    if (!open) return
    return subscribeChatThreads(() => {
      // 流式回复期间先用本地内容，避免被其他窗口稍旧的持久化副本覆盖
      if (activeRequestRef.current) return
      void reloadThreads()
    })
  }, [open, reloadThreads])

  useEffect(() => {
    if (!threadsLoaded) return
    const serialized = JSON.stringify(threads)
    if (lastSavedRef.current === serialized) return
    const timer = window.setTimeout(() => {
      lastSavedRef.current = serialized
      void saveChatThreads(threads)
    }, 500)
    return () => window.clearTimeout(timer)
  }, [threads, threadsLoaded])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.settings.all().then((res) => {
      if (!res.ok) return
      const saved = Number(res.data['ui.aiDrawerWidth'])
      if (Number.isFinite(saved) && saved > 0) setWidth(clampDrawerWidth(saved))
    })
  }, [])

  const persistWidth = useCallback((value: number) => {
    const leazy = getLeazy()
    if (leazy) void leazy.settings.set({ key: 'ui.aiDrawerWidth', value: String(value) })
  }, [])

  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      const startX = event.clientX
      const startWidth = width
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // 指针捕获不可用时仍由窗口监听完成拖拽
      }
      setResizing(true)
      document.body.classList.add('resizing-x')
      const move = (ev: PointerEvent) => {
        setWidth(clampDrawerWidth(startWidth + startX - ev.clientX))
      }
      const end = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
        document.body.classList.remove('resizing-x')
        setResizing(false)
        const final = clampDrawerWidth(startWidth + startX - ev.clientX)
        setWidth(final)
        persistWidth(final)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
    },
    [persistWidth, width],
  )

  const handleResizeKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    // 抽屉贴右侧：向左拖/按左键是变宽
    const step = (event.key === 'ArrowLeft' ? 16 : -16) * (event.shiftKey ? 4 : 1)
    const next = clampDrawerWidth(width + step)
    setWidth(next)
    persistWidth(next)
  }

  const resetWidth = useCallback(() => {
    setWidth(AI_DRAWER_DEFAULT_WIDTH)
    persistWidth(AI_DRAWER_DEFAULT_WIDTH)
  }, [persistWidth])

  useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open, statusLoading])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [turns, streaming, error, open])

  const cancelActiveRequest = useCallback((markStopped: boolean) => {
    const requestId = activeRequestRef.current
    if (requestId) void getLeazy()?.ai?.cancel(requestId)
    const threadId = activeThreadRef.current
    const assistantId = activeAssistantRef.current
    if (markStopped && threadId && assistantId) {
      setThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) return thread
          return {
            ...thread,
            turns: thread.turns.map((turn) => {
              if (turn.id !== assistantId) return turn
              const settled = settleSteps(turn, t('chat.stopped'))
              return settled.content.trim() ? settled : { ...settled, content: t('chat.stopped') }
            }),
          }
        }),
      )
    }
    activeRequestRef.current = null
    activeAssistantRef.current = null
    activeThreadRef.current = null
    setStreaming(false)
  }, [t])

  const handleClose = useCallback(() => {
    cancelActiveRequest(true)
    onClose()
  }, [cancelActiveRequest, onClose])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!dialogRef.current?.contains(event.target as Node)) return
      event.preventDefault()
      handleClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleClose, open])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return

    const offDelta = leazy.events.onAiDelta((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      const threadId = activeThreadRef.current
      const assistantId = activeAssistantRef.current
      if (!threadId || !assistantId) return
      setThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) return thread
          return {
            ...thread,
            updatedAt: Date.now(),
            turns: thread.turns.map((turn) =>
              turn.id === assistantId ? { ...turn, content: turn.content + payload.text } : turn,
            ),
          }
        }),
      )
    })

    const offAgentStep = leazy.events.onAiAgentStep((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      const threadId = activeThreadRef.current
      const assistantId = activeAssistantRef.current
      if (!threadId || !assistantId) return
      setThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) return thread
          return {
            ...thread,
            updatedAt: Date.now(),
            turns: thread.turns.map((turn) => {
              if (turn.id !== assistantId) return turn
              const steps = turn.steps ? [...turn.steps] : []
              const index = steps.findIndex((step) => step.id === payload.step.id)
              if (index >= 0) steps[index] = payload.step
              else steps.push(payload.step)
              return { ...turn, steps }
            }),
          }
        }),
      )
    })

    const offDone = leazy.events.onAiDone((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      const threadId = activeThreadRef.current
      const assistantId = activeAssistantRef.current
      if (threadId && assistantId) {
        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== threadId) return thread
            return {
              ...thread,
              updatedAt: Date.now(),
              turns: thread.turns.map((turn) => {
                if (turn.id !== assistantId) return turn
                const settled = settleSteps(turn, t('chat.requestEnded'))
                return { ...settled, content: payload.text || settled.content }
              }),
            }
          }),
        )
      }
      activeRequestRef.current = null
      activeAssistantRef.current = null
      activeThreadRef.current = null
      setStreaming(false)
      void refreshAgentRuns()
    })

    const offError = leazy.events.onAiError((payload) => {
      if (payload.requestId !== activeRequestRef.current) return
      if (!payload.cancelled) setError(payload.message)
      const threadId = activeThreadRef.current
      const assistantId = activeAssistantRef.current
      if (threadId && assistantId) {
        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== threadId) return thread
            return {
              ...thread,
              updatedAt: Date.now(),
              turns: thread.turns.map((turn) => {
                if (turn.id !== assistantId) return turn
                const message = payload.cancelled
                  ? t('chat.stopped')
                  : t('chat.requestFailed', { message: payload.message })
                const settled = settleSteps(turn, message)
                return settled.content.trim() ? settled : { ...settled, content: message }
              }),
            }
          }),
        )
      }
      activeRequestRef.current = null
      activeAssistantRef.current = null
      activeThreadRef.current = null
      setStreaming(false)
      void refreshAgentRuns()
    })

    return () => {
      offDelta()
      offAgentStep()
      offDone()
      offError()
    }
  }, [t, refreshAgentRuns])

  const selectThread = useCallback((threadId: string) => {
    setActiveThreadId(threadId)
    setThreadsOpen(false)
    setError(null)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  const changeMode = useCallback(
    (next: AiChatMode) => {
      if (next === activeMode) return
      if (next === 'agent' && !workspace) {
        setError(t('chat.agentNeedsWorkspace'))
        return
      }
      setError(null)
      if (activeThreadId) {
        setThreads((prev) =>
          prev.map((thread) =>
            thread.id === activeThreadId ? { ...thread, mode: next } : thread,
          ),
        )
      } else {
        setDraftMode(next)
      }
    },
    [activeMode, activeThreadId, workspace, t],
  )

  const handleApprove = useCallback(
    (
      requestId: string,
      approvalId: string,
      approved: boolean,
      remember?: 'session' | 'always',
    ) => {
      const leazy = getLeazy()
      if (!leazy?.ai) return
      void leazy.ai
        .approve({ requestId, approvalId, approved, ...(remember ? { remember } : {}) })
        .then((res) => {
          if (!res.ok) setError(res.error.message)
        })
    },
    [],
  )

  const startNewThread = useCallback(() => {
    cancelActiveRequest(true)
    setDraftMode(activeMode)
    setActiveThreadId(null)
    setInput('')
    setError(null)
    setThreadsOpen(false)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }, [activeMode, cancelActiveRequest])

  const deleteThread = useCallback(
    (threadId: string) => {
      if (!window.confirm(t('chat.confirmDeleteThread'))) return
      if (activeThreadRef.current === threadId) cancelActiveRequest(true)
      setThreads((prev) => prev.filter((thread) => thread.id !== threadId))
      setActiveThreadId((prev) => (prev === threadId ? null : prev))
    },
    [cancelActiveRequest, t],
  )

  const clearChat = useCallback(() => {
    if (!activeThread) return
    if (activeThreadRef.current === activeThread.id) cancelActiveRequest(true)
    setThreads((prev) =>
      prev.map((thread) =>
        thread.id === activeThread.id ? { ...thread, turns: [], updatedAt: Date.now() } : thread,
      ),
    )
    setError(null)
    inputRef.current?.focus()
  }, [activeThread, cancelActiveRequest])

  const detachThread = useCallback(async () => {
    if (!activeThread || streaming) return
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.chat.openWindow({
      threadId: activeThread.id,
      title: activeThread.title,
      workspacePath: activeThread.workspacePath ?? undefined,
      workspaceName: activeThread.workspaceName ?? undefined,
    })
    if (!res.ok) {
      setError(res.error.message)
      return
    }
    onClose()
  }, [activeThread, streaming, onClose])

  const send = useCallback(() => {
    const text = input.trim()
    if (!text || streaming) return
    const leazy = getLeazy()
    if (!leazy) {
      setError(t('chat.bridgeUnavailable'))
      return
    }
    if (!status?.configured) {
      setError(t('chat.needKey'))
      return
    }
    if (!leazy.ai) {
      setError(t('chat.bridgeNotLoaded'))
      return
    }

    const existing = threads.find((thread) => thread.id === activeThreadId) ?? null
    const sendMode: AiChatMode = existing
      ? existing.mode === 'agent'
        ? 'agent'
        : 'chat'
      : draftMode
    if (sendMode === 'agent' && !workspace) {
      setError(t('chat.agentNeedsWorkspace'))
      return
    }

    const requestId = makeChatId()
    const userTurn: ChatTurn = { id: makeChatId(), role: 'user', content: text }
    const assistantTurn: ChatTurn = {
      id: makeChatId(),
      role: 'assistant',
      content: '',
      requestId,
      ...(sendMode === 'agent' ? { steps: [] } : {}),
    }
    const history = [...(existing?.turns ?? []), userTurn]
    const threadId = existing?.id ?? makeChatId()
    const thread: ChatThread = existing
      ? {
          ...existing,
          mode: sendMode,
          title: existing.turns.length === 0 ? deriveThreadTitle(text, t('chat.newThreadTitle')) : existing.title,
          turns: [...history, assistantTurn],
          updatedAt: Date.now(),
        }
      : {
          id: threadId,
          title: deriveThreadTitle(text, t('chat.newThreadTitle')),
          workspaceId: workspace?.id ?? null,
          workspacePath: workspace?.path ?? null,
          workspaceName: workspace?.name ?? null,
          mode: sendMode,
          turns: [...history, assistantTurn],
          updatedAt: Date.now(),
        }

    activeRequestRef.current = requestId
    activeAssistantRef.current = assistantTurn.id
    activeThreadRef.current = threadId
    setThreads((prev) => {
      const exists = prev.some((item) => item.id === threadId)
      return exists ? prev.map((item) => (item.id === threadId ? thread : item)) : [thread, ...prev]
    })
    setActiveThreadId(threadId)
    setInput('')
    setError(null)
    setStreaming(true)

    const context: AiChatContextItem[] = []
    if (autoContext) context.push(autoContext)
    for (const file of attachments) {
      if (context.some((item) => item.kind === 'file' && samePath(item.path, file.path))) continue
      context.push({ path: file.path, name: file.name, kind: 'file', content: file.content })
    }

    void leazy.ai
      .chat({
        requestId,
        messages: history.map((turn) => ({ role: turn.role, content: turn.content })),
        context: context.length > 0 ? context : undefined,
        mode: sendMode,
        workspacePath: workspace?.path ?? null,
      })
      .then((res) => {
        if (res.ok) return
        activeRequestRef.current = null
        activeAssistantRef.current = null
        activeThreadRef.current = null
        setStreaming(false)
        setError(res.error.message)
        setThreads((prev) =>
          prev.map((item) =>
            item.id === threadId
              ? { ...item, turns: item.turns.filter((turn) => turn.id !== assistantTurn.id) }
              : item,
          ),
        )
      })
      .catch((err: unknown) => {
        activeRequestRef.current = null
        activeAssistantRef.current = null
        activeThreadRef.current = null
        setStreaming(false)
        setError(err instanceof Error ? err.message : String(err))
        setThreads((prev) =>
          prev.map((item) =>
            item.id === threadId
              ? { ...item, turns: item.turns.filter((turn) => turn.id !== assistantTurn.id) }
              : item,
          ),
        )
      })
  }, [input, status?.configured, streaming, threads, activeThreadId, draftMode, workspace, autoContext, attachments, t])

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (pickerOpen) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setPickerIndex((index) => Math.min(index + 1, Math.max(pickerFiles.length - 1, 0)))
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setPickerIndex((index) => Math.max(index - 1, 0))
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setPickerOpen(false)
        return
      }
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
        event.preventDefault()
        const file = pickerFiles[pickerIndex]
        if (file) void attachWorkspaceFile(file)
        return
      }
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send()
    }
  }

  if (!open) return null

  const configured = Boolean(status?.configured)
  const providerLabel = status?.provider ? providerName(status.provider, t) : null
  const modelLabel = status?.model || (status?.provider ? DEFAULT_MODEL[status.provider] : null)

  return (
    <>
    <aside
      ref={dialogRef}
      role="dialog"
      aria-label={t('chat.aria')}
      style={
        isPage
          ? undefined
          : { width, minWidth: 320, maxWidth: 'calc(100vw - 700px)' }
      }
      className={
        isPage
          ? 'flex h-full min-h-0 w-full flex-col bg-bg-panel'
          : 'animate-drawer relative z-30 flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-l border-line bg-bg-panel'
      }
    >
      {!isPage && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('chat.resizeAria')}
          aria-valuenow={width}
          aria-valuemin={AI_DRAWER_MIN_WIDTH}
          aria-valuemax={AI_DRAWER_MAX_WIDTH}
          tabIndex={0}
          title={t('chat.resizeTitle')}
          onPointerDown={startResize}
          onKeyDown={handleResizeKey}
          onDoubleClick={resetWidth}
          className="group absolute inset-y-0 left-0 z-10 w-[6px] cursor-col-resize touch-none select-none"
        >
          <span
            className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors duration-100 ${
              resizing ? 'bg-accent' : 'bg-transparent group-hover:bg-accent'
            }`}
          />
        </div>
      )}
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line-subtle px-4">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Icon name="sparkles" size={15} />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-fg">Laezy</span>
            <span className="rounded border border-line px-1 py-px text-[9px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
              AI
            </span>
          </div>
          <div className="truncate text-[10.5px] text-fg-subtle">
            {statusLoading
              ? t('chat.statusLoading')
              : configured && providerLabel
                ? `${providerLabel}${modelLabel ? ` · ${modelLabel}` : ''}`
                : t('chat.noModel')}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          {!isPage && (
            <>
              <button type="button" onClick={startNewThread} className="icon-btn" title={t('chat.newThread')}>
                <Icon name="edit" size={14} />
              </button>
              <button
                type="button"
                onClick={() => setThreadsOpen((prev) => !prev)}
                className={`icon-btn ${threadsOpen ? 'text-accent' : ''}`}
                title={t('chat.threadsList')}
              >
                <Icon name="history" size={14} />
              </button>
              <button
                type="button"
                onClick={() => void detachThread()}
                disabled={!activeThread || streaming}
                className="icon-btn disabled:opacity-40"
                title={t('chat.openWindow')}
              >
                <Icon name="popout" size={14} />
              </button>
            </>
          )}
          {isPage && (
            <button
              type="button"
              onClick={clearChat}
              disabled={turns.length === 0}
              className="icon-btn"
              title={t('chat.clearChat')}
            >
              <Icon name="trash" size={14} />
            </button>
          )}
          <button type="button" onClick={onConfigure} className="icon-btn" title={t('chat.apiKey')}>
            <Icon name="key" size={14} />
          </button>
          {!isPage && (
            <button type="button" onClick={handleClose} className="icon-btn" title={t('chat.close')}>
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      </div>

      {!isPage && threadsOpen && (
        <div className="max-h-64 shrink-0 overflow-y-auto border-b border-line-subtle bg-bg-base px-2 py-2">
          <div className="flex items-center justify-between px-1 pb-1.5">
            <span className="eyebrow">{workspace ? t('chat.workspaceThreads') : t('chat.globalThreads')}</span>
            <button
              type="button"
              onClick={startNewThread}
              className="text-[11px] text-fg-muted transition-colors hover:text-fg"
            >
              {t('chat.create')}
            </button>
          </div>
          {workspaceThreads.length === 0 ? (
            <p className="px-2 py-3 text-[11.5px] text-fg-subtle">
              {t('chat.noThreads')}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {workspaceThreads.map((thread) => (
                <li
                  key={thread.id}
                  className={`group flex items-center gap-1 rounded-md ${
                    thread.id === activeThreadId ? 'bg-bg-hover' : 'hover:bg-bg-hover'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectThread(thread.id)}
                    className="min-w-0 flex-1 px-2 py-1.5 text-left"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[12px] text-fg">
                        {thread.title || t('chat.newThreadTitle')}
                      </span>
                      {thread.mode === 'agent' && (
                        <span className="shrink-0 rounded border border-line px-1 py-px text-[9px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">
                          Agent
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] text-fg-subtle">
                      {t('chat.threadMeta', {
                        time: relativeTime(t, thread.updatedAt),
                        count: thread.turns.length,
                      })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteThread(thread.id)}
                    title={t('chat.deleteThread')}
                    className="icon-btn mr-1 opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {activeMode === 'agent' && agentRuns.length > 0 && (
          <AgentRunList
            runs={agentRuns}
            onRollback={(runId) => void handleRollback(runId)}
            onRetry={(run) => {
              const lastUser = [...run.messages].reverse().find((item) => item.role === 'user')
              if (!lastUser) return
              setInput(lastUser.content)
              setError(null)
              window.requestAnimationFrame(() => inputRef.current?.focus())
            }}
            busyRunId={rollbackBusy}
          />
        )}
        {!threadsLoaded ? (
          <div className="flex h-full items-center justify-center text-[12px] text-fg-muted">
            {t('chat.loadingThreads')}
          </div>
        ) : missingThread ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-sm font-medium text-fg">{t('chat.missingTitle')}</p>
            <p className="mt-1 max-w-[320px] text-[12px] leading-relaxed text-fg-muted">
              {t('chat.missingHint')}
            </p>
          </div>
        ) : (
          turns.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon name="sparkles" size={22} />
              </span>
              <p className="mt-3 text-sm font-medium text-fg">{t('chat.greetingTitle')}</p>
              <p className="mt-1 max-w-[360px] text-[12px] leading-relaxed text-fg-muted">
                {activeMode === 'agent' ? t('chat.greetingAgent') : t('chat.greetingChat')}
              </p>
              {!statusLoading && !configured ? (
                <button type="button" onClick={onConfigure} className="btn btn-primary mt-4">
                  <Icon name="key" size={13} />
                  {t('chat.configureKey')}
                </button>
              ) : (
                <div className="mt-4 flex w-full max-w-[360px] flex-col gap-1.5">
                  {(activeMode === 'agent' ? AGENT_SUGGESTION_KEYS : SUGGESTION_KEYS).map((key) => {
                    const suggestion = t(key)
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setInput(suggestion)
                          inputRef.current?.focus()
                        }}
                        className="rounded-md border border-line-subtle bg-bg-elevated px-3 py-1.5 text-left text-[11.5px] text-fg-muted transition-colors hover:border-accent hover:text-fg"
                      >
                        {suggestion}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        )}

        {turns.map((turn) =>
          turn.role === 'user' ? (
            <div key={turn.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-accent-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-fg">
                {turn.content}
              </div>
            </div>
          ) : (
            <div key={turn.id} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
                <Icon name="sparkles" size={13} />
              </span>
              <div className="min-w-0 max-w-[85%] break-words rounded-xl rounded-tl-sm border border-line-subtle bg-bg-elevated px-3.5 py-2.5 text-[13px] leading-relaxed text-fg">
                {turn.steps && turn.steps.length > 0 && (
                  <AgentStepList
                    steps={turn.steps}
                    requestId={turn.requestId}
                    activeRequestId={activeRequestRef.current}
                    onApprove={handleApprove}
                  />
                )}
                {turn.content ? (
                  <AssistantMarkdown
                    content={turn.content}
                    codeActions={Boolean(onApplyCode)}
                    createFileActions={Boolean(workspace)}
                    onApplyCode={handleApplyCode}
                    onCreateFile={handleCreateCode}
                  />
                ) : streaming && activeAssistantRef.current === turn.id ? (
                  <span className="inline-flex items-center gap-1.5 text-fg-subtle">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                    {turn.steps?.some(
                      (step) => step.status === 'running' || step.status === 'awaiting-approval',
                    )
                      ? t('chat.executing')
                      : t('chat.thinking')}
                  </span>
                ) : (
                  ''
                )}
                {turn.requestId && turn.steps?.length ? (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleRollback(turn.requestId as string)}
                      disabled={rollbackBusy === turn.requestId}
                      className="text-[10.5px] text-fg-subtle transition-colors hover:text-fg disabled:opacity-50"
                    >
                      {rollbackBusy === turn.requestId
                        ? t('agent.rollingBack')
                        : t('agent.rollback')}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ),
        )}
      </div>

      {notice && (
        <div className="mx-4 mb-2 flex shrink-0 items-center gap-2 rounded-md border border-line px-3 py-2 text-[11px] text-ok">
          <span className="min-w-0 flex-1">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            title={t('common.close')}
            className="shrink-0 rounded p-0.5 text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg"
          >
            <Icon name="x" size={10} />
          </button>
        </div>
      )}

      {error && (
        <div className="mx-4 mb-2 shrink-0 rounded-md border border-line px-3 py-2 text-[11px] text-danger">
          {error}
        </div>
      )}

      <div className="shrink-0 border-t border-line-subtle px-4 py-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t('chat.modeGroup')}
            className="inline-flex shrink-0 rounded-md border border-line bg-bg-base p-0.5"
          >
            {(['chat', 'agent'] as const).map((item) => {
              const disabled = streaming || (item === 'agent' && !workspace)
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => changeMode(item)}
                  disabled={disabled}
                  aria-pressed={activeMode === item}
                  title={
                    item === 'agent'
                      ? workspace
                        ? t('chat.agentTitle')
                        : t('chat.agentTitleNoWorkspace')
                      : t('chat.chatTitle')
                  }
                  className={`rounded px-2 py-0.5 text-[11px] transition-colors disabled:opacity-40 ${
                    activeMode === item
                      ? 'bg-accent-soft font-medium text-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  {item === 'chat' ? t('chat.modeChat') : t('chat.modeAgent')}
                </button>
              )
            })}
          </div>
          <span className="min-w-0 flex-1 truncate text-right text-[10px] text-fg-subtle">
            {activeMode === 'agent'
              ? t('chat.agentState')
              : workspace
                ? t('chat.chatState')
                : t('chat.agentTitleNoWorkspace')}
          </span>
        </div>
        {createdNotice && (
          <div className="mb-2 flex items-center gap-1.5 rounded-md border border-line-subtle bg-bg-elevated px-2 py-1.5 text-[11px] text-fg-muted">
            <Icon name="check" size={12} className="shrink-0 text-accent" />
            <span className="min-w-0 truncate">{t('chat.created', { name: createdNotice.name })}</span>
            {onOpenFile && (
              <button
                type="button"
                onClick={() => onOpenFile(createdNotice.path)}
                className="ml-auto shrink-0 text-accent hover:underline"
              >
                {t('chat.open')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreatedNotice(null)}
              title={t('common.close')}
              className="shrink-0 rounded p-0.5 text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg"
            >
              <Icon name="x" size={10} />
            </button>
          </div>
        )}
        {(autoContext ||
          attachments.length > 0 ||
          attaching ||
          (activeFile && dismissedPath === activeFile.path)) && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-fg-subtle">{t('chat.context')}</span>
            {autoContext && (
              <span
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-line-subtle bg-bg-elevated py-1 pl-1.5 pr-1 text-[10.5px] text-fg-muted"
                title={autoContext.path}
              >
                <Icon name="file-code" size={11} className="shrink-0 text-accent" />
                <span className="max-w-[220px] truncate">
                  {autoContext.name}
                  {autoContext.kind === 'selection'
                    ? ` · L${autoContext.startLine}-${autoContext.endLine}`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => activeFile && setDismissedPath(activeFile.path)}
                  title={t('chat.dismissContext')}
                  className="rounded p-0.5 text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg"
                >
                  <Icon name="x" size={10} />
                </button>
              </span>
            )}
            {!autoContext && activeFile && dismissedPath === activeFile.path && (
              <button
                type="button"
                onClick={() => setDismissedPath(null)}
                className="inline-flex items-center gap-1 rounded-md border border-line-subtle bg-bg-elevated px-1.5 py-1 text-[10.5px] text-fg-subtle transition-colors hover:border-accent hover:text-fg"
                title={t('chat.reattach', { name: activeFile.name })}
              >
                <Icon name="file-code" size={11} />
                {t('chat.attachCurrent')}
              </button>
            )}
            {attachments.map((file) => (
              <span
                key={file.path}
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-line-subtle bg-bg-elevated py-1 pl-1.5 pr-1 text-[10.5px] text-fg-muted"
                title={file.path}
              >
                <Icon name="file-code" size={11} className="shrink-0 text-fg-subtle" />
                <span className="max-w-[180px] truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(file.path)}
                  title={t('chat.remove')}
                  className="rounded p-0.5 text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg"
                >
                  <Icon name="x" size={10} />
                </button>
              </span>
            ))}
            {attaching && <span className="text-[10px] text-fg-subtle">{t('chat.reading')}</span>}
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="relative min-w-0 flex-1">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => handleInputChange(event.target.value)}
              onKeyDown={onInputKeyDown}
              rows={2}
              disabled={!configured || statusLoading}
              placeholder={
                configured
                  ? activeMode === 'agent'
                    ? t('chat.placeholderAgent')
                    : t('chat.placeholderChat')
                  : t('chat.placeholderNoKey')
              }
              className="max-h-40 min-h-[64px] w-full resize-none rounded-md border border-line bg-bg-base px-2.5 py-2 text-[13px] text-fg outline-none transition placeholder:text-fg-subtle focus:border-accent disabled:opacity-60"
            />
            {pickerOpen && (
              <div
                role="listbox"
                aria-label={t('chat.attachAria')}
                className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-64 overflow-y-auto rounded-lg border border-line bg-bg-elevated p-1 shadow-panel"
              >
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-[10px] text-fg-subtle">
                    {workspace ? t('chat.attachHeader') : t('chat.attachNoWorkspace')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(false)}
                    className="rounded p-0.5 text-fg-subtle hover:text-fg"
                    title={t('common.close')}
                  >
                    <Icon name="x" size={11} />
                  </button>
                </div>
                {workspace && pickerFiles.length === 0 ? (
                  <p className="px-2 py-3 text-[11px] text-fg-subtle">{t('chat.noFiles')}</p>
                ) : (
                  pickerFiles.map((file, index) => (
                    <button
                      key={file}
                      type="button"
                      role="option"
                      aria-selected={index === pickerIndex}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setPickerIndex(index)}
                      onClick={() => void attachWorkspaceFile(file)}
                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left transition-colors ${
                        index === pickerIndex ? 'bg-bg-hover' : ''
                      }`}
                    >
                      <Icon name="file-code" size={11} className="shrink-0 text-fg-subtle" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11.5px] text-fg">{basenameOf(file)}</span>
                        <span className="block truncate text-[10px] text-fg-subtle">{file}</span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setPickerOpen((prev) => !prev)
              setPickerQuery('')
              setPickerIndex(0)
            }}
            disabled={!workspace}
            title={t('chat.attachButton')}
            className="flex h-[64px] w-9 shrink-0 items-center justify-center rounded-md border border-line bg-bg-base font-mono text-[15px] text-fg-muted transition-colors hover:border-accent hover:text-fg disabled:opacity-40"
          >
            @
          </button>
          {streaming ? (
            <button type="button" onClick={() => cancelActiveRequest(true)} className="btn gap-1.5">
              <Icon name="x" size={13} />
              {t('chat.stop')}
            </button>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={!configured || !input.trim()}
              className="btn btn-primary gap-1.5 disabled:opacity-50"
            >
              <Icon name="send" size={13} />
              {t('chat.send')}
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[10.5px] text-fg-subtle">
          {t('chat.inputHint')}
        </p>
      </div>
    </aside>
    {createTarget && workspace && (
      <AiCreateFileDialog
        open
        workspacePath={workspace.path}
        defaultName={createTarget.name}
        language={createTarget.language}
        content={createTarget.content}
        onCreated={handleFileCreated}
        onClose={() => setCreateTarget(null)}
      />
    )}
    </>
  )
}
