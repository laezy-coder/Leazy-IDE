import { exec } from 'node:child_process'
import { promises as fsp, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { app, type WebContents } from 'electron'
import { EV } from '@shared/channels'
import { fail, ok } from '@shared/errors'
import type {
  AiAgentApprovalInput,
  AiAgentStep,
  AiChatMessage,
  ApiProvider,
  IpcResult,
} from '@shared/ipc.types'
import { isDangerousCommand } from '@shared/agent-policy'
import {
  applyPatchToFile,
  applyStructuredEdits,
  parseUnifiedPatch,
  type AgentPatchEdit,
} from '@shared/agent-patch'
import {
  AGENT_CHECKPOINT_MAX_FILE_BYTES,
  agentCheckpointsRoot,
  captureCheckpointFile,
  ensureAgentCheckpoint,
  pruneAgentCheckpoints,
} from '@shared/agent-checkpoint'
import { isPathAuthorized } from './workspace.service'
import { m } from '../i18n'
import * as fsService from './fs.service'
import * as searchService from './search.service'
import * as gitService from './git.service'
import * as approvalService from './agent-approval.service'
import * as agentRun from './agent-run.service'

const MAX_TOOL_TURNS = 8
const MAX_TOOL_CALLS = 20
const MAX_READ_CHARS = 60_000
const MAX_TOOL_RESULT_CHARS = 24_000
const MAX_STEP_OUTPUT_CHARS = 2_000
const MAX_WRITE_CHARS = 400_000
const MAX_APPROVAL_PREVIEW = 4_000
const MAX_COMMAND_CHARS = 4_000
const COMMAND_TIMEOUT_MS = 30_000
const MAX_COMMAND_OUTPUT = 20_000
const APPROVAL_TIMEOUT_MS = 5 * 60_000
const MAX_PATCH_FILES = 20
const MAX_PATCH_EDITS = 50

export interface AgentSecret {
  provider: ApiProvider
  baseUrl: string | null
  model: string | null
  key: string
}

interface ToolCall {
  id: string
  name: string
  args: Record<string, unknown>
  rawArguments: string
  argsError?: string
}

interface AgentAssistantMessage {
  role: 'assistant'
  content: string
  toolCalls: ToolCall[]
}

interface AgentToolMessage {
  role: 'tool'
  toolCallId: string
  name: string
  content: string
  isError?: boolean
}

type AgentMessage = AiChatMessage | AgentAssistantMessage | AgentToolMessage

interface ToolRunResult {
  text: string
  output: string
  isError?: boolean
}

interface PreparedTool {
  summary: string
  preview?: string
  needsApproval: boolean
  run: () => Promise<ToolRunResult>
  files?: string[]
  patchStats?: { added: number; removed: number }
  autoApproveEligible?: boolean
}

interface ToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  requiresApproval?: boolean
}

const PATH_PARAM = {
  type: 'string',
  description: '相对于工作区根目录的路径；工作区根目录使用 "."',
}

