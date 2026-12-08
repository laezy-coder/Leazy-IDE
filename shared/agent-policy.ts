// Agent 自动批准规则与危险命令识别。
// 纯函数模块：主进程与单元测试共用，不依赖 Electron。

export type AgentApprovalTool = 'write_file' | 'apply_patch' | 'run_command'
export type AgentRuleScope = 'global' | 'workspace' | 'session'
export type AgentRuleMatch = 'exact' | 'prefix'

export interface AgentAutoApproveRule {
  id: string
  tool: AgentApprovalTool
  scope: AgentRuleScope
  /** workspace / session 规则的归属工作区；global 为 null。 */
  workspacePath: string | null
  match: AgentRuleMatch
  /** run_command 的命令或前缀；文件类工具为空字符串。 */
  value: string
  createdAt: number
}

export interface AgentApprovalRequest {
  tool: string
  workspacePath: string
  command?: string
  path?: string
}

export const AGENT_APPROVAL_TOOLS: readonly AgentApprovalTool[] = [
  'write_file',
  'apply_patch',
  'run_command',
]

export function isAgentApprovalTool(value: unknown): value is AgentApprovalTool {
  return (
    value === 'write_file' || value === 'apply_patch' || value === 'run_command'
  )
}

export function isAgentRuleScope(value: unknown): value is AgentRuleScope {
  return value === 'global' || value === 'workspace' || value === 'session'
}

const IS_WINDOWS = typeof process !== 'undefined' && process.platform === 'win32'

/** 工作区比较使用规范化路径（Windows 不区分大小写，斜杠统一）。 */
export function normalizeAgentWorkspaceKey(path: string | null | undefined): string {
  if (!path) return ''
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '')
  return IS_WINDOWS ? normalized.toLowerCase() : normalized
}

interface DangerousPattern {
  re: RegExp
  reason: string
}

// 规则只做“永不自动批准”的底线拦截，并不是命令沙箱：
// 命令仍以工作区为 cwd 执行，能够访问工作区之外的绝对路径。
const DANGEROUS_PATTERNS: DangerousPattern[] = [
  // 删除 / 破坏磁盘
  { re: /\brm\s+(?:-[a-z]*[rf][a-z]*\b|--recursive\b|--force\b)/, reason: '删除' },
  { re: /\b(?:del|erase)\b[^;&|\n]*\/[fsq]\b/, reason: '删除' },
  { re: /\b(?:rmdir|rd)\b[^;&|\n]*\/s\b/, reason: '删除' },
  { re: /\bremove-item\b[^;&|\n]*-recurse\b/, reason: '删除' },
  { re: /\b(?:format(?:\.com)?\s+[a-z]:|diskpart|mkfs(?:\.\w+)?)\b/, reason: '磁盘操作' },
  { re: /\bdd\s+if=/, reason: '磁盘操作' },
  // 提权 / 系统配置
  { re: /\b(?:sudo|doas|runas)\b/, reason: '提权' },
  { re: /\bstart-process\b[^;&|\n]*-verb\s+runas\b/, reason: '提权' },
  { re: /\b(?:takeown|icacls|set-executionpolicy)\b/, reason: '系统权限' },
  { re: /\bnet\s+localgroup\s+administrators\b/, reason: '系统权限' },
  { re: /\breg\s+(?:add|delete)\b/, reason: '注册表' },
  { re: /\bsc\s+(?:config|create|delete)\b/, reason: '系统服务' },
  // Git / 发布
  {
    re: /\bgit\b[^;&|\n]*\b(?:push|reset\s+--hard|clean\s+-[a-z]*f[a-z]*|branch\s+-d|checkout\s+--\s+\.|restore\s+\.|filter-branch)(?=\s|$|[;&|])/,
    reason: 'Git 破坏性操作',
  },
  { re: /\b(?:npm|yarn|pnpm)\s+publish\b/, reason: '发布' },
  { re: /\b(?:docker|podman)\s+push\b/, reason: '发布' },
  { re: /\bgh\s+release\b/, reason: '发布' },
  { re: /\btwine\s+upload\b/, reason: '发布' },
  // 远程脚本 / 编码执行
  {
    re: /\|\s*(?:sudo\s+)?(?:ba|z|k|c|tc)?sh\b/,
    reason: '管道执行脚本',
  },
  { re: /\|\s*(?:pwsh|powershell|iex|invoke-expression)\b/, reason: '管道执行脚本' },
  {
    re: /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^;&|\n]*\|\s*(?:iex|invoke-expression)\b/,
    reason: '远程脚本',
  },
  {
    re: /\bpowershell(?:\.exe)?\b[^;&|\n]*(?:-enc|-encodedcommand)\b/,
    reason: '编码执行',
  },
  { re: /\bcertutil\b[^;&|\n]*-urlcache\b/, reason: '远程下载' },
  { re: /\bbitsadmin\b[^;&|\n]*\/transfer\b/, reason: '远程下载' },
  // 关机 / 数据库
  { re: /\b(?:shutdown|reboot|poweroff|halt)\b/, reason: '关机' },
  { re: /\b(?:stop-computer|restart-computer|bcdedit)\b/, reason: '系统' },
  { re: /\bchmod\s+(?:-r\s+)?(?:777|a\+rwx)\b/, reason: '权限' },
  { re: /\b(?:drop\s+(?:database|table)|truncate\s+table)\b/, reason: '数据库破坏' },
]

