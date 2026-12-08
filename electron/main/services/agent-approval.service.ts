import { ok, fail } from '@shared/errors'
import {
  findAutoApproveRule,
  isAgentApprovalTool,
  isDangerousCommand,
  normalizeAgentWorkspaceKey,
  parseAgentAutoApproveRules,
  type AgentApprovalRequest,
  type AgentAutoApproveRule,
  type AgentRuleMatch,
  type AgentRuleScope,
} from '@shared/agent-policy'
import type {
  AgentApprovalRuleInput,
  IpcResult,
} from '@shared/ipc.types'
import * as persistence from './persistence.service'
import { m } from '../i18n'

const RULES_KEY = 'agent.approval.rules.v1'
const MAX_RULES = 100
const MAX_RULE_VALUE = 512

/** “本次会话允许”只存在内存中，应用退出即失效。 */
let sessionRules: AgentAutoApproveRule[] = []
let writeQueue: Promise<unknown> = Promise.resolve()

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn)
  writeQueue = next.catch(() => undefined)
  return next
}

function makeRuleId(): string {
  return `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

async function loadPersistedRules(): Promise<AgentAutoApproveRule[]> {
  const res = await persistence.getSetting(RULES_KEY)
  if (!res.ok) return []
  return parseAgentAutoApproveRules(res.data)
}

async function savePersistedRules(rules: AgentAutoApproveRule[]): Promise<IpcResult<void>> {
  const res = await persistence.setSetting(RULES_KEY, JSON.stringify(rules.slice(0, MAX_RULES)))
  if (!res.ok) return fail(res.error.code, res.error.message)
  return ok(undefined)
}

function ruleIdentity(rule: AgentAutoApproveRule): string {
  return [
    rule.tool,
    rule.scope,
    normalizeAgentWorkspaceKey(rule.workspacePath),
    rule.match,
    rule.value,
  ].join('|')
}

function buildRuleInput(input: AgentApprovalRuleInput): { rule: AgentAutoApproveRule } | { error: string } {
  if (!input || !isAgentApprovalTool(input.tool)) return { error: m('agentRules.errTool') }
  const scope: AgentRuleScope =
    input.scope === 'global' || input.scope === 'session' || input.scope === 'workspace'
      ? input.scope
      : 'workspace'
  const match: AgentRuleMatch = input.match === 'prefix' ? 'prefix' : 'exact'
  const workspacePath =
    scope === 'global'
      ? null
      : typeof input.workspacePath === 'string' && input.workspacePath.trim()
        ? input.workspacePath.trim()
        : null
  if (scope !== 'global' && !workspacePath) return { error: m('agentRules.errWorkspace') }

  let value = ''
  if (input.tool === 'run_command') {
    const raw = typeof input.value === 'string' ? input.value : input.command ?? ''
    value = raw.trim()
    if (!value) return { error: m('agentRules.errCommand') }
    if (value.length > MAX_RULE_VALUE) return { error: m('agentRules.errCommandLong') }
    if (isDangerousCommand(value)) return { error: m('agentRules.errDangerous') }
  }

  return {
    rule: {
      id: makeRuleId(),
      tool: input.tool,
      scope,
      workspacePath,
      match,
      value,
      createdAt: Date.now(),
    },
  }
}

export async function listApprovalRules(): Promise<IpcResult<AgentAutoApproveRule[]>> {
  const rules = await loadPersistedRules()
  return ok(rules)
}

export async function addApprovalRule(
  input: AgentApprovalRuleInput,
): Promise<IpcResult<AgentAutoApproveRule>> {
  const built = buildRuleInput(input)
  if ('error' in built) return fail('E_INTERNAL', built.error)
  const rule = built.rule

  if (rule.scope === 'session') {
    if (!sessionRules.some((item) => ruleIdentity(item) === ruleIdentity(rule))) {
      sessionRules.push(rule)
    }
    return ok(rule)
  }

  return enqueue(async () => {
    const rules = await loadPersistedRules()
    const existing = rules.find((item) => ruleIdentity(item) === ruleIdentity(rule))
    if (existing) return ok(existing)
    if (rules.length >= MAX_RULES) return fail('E_TOO_LARGE', m('agentRules.errTooMany'))
    const res = await savePersistedRules([...rules, rule])
    if (!res.ok) return fail(res.error.code, res.error.message)
    return ok(rule)
  })
}

export async function removeApprovalRule(id: string): Promise<IpcResult<void>> {
  if (typeof id !== 'string' || !id) return fail('E_INTERNAL', m('agentRules.errInvalidId'))
  sessionRules = sessionRules.filter((rule) => rule.id !== id)
  return enqueue(async () => {
    const rules = await loadPersistedRules()
    const next = rules.filter((rule) => rule.id !== id)
    if (next.length === rules.length) return ok(undefined)
    return savePersistedRules(next)
  })
}

/** 供主进程内部测试/退出时清理会话规则。 */
export function clearSessionRules(): void {
  sessionRules = []
}

export function listSessionRules(): AgentAutoApproveRule[] {
  return [...sessionRules]
}

/** 判断某个工具调用是否可以跳过审批。 */
export async function matchAutoApproveRule(
  request: AgentApprovalRequest,
): Promise<AgentAutoApproveRule | null> {
  const persisted = await loadPersistedRules()
  return findAutoApproveRule([...sessionRules, ...persisted], request)
}

export interface ApprovalContext {
  tool: string
  workspacePath: string
  command?: string
  path?: string
}

/**
 * 用户在审批卡片上选择“本次会话允许 / 始终允许”后写入规则。
 * 危险命令与无效输入不会写入；审批本身仍然生效。
 */
export async function rememberApproval(
  context: ApprovalContext,
  remember: 'session' | 'always',
): Promise<void> {
  if (!isAgentApprovalTool(context.tool)) return
  const value = context.tool === 'run_command' ? (context.command ?? '').trim() : ''
  if (context.tool === 'run_command') {
    if (!value || isDangerousCommand(value)) return
  }
  await addApprovalRule({
    tool: context.tool,
    scope: remember === 'session' ? 'session' : 'workspace',
    workspacePath: context.workspacePath,
    value,
    match: 'exact',
  })
}

/** 供审批流程判断某个工具能否提供“始终允许”选项。 */
export function canRememberApproval(context: ApprovalContext): boolean {
  if (!isAgentApprovalTool(context.tool)) return false
  if (context.tool !== 'run_command') return true
  const command = (context.command ?? '').trim()
  return Boolean(command) && !isDangerousCommand(command)
}