const AGENT_TOOLS: ToolDefinition[] = [
  {
    name: 'list_directory',
    description: '列出工作区中某个目录的直接子项（文件名、类型、大小）。',
    parameters: {
      type: 'object',
      properties: { path: PATH_PARAM },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_file',
    description: '读取工作区中的文本文件，可按行号截取片段。',
    parameters: {
      type: 'object',
      properties: {
        path: PATH_PARAM,
        startLine: { type: 'integer', description: '起始行，1 开始，可省略' },
        endLine: { type: 'integer', description: '结束行，包含该行，可省略' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_files',
    description: '在工作区中按字面文本搜索文件内容，返回文件路径、行号和匹配行。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '要搜索的文本，不使用正则' },
        includeGlob: { type: 'string', description: '可选的 include glob，如 **/*.ts' },
        maxResults: { type: 'integer', description: '最多返回的结果数，默认 30' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'write_file',
    description:
      '写入或覆盖工作区中的文件。适合新建文件或整文件重写；只改几处时请优先使用 apply_patch。执行前通常需要用户确认（自动批准规则除外）。',
    parameters: {
      type: 'object',
      properties: {
        path: PATH_PARAM,
        content: { type: 'string', description: '文件的完整新内容' },
      },
      required: ['path', 'content'],
      additionalProperties: false,
    },
    requiresApproval: true,
  },
  {
    name: 'apply_patch',
    description:
      '对工作区文件做定向修改，避免整文件覆盖。两种用法：1) 提供 path 与 edits（依次应用的 search/replace 块）；2) 提供 patch（unified diff，可包含多个文件）。上下文不匹配时会失败并返回可读错误。执行前通常需要用户确认（自动批准规则除外）。',
    parameters: {
      type: 'object',
      properties: {
        path: PATH_PARAM,
        edits: {
          type: 'array',
          description: '结构化替换块，依次应用；search 必须在文件中唯一，除非 all 为 true',
          items: {
            type: 'object',
            properties: {
              search: { type: 'string', description: '要查找的原文（包含足够上下文）' },
              replace: { type: 'string', description: '替换后的文本' },
              all: { type: 'boolean', description: '是否替换所有匹配，默认 false' },
            },
            required: ['search', 'replace'],
            additionalProperties: false,
          },
        },
        patch: {
          type: 'string',
          description: 'unified diff 文本，包含 ---/+++ 文件头与 @@ 块；可一次修改多个文件',
        },
      },
      additionalProperties: false,
    },
    requiresApproval: true,
  },
  {
    name: 'run_command',
    description: '在工作区根目录执行一条 shell 命令。执行前通常需要用户确认（自动批准规则除外）。',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: '要执行的命令' },
      },
      required: ['command'],
      additionalProperties: false,
    },
    requiresApproval: true,
  },
  {
    name: 'git_status',
    description: '查看工作区的 Git 分支、ahead/behind 与变更文件。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'git_diff',
    description: '查看工作区 Git 差异，可按文件路径或暂存区过滤。',
    parameters: {
      type: 'object',
      properties: {
        path: PATH_PARAM,
        staged: { type: 'boolean', description: '是否查看已暂存的差异' },
      },
      additionalProperties: false,
    },
  },
]

interface PendingApproval {
  requestId: string
  resolve: (approved: boolean) => void
  context: approvalService.ApprovalContext
}

const pendingApprovals = new Map<string, PendingApproval>()

function approvalKey(sender: WebContents, approvalId: string): string {
  return `${sender.id}:${approvalId}`
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function clampText(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, max)}\n${m('agentRuntime.truncated', { count: text.length })}`
}

function sendStep(sender: WebContents, requestId: string, step: AiAgentStep): void {
  if (sender.isDestroyed()) return
  sender.send(EV.aiAgentStep, { requestId, step })
  void agentRun.recordStep(requestId, step).catch(() => undefined)
}

function sendDelta(sender: WebContents, requestId: string, text: string): void {
  if (!text || sender.isDestroyed()) return
  sender.send(EV.aiDelta, { requestId, text })
}

function argString(args: Record<string, unknown>, key: string): string | null {
  const value = args[key]
  return typeof value === 'string' ? value : null
}

function argNumber(args: Record<string, unknown>, key: string): number | null {
  const value = args[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function argBoolean(args: Record<string, unknown>, key: string): boolean {
  return args[key] === true
}

/** 解析真实路径；目标尚不存在时沿最近的已存在父目录解析，防止符号链接越界。 */
function realPathOf(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    const parent = dirname(path)
    if (parent === path) return path
    return join(realPathOf(parent), basename(path))
  }
}

export function resolveAgentPath(
  root: string,
  input: unknown,
): { abs: string; rel: string } | { error: string } {
  if (typeof input !== 'string' || !input.trim()) return { error: m('agentRuntime.errMissingPath') }
  const abs = isAbsolute(input) ? resolve(input) : resolve(root, input)
  const realRoot = realPathOf(root)
  const realTarget = realPathOf(abs)
  const rel = relative(realRoot, realTarget)
  if (rel.startsWith('..') || isAbsolute(rel)) return { error: m('agentRuntime.errPathOutside') }
  if (!isPathAuthorized(abs)) return { error: m('agentRuntime.errPathUnauthorized') }
  return { abs, rel: rel === '' ? '.' : rel }
}

function toolStepTitle(call: ToolCall): string {
  const path = argString(call.args, 'path')
  switch (call.name) {
    case 'list_directory':
      return m('agentRuntime.titleListDir', { path: path || '.' })
    case 'read_file':
      return path
        ? m('agentRuntime.titleReadFile', { path })
        : m('agentRuntime.titleReadFileFallback')
    case 'search_files':
      return m('agentRuntime.titleSearch', { query: argString(call.args, 'query') ?? '' })
    case 'write_file':
      return path
        ? m('agentRuntime.titleWriteFile', { path })
        : m('agentRuntime.titleWriteFileFallback')
    case 'apply_patch': {
      const files = argString(call.args, 'path')
      return files
        ? m('agentRuntime.titleApplyPatch', { path: files })
        : m('agentRuntime.titleApplyPatchFallback')
    }
    case 'run_command':
      return m('agentRuntime.titleRunCommand')
    case 'git_status':
      return m('agentRuntime.titleGitStatus')
    case 'git_diff':
      return m('agentRuntime.titleGitDiff')
    default:
      return call.name
  }
}

function buildWritePreview(rel: string, before: string, after: string): string {
  const oldLines = before.split('\n')
  const newLines = after.split('\n')
  let prefix = 0
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1
  }
  let suffix = 0
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1
  }
  const removed = oldLines.slice(prefix, oldLines.length - suffix)
  const added = newLines.slice(prefix, newLines.length - suffix)
  const lines = [
    `--- ${rel}`,
    `+++ ${rel}`,
    `@@ -${prefix + 1},${removed.length} +${prefix + 1},${added.length} @@`,
    ...removed.slice(0, 40).map((line) => `-${line}`),
    ...added.slice(0, 40).map((line) => `+${line}`),
  ]
  if (removed.length > 40 || added.length > 40) lines.push(m('agentRuntime.previewTruncated'))
  return clampText(lines.join('\n'), MAX_APPROVAL_PREVIEW)
}

function checkpointBaseDir(): string {
  return agentCheckpointsRoot(app.getPath('userData'))
}

/**
 * 写入前确认文件大小在检查点上限内；否则回滚无法保证，直接拒绝。
 * 同时防止 readText 截断后把不完整内容写回。
 */
async function checkWritableSize(
  abs: string,
  incomingBytes?: number,
): Promise<string | null> {
  try {
    const st = await fsp.stat(abs)
    if (!st.isFile()) return m('agentRuntime.errNotRegularFile')
    if (st.size > AGENT_CHECKPOINT_MAX_FILE_BYTES) {
      return m('agentRuntime.errFileTooLarge', {
        bytes: st.size,
        limit: AGENT_CHECKPOINT_MAX_FILE_BYTES,
      })
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      return err instanceof Error ? err.message : String(err)
    }
  }
  const bytes = incomingBytes ?? 0
  if (bytes > AGENT_CHECKPOINT_MAX_FILE_BYTES) {
    return m('agentRuntime.errFileTooLarge', {
      bytes,
      limit: AGENT_CHECKPOINT_MAX_FILE_BYTES,
    })
  }
  return null
}

/**
 * 在写入前把文件原始字节记录到本次运行的检查点。
 * 无法记录时拒绝写入，避免出现无法回滚的改动。
 */
async function captureForRollback(
  requestId: string,
  root: string,
  abs: string,
  rel: string,
  incomingBytes?: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let content: Buffer | null = null
  try {
    content = await fsp.readFile(abs)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      return {
        ok: false,
        error: m('agentRuntime.errCheckpointRead', {
          error: err instanceof Error ? err.message : String(err),
        }),
      }
    }
  }
  const res = await captureCheckpointFile(
    checkpointBaseDir(),
    requestId,
    root,
    rel,
    content,
    incomingBytes,
  )
  if (!res.ok) return { ok: false, error: m('agentRuntime.errCheckpoint', { error: res.error }) }
  return { ok: true }
}

function validatePatchEdits(raw: unknown): { edits: AgentPatchEdit[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: m('agentRuntime.errMissingEdits') }
  }
  if (raw.length > MAX_PATCH_EDITS) {
    return { error: m('agentRuntime.errTooManyEdits', { count: MAX_PATCH_EDITS }) }
  }
  const edits: AgentPatchEdit[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      return { error: m('agentRuntime.errInvalidEdit') }
    }
    const item = entry as Record<string, unknown>
    if (
      typeof item.search !== 'string' ||
      typeof item.replace !== 'string' ||
      !item.search
    ) {
      return { error: m('agentRuntime.errInvalidEdit') }
    }
    edits.push({
      search: item.search,
      replace: item.replace,
      ...(item.all === true ? { all: true } : {}),
    })
  }
  return { edits }
}

interface PatchJob {
  abs: string
  rel: string
  before: string
  after: string
  added: number
  removed: number
}

async function prepareTool(
  call: ToolCall,
  root: string,
  requestId: string,
): Promise<PreparedTool | { error: string }> {
  if (call.argsError) return { error: m('agentRuntime.errArgsJson', { error: call.argsError }) }
  const definition = AGENT_TOOLS.find((tool) => tool.name === call.name)
  if (!definition) return { error: m('agentRuntime.errUnknownTool', { name: call.name }) }

  switch (call.name) {
    case 'list_directory': {
      const target = resolveAgentPath(root, argString(call.args, 'path') ?? '.')
      if ('error' in target) return target
      return {
        summary: m('agentRuntime.summaryListDir', { path: target.rel }),
        needsApproval: false,
        run: async () => {
          const res = await fsService.listDir({ path: target.abs, includeHidden: false })
          if (!res.ok) throw new Error(res.error.message)
          const shown = res.data.slice(0, 200)
          const lines = shown.map((entry) =>
            entry.type === 'directory'
              ? `d ${entry.name}/`
              : `f ${entry.name} (${entry.size} B)`,
          )
          const suffix = res.data.length > shown.length ? `\n${m('agentRuntime.entriesTruncated')}` : ''
          return {
            text: clampText(
              m('agentRuntime.listDirText', {
                path: target.rel,
                entries: lines.join('\n') || m('agentRuntime.emptyDir'),
              }) + suffix,
              MAX_TOOL_RESULT_CHARS,
            ),
            output: m('agentRuntime.itemCount', { count: res.data.length }),
          }
        },
      }
    }
    case 'read_file': {
      const target = resolveAgentPath(root, argString(call.args, 'path'))
      if ('error' in target) return target
      const start = argNumber(call.args, 'startLine')
      const end = argNumber(call.args, 'endLine')
      return {
        summary:
          start && end
            ? m('agentRuntime.summaryReadRange', { path: target.rel, start, end })
            : m('agentRuntime.titleReadFile', { path: target.rel }),
        needsApproval: false,
        run: async () => {
          const res = await fsService.readText({ path: target.abs })
          if (!res.ok) throw new Error(res.error.message)
          const allLines = res.data.content.split('\n')
          const from = start && start > 0 ? Math.floor(start) - 1 : 0
          const to =
            end && end > 0
              ? Math.min(Math.floor(end), allLines.length)
              : allLines.length
          const content = allLines.slice(from, to).join('\n')
          const text = clampText(
            m('agentRuntime.readText', {
              path: target.rel,
              count: allLines.length,
              truncated: res.data.truncated ? m('agentRuntime.readTruncatedSuffix') : '',
              content,
            }),
            MAX_READ_CHARS,
          )
          return {
            text,
            output: m('agentRuntime.readOutput', {
              path: target.rel,
              count: allLines.length,
            }),
          }
        },
      }
    }
    case 'search_files': {
      const query = argString(call.args, 'query')
      if (!query?.trim()) return { error: m('agentRuntime.errMissingQuery') }
      const includeGlob = argString(call.args, 'includeGlob') ?? undefined
      const maxResults = Math.min(Math.max(argNumber(call.args, 'maxResults') ?? 30, 1), 50)
      return {
        summary: m('agentRuntime.titleSearch', { query }),
        needsApproval: false,
        run: async () => {
          const res = await searchService.search({
            root,
            pattern: query,
            isRegex: false,
            caseSensitive: false,
            wholeWord: false,
            mode: 'content',
            includeGlob,
            maxResults,
          })
          if (!res.ok) throw new Error(res.error.message)
          const lines: string[] = []
          for (const item of res.data.items.slice(0, maxResults)) {
            const rel = relative(root, item.path)
            for (const match of item.matches.slice(0, 5)) {
              lines.push(`${rel}:${match.line}: ${match.preview.trim()}`)
            }
          }
          const text = lines.length > 0 ? lines.join('\n') : m('agentRuntime.noMatches')
          return {
            text: clampText(text, MAX_TOOL_RESULT_CHARS),
            output: m('agentRuntime.matchCount', { count: lines.length }),
          }
        },
      }
    }
    case 'write_file': {
      const target = resolveAgentPath(root, argString(call.args, 'path'))
      if ('error' in target) return target
      const content = argString(call.args, 'content')
      if (content === null) return { error: m('agentRuntime.errMissingContent') }
      if (content.length > MAX_WRITE_CHARS) return { error: m('agentRuntime.errWriteTooLong') }
      const sizeError = await checkWritableSize(
        target.abs,
        Buffer.byteLength(content, 'utf8'),
      )
      if (sizeError) return { error: sizeError }
      let before = ''
      const existing = await fsService.readText({ path: target.abs })
      if (existing.ok) before = existing.data.content
      const preview = buildWritePreview(target.rel, before, content)
      return {
        summary: before
          ? m('agentRuntime.summaryModifyFile', {
              path: target.rel,
              from: before.length,
              to: content.length,
            })
          : m('agentRuntime.summaryCreateFile', {
              path: target.rel,
              count: content.length,
            }),
        preview,
        needsApproval: true,
        autoApproveEligible: true,
        files: [target.rel],
        run: async () => {
          const captured = await captureForRollback(
            requestId,
            root,
            target.abs,
            target.rel,
            Buffer.byteLength(content, 'utf8'),
          )
          if (!captured.ok) throw new Error(captured.error)
          const res = await fsService.writeFile({ path: target.abs, content })
          if (!res.ok) throw new Error(res.error.message)
          return {
            text: m('agentRuntime.writeDoneText', { path: target.rel, count: content.length }),
            output: m('agentRuntime.writeDoneOutput', { path: target.rel }),
          }
        },
      }
    }
    case 'apply_patch': {
      const patchText = argString(call.args, 'patch')
      const editsRaw = call.args.edits
      if (patchText !== null && editsRaw !== undefined) {
        return { error: m('agentRuntime.errPatchAmbiguous') }
      }
      const jobs: PatchJob[] = []

      if (patchText !== null) {
        const parsed = parseUnifiedPatch(patchText)
        if (!parsed.ok) {
          return { error: m('agentRuntime.errPatchParse', { error: parsed.error }) }
        }
        if (parsed.files.length > MAX_PATCH_FILES) {
          return { error: m('agentRuntime.errTooManyPatchFiles', { count: MAX_PATCH_FILES }) }
        }
        const seen = new Set<string>()
        for (const file of parsed.files) {
          const target = resolveAgentPath(root, file.path)
          if ('error' in target) return { error: `${file.path}: ${target.error}` }
          if (seen.has(target.rel)) {
            return { error: m('agentRuntime.errDuplicatePatchPath', { path: target.rel }) }
          }
          seen.add(target.rel)
          const sizeError = await checkWritableSize(target.abs)
          if (sizeError) {
            return { error: m('agentRuntime.errPatchApply', { path: target.rel, error: sizeError }) }
          }
          const existing = await fsService.readText({ path: target.abs })
          let before = ''
          if (existing.ok) {
            before = existing.data.content
          } else if (existing.error.code !== 'E_NOT_FOUND') {
            return { error: existing.error.message }
          } else if (!file.created) {
            return {
              error: m('agentRuntime.errPatchMissingFile', { path: target.rel }),
            }
          }
          const applied = applyPatchToFile(before, file)
          if (!applied.ok) {
            return {
              error: m('agentRuntime.errPatchApply', {
                path: target.rel,
                error: applied.error,
              }),
            }
          }
          const afterSize = Buffer.byteLength(applied.result.content, 'utf8')
          if (afterSize > AGENT_CHECKPOINT_MAX_FILE_BYTES) {
            return {
              error: m('agentRuntime.errPatchApply', {
                path: target.rel,
                error: m('agentRuntime.errFileTooLarge', {
                  bytes: afterSize,
                  limit: AGENT_CHECKPOINT_MAX_FILE_BYTES,
                }),
              }),
            }
          }
          jobs.push({
            abs: target.abs,
            rel: target.rel,
            before,
            after: applied.result.content,
            added: applied.result.added,
            removed: applied.result.removed,
          })
        }
      } else {
        const target = resolveAgentPath(root, argString(call.args, 'path'))
        if ('error' in target) return target
        if (target.rel === '.') return { error: m('agentRuntime.errPatchNeedsFile') }
        const edits = validatePatchEdits(editsRaw)
        if ('error' in edits) return { error: edits.error }
        const sizeError = await checkWritableSize(target.abs)
        if (sizeError) {
          return { error: m('agentRuntime.errPatchApply', { path: target.rel, error: sizeError }) }
        }
        const existing = await fsService.readText({ path: target.abs })
        if (!existing.ok) {
          return { error: m('agentRuntime.errPatchMissingFile', { path: target.rel }) }
        }
        const applied = applyStructuredEdits(existing.data.content, edits.edits)
        if (!applied.ok) {
          return {
            error: m('agentRuntime.errPatchApply', {
              path: target.rel,
              error: applied.error,
            }),
          }
        }
        const afterSize = Buffer.byteLength(applied.result.content, 'utf8')
        if (afterSize > AGENT_CHECKPOINT_MAX_FILE_BYTES) {
          return {
            error: m('agentRuntime.errPatchApply', {
              path: target.rel,
              error: m('agentRuntime.errFileTooLarge', {
                bytes: afterSize,
                limit: AGENT_CHECKPOINT_MAX_FILE_BYTES,
              }),
            }),
          }
        }
        jobs.push({
          abs: target.abs,
          rel: target.rel,
          before: existing.data.content,
          after: applied.result.content,
          added: applied.result.added,
          removed: applied.result.removed,
        })
      }

      if (jobs.length === 0) return { error: m('agentRuntime.errPatchEmpty') }
      const totalAdded = jobs.reduce((sum, job) => sum + job.added, 0)
      const totalRemoved = jobs.reduce((sum, job) => sum + job.removed, 0)

      const summary =
        jobs.length === 1
          ? m('agentRuntime.summaryPatchFile', {
              path: jobs[0].rel,
              added: totalAdded,
              removed: totalRemoved,
            })
          : m('agentRuntime.summaryPatchFiles', {
              count: jobs.length,
              added: totalAdded,
              removed: totalRemoved,
            })
      const preview =
        patchText !== null
          ? clampText(patchText, MAX_APPROVAL_PREVIEW)
          : clampText(
              jobs.map((job) => buildWritePreview(job.rel, job.before, job.after)).join('\n\n'),
              MAX_APPROVAL_PREVIEW,
            )
      return {
        summary,
        preview,
        needsApproval: true,
        autoApproveEligible: true,
        files: jobs.map((job) => job.rel),
        patchStats: { added: totalAdded, removed: totalRemoved },
        run: async () => {
          // 审批期间文件可能被外部修改：写入前重新核对，避免用陈旧内容覆盖。
          for (const job of jobs) {
            const current = await fsService.readText({ path: job.abs })
            const now = current.ok ? current.data.content : ''
            if (!current.ok && current.error.code !== 'E_NOT_FOUND') {
              throw new Error(current.error.message)
            }
            if (now !== job.before) {
              throw new Error(m('agentRuntime.errPatchChanged', { path: job.rel }))
            }
          }
          for (const job of jobs) {
            const captured = await captureForRollback(
              requestId,
              root,
              job.abs,
              job.rel,
              Buffer.byteLength(job.after, 'utf8'),
            )
            if (!captured.ok) throw new Error(captured.error)
            const res = await fsService.writeFile({ path: job.abs, content: job.after })
            if (!res.ok) throw new Error(res.error.message)
          }
          return {
            text: m('agentRuntime.patchDoneText', {
              count: jobs.length,
              files: jobs.map((job) => job.rel).join(', '),
              added: totalAdded,
              removed: totalRemoved,
            }),
            output: m('agentRuntime.patchDoneOutput', {
              count: jobs.length,
              added: totalAdded,
              removed: totalRemoved,
            }),
          }
        },
      }
    }
    case 'run_command': {
      const command = argString(call.args, 'command')
      if (!command?.trim()) return { error: m('agentRuntime.errMissingCommand') }
      if (command.length > MAX_COMMAND_CHARS) return { error: m('agentRuntime.errCommandTooLong') }
      return {
        summary: m('agentRuntime.titleRunCommand'),
        preview: m('agentRuntime.commandPreview', { command, root }),
        needsApproval: true,
        run: () =>
          new Promise<ToolRunResult>((resolvePromise) => {
            exec(
              command,
              {
                cwd: root,
                timeout: COMMAND_TIMEOUT_MS,
                maxBuffer: 2 * 1024 * 1024,
                windowsHide: true,
                encoding: 'utf8',
              },
              (error, stdout, stderr) => {
                const output = clampText(
                  [stdout?.trim(), stderr?.trim(), error?.message]
                    .filter(Boolean)
                    .join('\n') || m('agentRuntime.commandNoOutput'),
                  MAX_COMMAND_OUTPUT,
                )
                if (error) {
                  const code =
                    typeof error.code === 'number' || typeof error.code === 'string'
                      ? error.code
                      : 'error'
                  resolvePromise({
                    text: m('agentRuntime.commandResult', {
                      command,
                      code,
                      timeout: error.killed ? m('agentRuntime.commandTimeoutSuffix') : '',
                      output,
                    }),
                    output: m('agentRuntime.commandFailedOutput', { code }),
                    isError: true,
                  })
                  return
                }
                resolvePromise({
                  text: m('agentRuntime.commandResult', {
                    command,
                    code: 0,
                    timeout: '',
                    output,
                  }),
                  output: m('agentRuntime.commandDoneOutput'),
                })
              },
            )
          }),
      }
    }
    case 'git_status': {
      return {
        summary: m('agentRuntime.titleGitStatus'),
        needsApproval: false,
        run: async () => {
          const res = await gitService.status({ cwd: root })
          if (!res.ok) throw new Error(res.error.message)
          const data = res.data
          if (!data.isRepo) {
            return { text: m('agentRuntime.notGitRepoText'), output: m('agentRuntime.notGitRepoOutput') }
          }
          const files = data.files
            .slice(0, 100)
            .map((file) => `${file.staged ? 'S' : ' '}${file.indexStatus}${file.workStatus} ${file.path}`)
          const text = [
            m('agentRuntime.gitBranch', { branch: data.branch }),
            `ahead: ${data.ahead} / behind: ${data.behind}`,
            m('agentRuntime.gitChanges', { count: data.files.length }),
            files.join('\n') || m('agentRuntime.gitNone'),
          ].join('\n')
          return {
            text: clampText(text, MAX_TOOL_RESULT_CHARS),
            output: m('agentRuntime.gitChangedCount', { count: data.files.length }),
          }
        },
      }
    }
    case 'git_diff': {
      const path = argString(call.args, 'path')
      let relPath: string | undefined
      if (path) {
        const target = resolveAgentPath(root, path)
        if ('error' in target) return target
        relPath = target.rel
      }
      const staged = argBoolean(call.args, 'staged')
      return {
        summary: staged
          ? m('agentRuntime.summaryGitDiffStaged')
          : m('agentRuntime.summaryGitDiff'),
        needsApproval: false,
        run: async () => {
          const res = await gitService.diff({ cwd: root, path: relPath, staged })
          if (!res.ok) throw new Error(res.error.message)
          const text = res.data.trim() || m('agentRuntime.noDiff')
          return {
            text: clampText(text, MAX_COMMAND_OUTPUT),
            output: m('agentRuntime.gitDiffOutput'),
          }
        },
      }
    }
    default:
      return { error: m('agentRuntime.errNotImplemented', { name: call.name }) }
  }
}

function requestApproval(
  sender: WebContents,
  requestId: string,
  signal: AbortSignal,
  approvalId: string,
  context: approvalService.ApprovalContext,
): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)
  return new Promise((resolvePromise) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = (approved: boolean): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      pendingApprovals.delete(approvalKey(sender, approvalId))
      resolvePromise(approved)
    }
    const onAbort = (): void => finish(false)
    timer = setTimeout(() => finish(false), APPROVAL_TIMEOUT_MS)
    signal.addEventListener('abort', onAbort, { once: true })
    pendingApprovals.set(approvalKey(sender, approvalId), { requestId, resolve: finish, context })
  })
}

/** 渲染层确认或拒绝 Agent 的一次工具调用。 */
export async function resolveApproval(
  sender: WebContents,
  input: AiAgentApprovalInput,
): Promise<IpcResult<void>> {
  if (
    !input ||
    typeof input.requestId !== 'string' ||
    typeof input.approvalId !== 'string' ||
    typeof input.approved !== 'boolean'
  ) {
    return fail('E_INTERNAL', m('agentRuntime.errInvalidApproval'))
  }
  const entry = pendingApprovals.get(approvalKey(sender, input.approvalId))
  if (!entry || entry.requestId !== input.requestId) {
    return fail('E_NOT_FOUND', m('agentRuntime.errApprovalGone'))
  }
  if (
    input.approved &&
    (input.remember === 'session' || input.remember === 'always')
  ) {
    await approvalService.rememberApproval(entry.context, input.remember)
  }
  entry.resolve(input.approved)
  return ok(undefined)
}

/** 取消某个请求时，把它挂起的审批全部按拒绝处理，避免 Agent 卡住。 */
export function cancelApprovals(sender: WebContents, requestId: string): void {
  const prefix = `${sender.id}:`
  for (const [key, entry] of pendingApprovals) {
    if (!key.startsWith(prefix) || entry.requestId !== requestId) continue
    pendingApprovals.delete(key)
    entry.resolve(false)
  }
}

function parseToolArgs(raw: string): { args: Record<string, unknown>; error?: string } {
  if (!raw.trim()) return { args: {} }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { args: parsed as Record<string, unknown> }
    }
    return { args: {}, error: m('agentRuntime.errArgsObject') }
  } catch (err) {
    return { args: {}, error: err instanceof Error ? err.message : String(err) }
  }
}

interface ProviderRequest {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

function buildAgentRequest(
  secret: AgentSecret,
  model: string,
  systemPrompt: string,
  messages: AgentMessage[],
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
        max_tokens: 16_000,
        system: systemPrompt,
        messages: toAnthropicMessages(messages),
        stream: true,
        tools: AGENT_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.parameters,
        })),
      },
    }
  }

  const root = (secret.provider === 'openai' ? 'https://api.openai.com/v1' : secret.baseUrl ?? '')
    .trim()
    .replace(/\/+$/, '')
  if (!root) throw new Error(m('agentRuntime.errCustomUrl'))
  const url = root.endsWith('/chat/completions') ? root : `${root}/chat/completions`

  return {
    url,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${secret.key}`,
    },
    body: {
      model,
      messages: toOpenAiMessages(systemPrompt, messages),
      stream: true,
      tools: AGENT_TOOLS.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      })),
    },
  }
}