function normalizeCommand(command: string): string {
  return command.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 返回危险原因；null 表示未命中底线规则（不代表命令安全）。 */
export function describeDangerousCommand(command: string): string | null {
  if (typeof command !== 'string' || !command.trim()) return null
  const normalized = normalizeCommand(command)
  for (const pattern of DANGEROUS_PATTERNS) {
    if (pattern.re.test(normalized)) return pattern.reason
  }
  return null
}

export function isDangerousCommand(command: string): boolean {
  return describeDangerousCommand(command) !== null
}

export function commandMatchesRule(command: string, rule: AgentAutoApproveRule): boolean {
  const value = rule.value.trim()
  if (!value) return false
  const normalized = command.trim()
  return rule.match === 'exact' ? normalized === value : normalized.startsWith(value)
}

/** 前缀规则不允许顺带执行命令链或管道，避免“白名单前缀 + 任意追加”。 */
export function hasCommandChain(command: string): boolean {
  return /[;&|`]|\$\(|\r|\n/.test(command)
}

function ruleAppliesToWorkspace(rule: AgentAutoApproveRule, workspaceKey: string): boolean {
  if (rule.scope === 'global') return true
  return normalizeAgentWorkspaceKey(rule.workspacePath) === workspaceKey
}

/**
 * 找出可自动批准的规则。文件类工具只按工具 + 作用域匹配；
 * 调用方必须在此之前完成 resolveAgentPath / isPathAuthorized 校验。
 */
export function findAutoApproveRule(
  rules: readonly AgentAutoApproveRule[],
  request: AgentApprovalRequest,
): AgentAutoApproveRule | null {
  if (!isAgentApprovalTool(request.tool)) return null
  const workspaceKey = normalizeAgentWorkspaceKey(request.workspacePath)

  for (const rule of rules) {
    if (rule.tool !== request.tool) continue
    if (!ruleAppliesToWorkspace(rule, workspaceKey)) continue

    if (request.tool === 'run_command') {
      const command = typeof request.command === 'string' ? request.command.trim() : ''
      if (!command) continue
      // 危险命令无论白名单如何配置都需要人工确认。
      if (isDangerousCommand(command)) continue
      // 前缀匹配不允许命令链/管道，避免白名单被追加执行。
      if (rule.match === 'prefix' && hasCommandChain(command)) continue
      if (!commandMatchesRule(command, rule)) continue
    }
    return rule
  }
  return null
}

function sanitizeString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  return value.length > max ? value.slice(0, max) : value
}

/** 从持久化 JSON 中恢复规则；无法识别的条目直接丢弃。 */
export function parseAgentAutoApproveRules(raw: string | null | undefined): AgentAutoApproveRule[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const rules: AgentAutoApproveRule[] = []
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    if (typeof item.id !== 'string' || !item.id) continue
    if (!isAgentApprovalTool(item.tool)) continue
    if (!isAgentRuleScope(item.scope) || item.scope === 'session') continue
    const match = item.match === 'prefix' ? 'prefix' : 'exact'
    const value = sanitizeString(item.value, 512) ?? ''
    const workspacePath =
      item.scope === 'global' ? null : sanitizeString(item.workspacePath, 1024)
    if (item.scope === 'workspace' && !workspacePath) continue
    if (item.tool === 'run_command' && !value.trim()) continue
    rules.push({
      id: item.id,
      tool: item.tool,
      scope: item.scope,
      workspacePath,
      match,
      value,
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    })
  }
  return rules
}