function toAnthropicMessages(messages: AgentMessage[]): unknown[] {
  const out: Array<{ role: 'user' | 'assistant'; content: unknown }> = []
  let pendingToolResults: Array<Record<string, unknown>> = []
  const flushToolResults = (): void => {
    if (pendingToolResults.length === 0) return
    out.push({ role: 'user', content: pendingToolResults })
    pendingToolResults = []
  }

  for (const message of messages) {
    if (message.role === 'tool') {
      pendingToolResults.push({
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
        ...(message.isError ? { is_error: true } : {}),
      })
      continue
    }
    flushToolResults()
    if (message.role === 'user') {
      out.push({ role: 'user', content: message.content })
      continue
    }
    if ('toolCalls' in message) {
      const blocks: Array<Record<string, unknown>> = []
      if (message.content.trim()) blocks.push({ type: 'text', text: message.content })
      for (const call of message.toolCalls) {
        blocks.push({
          type: 'tool_use',
          id: call.id,
          name: call.name,
          input: call.args,
        })
      }
      out.push({ role: 'assistant', content: blocks })
      continue
    }
    out.push({ role: 'assistant', content: message.content })
  }
  flushToolResults()
  return out
}

function toOpenAiMessages(systemPrompt: string, messages: AgentMessage[]): unknown[] {
  const out: Array<Record<string, unknown>> = [{ role: 'system', content: systemPrompt }]
  for (const message of messages) {
    if (message.role === 'tool') {
      out.push({
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      })
      continue
    }
    if (message.role === 'user') {
      out.push({ role: 'user', content: message.content })
      continue
    }
    if ('toolCalls' in message) {
      out.push({
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: {
            name: call.name,
            arguments: JSON.stringify(call.args),
          },
        })),
      })
      continue
    }
    out.push({ role: 'assistant', content: message.content })
  }
  return out
}

interface TurnResult {
  text: string
  toolCalls: ToolCall[]
}

async function streamTurn(
  sender: WebContents,
  requestId: string,
  secret: AgentSecret,
  model: string,
  systemPrompt: string,
  messages: AgentMessage[],
  signal: AbortSignal,
): Promise<TurnResult> {
  const request = buildAgentRequest(secret, model, systemPrompt, messages)
  const response = await fetch(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(request.body),
    signal,
  })
  if (!response.ok) {
    let detail = ''
    try {
      const text = await response.text()
      try {
        const parsed = JSON.parse(text) as { error?: { message?: unknown }; message?: unknown }
        const message = parsed.error?.message ?? parsed.message
        detail = typeof message === 'string' ? message : text.trim()
      } catch {
        detail = text.trim()
      }
    } catch {
      detail = ''
    }
    throw new Error(
      detail
        ? detail.slice(0, 500)
        : m('agentRuntime.errHttp', { status: response.status }),
    )
  }
  if (!response.body) throw new Error(m('agentRuntime.errNoBody'))

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false
  let text = ''
  const anthropicBlocks = new Map<
    number,
    { type: string; id: string; name: string; json: string }
  >()
  const openAiTools = new Map<number, { id: string; name: string; args: string }>()

  const handleRecord = (record: Record<string, unknown>): void => {
    if (record.type === 'error') {
      const error = record.error as { message?: unknown } | undefined
      throw new Error(typeof error?.message === 'string' ? error.message : m('agentRuntime.errService'))
    }
    if (record.error) {
      const error = record.error as { message?: unknown }
      throw new Error(typeof error?.message === 'string' ? error.message : m('agentRuntime.errService'))
    }

    if (secret.provider === 'anthropic') {
      if (record.type === 'content_block_start') {
        const index = typeof record.index === 'number' ? record.index : 0
        const block = record.content_block as
          | { type?: unknown; id?: unknown; name?: unknown }
          | undefined
        anthropicBlocks.set(index, {
          type: typeof block?.type === 'string' ? block.type : 'text',
          id: typeof block?.id === 'string' ? block.id : '',
          name: typeof block?.name === 'string' ? block.name : '',
          json: '',
        })
        return
      }
      if (record.type === 'content_block_delta') {
        const index = typeof record.index === 'number' ? record.index : 0
        const delta = record.delta as
          | { type?: unknown; text?: unknown; partial_json?: unknown }
          | undefined
        if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
          text += delta.text
          sendDelta(sender, requestId, delta.text)
        }
        if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
          const block = anthropicBlocks.get(index)
          if (block) block.json += delta.partial_json
        }
        return
      }
      if (record.type === 'message_stop') finished = true
      return
    }

    const choices = record.choices
    const choice = Array.isArray(choices)
      ? (choices[0] as Record<string, unknown> | undefined)
      : undefined
    const delta = choice?.delta as Record<string, unknown> | undefined
    if (typeof delta?.content === 'string') {
      text += delta.content
      sendDelta(sender, requestId, delta.content)
    }
    const toolCalls = delta?.tool_calls
    if (Array.isArray(toolCalls)) {
      for (const raw of toolCalls) {
        if (!raw || typeof raw !== 'object') continue
        const item = raw as Record<string, unknown>
        const index = typeof item.index === 'number' ? item.index : openAiTools.size
        const existing = openAiTools.get(index) ?? { id: '', name: '', args: '' }
        if (typeof item.id === 'string' && item.id) existing.id = item.id
        const fn = item.function as
          | { name?: unknown; arguments?: unknown }
          | undefined
        if (typeof fn?.name === 'string' && fn.name) existing.name = fn.name
        if (typeof fn?.arguments === 'string') existing.args += fn.arguments
        openAiTools.set(index, existing)
      }
    }
  }

  const handleLine = (rawLine: string): void => {
    const line = rawLine.replace(/\r$/, '')
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data) return
    if (data === '[DONE]') {
      finished = true
      return
    }
    let record: unknown
    try {
      record = JSON.parse(data)
    } catch {
      return
    }
    if (record && typeof record === 'object') handleRecord(record as Record<string, unknown>)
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

  const toolCalls: ToolCall[] =
    secret.provider === 'anthropic'
      ? [...anthropicBlocks.entries()]
          .filter(([, block]) => block.type === 'tool_use')
          .map(([index, block]) => {
            const parsed = parseToolArgs(block.json)
            return {
              id: block.id || makeId(`tool${index}`),
              name: block.name,
              args: parsed.args,
              rawArguments: block.json,
              argsError: parsed.error,
            }
          })
          .filter((call) => call.name)
      : [...openAiTools.entries()]
          .sort(([a], [b]) => a - b)
          .map(([index, tool]) => {
            const parsed = parseToolArgs(tool.args)
            return {
              id: tool.id || makeId(`tool${index}`),
              name: tool.name,
              args: parsed.args,
              rawArguments: tool.args,
              argsError: parsed.error,
            }
          })
          .filter((call) => call.name)

  return { text, toolCalls }
}

export interface AgentRunInput {
  sender: WebContents
  requestId: string
  secret: AgentSecret
  model: string
  messages: AiChatMessage[]
  systemPrompt: string
  workspacePath: string
  signal: AbortSignal
}

/** 运行 Agent 工具循环，返回最终文本；工具步骤通过 ai:agent-step 推送。 */
export async function runAgent(input: AgentRunInput): Promise<string> {
  const root = resolve(input.workspacePath)
  if (!isPathAuthorized(root)) throw new Error(m('agentRuntime.errAgentWorkspace'))

  const checkpointsDir = checkpointBaseDir()
  const checkpoint = await ensureAgentCheckpoint(checkpointsDir, input.requestId, root)
  if (!checkpoint.ok) {
    console.warn('[agent] checkpoint unavailable:', checkpoint.error)
  }
  void pruneAgentCheckpoints(checkpointsDir)
  await agentRun.beginRun({
    runId: input.requestId,
    workspacePath: root,
    messages: input.messages,
    hasCheckpoint: checkpoint.ok,
  })

  const messages: AgentMessage[] = input.messages.map((message) => ({ ...message }))
  let finalText = ''
  let toolCallCount = 0

  for (let turn = 0; turn < MAX_TOOL_TURNS; turn += 1) {
    if (input.signal.aborted) throw new Error(m('agentRuntime.errStopped'))
    if (turn > 0 && finalText && !finalText.endsWith('\n')) {
      finalText += '\n'
      sendDelta(input.sender, input.requestId, '\n')
    }

    const result = await streamTurn(
      input.sender,
      input.requestId,
      input.secret,
      input.model,
      input.systemPrompt,
      messages,
      input.signal,
    )
    if (result.text) finalText += result.text
    if (result.toolCalls.length === 0) {
      return finalText.trim() || m('agentRuntime.agentDone')
    }

    messages.push({
      role: 'assistant',
      content: result.text,
      toolCalls: result.toolCalls,
    })

    for (const call of result.toolCalls) {
      if (input.signal.aborted) throw new Error(m('agentRuntime.errStopped'))
      toolCallCount += 1
      if (toolCallCount > MAX_TOOL_CALLS) {
        return `${finalText}\n\n${m('agentRuntime.maxToolCalls')}`.trim()
      }

      const stepId = makeId('step')
      const baseStep = {
        id: stepId,
        tool: call.name,
        title: toolStepTitle(call),
      }
      const prepared = await prepareTool(call, root, input.requestId)
      if ('error' in prepared) {
        sendStep(input.sender, input.requestId, {
          ...baseStep,
          status: 'error',
          detail: prepared.error,
        })
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: m('agentRuntime.toolCallFailed', { error: prepared.error }),
          isError: true,
        })
        continue
      }

      const stepMeta = {
        ...(prepared.files ? { files: prepared.files } : {}),
        ...(prepared.patchStats ? { patchStats: prepared.patchStats } : {}),
      }

      sendStep(input.sender, input.requestId, {
        ...baseStep,
        ...stepMeta,
        status: 'running',
        detail: prepared.summary,
      })

      let approved = true
      let autoApproved = false
      if (prepared.needsApproval) {
        const approvalContext: approvalService.ApprovalContext = {
          tool: call.name,
          workspacePath: root,
          command:
            call.name === 'run_command'
              ? argString(call.args, 'command') ?? undefined
              : undefined,
          path: argString(call.args, 'path') ?? undefined,
        }
        const autoApproveEligible =
          prepared.autoApproveEligible ?? approvalService.canRememberApproval(approvalContext)
        const matched = await approvalService.matchAutoApproveRule(approvalContext)
        if (matched) {
          autoApproved = true
          sendStep(input.sender, input.requestId, {
            ...baseStep,
            ...stepMeta,
            status: 'running',
            detail: prepared.summary,
            autoApproved: true,
            autoApproveEligible,
          })
        } else {
          const approvalId = makeId('approval')
          sendStep(input.sender, input.requestId, {
            ...baseStep,
            ...stepMeta,
            status: 'awaiting-approval',
            detail: prepared.summary,
            preview: prepared.preview,
            approvalId,
            autoApproveEligible,
          })
          approved = await requestApproval(
            input.sender,
            input.requestId,
            input.signal,
            approvalId,
            approvalContext,
          )
          if (!approved) {
            sendStep(input.sender, input.requestId, {
              ...baseStep,
              ...stepMeta,
              status: 'denied',
              detail: prepared.summary,
              output: input.signal.aborted
                ? m('agentRuntime.errStopped')
                : m('agentRuntime.deniedOutput'),
            })
            messages.push({
              role: 'tool',
              toolCallId: call.id,
              name: call.name,
              content: input.signal.aborted
                ? m('agentRuntime.stoppedNote')
                : m('agentRuntime.deniedNote'),
              isError: true,
            })
            if (input.signal.aborted) throw new Error(m('agentRuntime.errStopped'))
            continue
          }
          sendStep(input.sender, input.requestId, {
            ...baseStep,
            ...stepMeta,
            status: 'running',
            detail: prepared.summary,
          })
        }
      }

      try {
        const executed = await prepared.run()
        sendStep(input.sender, input.requestId, {
          ...baseStep,
          ...stepMeta,
          status: executed.isError ? 'error' : 'done',
          detail: prepared.summary,
          output: clampText(executed.output, MAX_STEP_OUTPUT_CHARS),
          ...(autoApproved ? { autoApproved: true } : {}),
        })
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: executed.text,
          isError: executed.isError,
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        sendStep(input.sender, input.requestId, {
          ...baseStep,
          ...stepMeta,
          status: 'error',
          detail: prepared.summary,
          output: clampText(message, MAX_STEP_OUTPUT_CHARS),
          ...(autoApproved ? { autoApproved: true } : {}),
        })
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          content: m('agentRuntime.toolExecFailed', { error: message }),
          isError: true,
        })
      }
    }
  }

  return `${finalText}\n\n${m('agentRuntime.maxRounds')}`.trim()
}
