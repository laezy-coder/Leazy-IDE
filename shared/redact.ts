// 日志与诊断信息的脱敏工具。纯函数，主进程与测试共用。
// 原则：宁可多脱敏，也不能把 API Key / Authorization / token 写进本地日志或诊断包。

export const REDACTED = '[REDACTED]'
export const OMITTED = '[OMITTED]'

/** 字段名命中即整体替换，不做长度保留。 */
const SENSITIVE_KEY_RE =
  /(api[-_]?key|apikey|authorization|bearer|token|secret|password|passwd|pwd|cookie|credential|private[-_]?key|access[-_]?key|client[-_]?secret|session[-_]?id|webhook)/i

/** 对话类数据不进入诊断包（可能含源码片段与用户输入）。 */
const CONVERSATION_KEY_RE = /(thread|conversation|chat[-_.]?history|messages?)/i

const MAX_STRING_LENGTH = 2000

/**
 * 对单个字符串做脱敏：覆盖常见厂商 Key 形态、Authorization 头、
 * URL 查询参数和 `password=...` 这类赋值。
 */
export function redactString(value: string): string {
  let text = value
  text = text.replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, REDACTED)
  text = text.replace(/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}\b/g, REDACTED)
  text = text.replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, REDACTED)
  text = text.replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, REDACTED)
  text = text.replace(/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, REDACTED)
  text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, REDACTED)
  text = text.replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, REDACTED)
  text = text.replace(
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    REDACTED,
  )
  text = text.replace(
    /(authorization\s*[:=]\s*)(?:bearer\s+)?[^\s,;"'&#]+/gi,
    `$1${REDACTED}`,
  )
  text = text.replace(/((?:x-)?api[-_]?key\s*[:=]\s*)["']?[^\s,;"'&#]+/gi, `$1${REDACTED}`)
  text = text.replace(/\b(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, `$1${REDACTED}`)
  text = text.replace(
    /([?&](?:api[-_]?key|apikey|key|token|access_token|refresh_token|id_token|auth|authorization|signature|sig|password|secret|client_secret)=)[^&#\s]+/gi,
    `$1${REDACTED}`,
  )
  text = text.replace(
    /((?:password|passwd|pwd|secret|token)\s*[:=]\s*)["']?[^\s,;"'&#]+/gi,
    `$1${REDACTED}`,
  )
  return text
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_RE.test(key)
}

export function isConversationKey(key: string): boolean {
  return CONVERSATION_KEY_RE.test(key)
}

export interface RedactOptions {
  /** 单个字符串的最大长度，超出截断。 */
  maxStringLength?: number
  /** 数组最多保留的元素数量。 */
  maxArrayLength?: number
  /** 对象最多保留的键数量。 */
  maxKeys?: number
  /** 最大递归深度，超出后以 [Truncated] 表示。 */
  maxDepth?: number
}

const DEFAULT_OPTIONS: Required<RedactOptions> = {
  maxStringLength: MAX_STRING_LENGTH,
  maxArrayLength: 100,
  maxKeys: 200,
  maxDepth: 6,
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, max)}…(+${text.length - max} chars)`
}

/**
 * 深度脱敏任意值：敏感字段整体替换，字符串按模式脱敏并截断，
 * 数组/对象限制规模，循环引用直接标记。
 */
export function redactValue(
  value: unknown,
  options: RedactOptions = {},
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  if (value === null || value === undefined) return value
  if (typeof value === 'string') {
    return truncate(redactString(value), opts.maxStringLength)
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'function') return '[Function]'
  if (typeof value === 'symbol') return value.toString()

  if (value instanceof Error) {
    return {
      name: value.name,
      message: truncate(redactString(value.message), opts.maxStringLength),
      stack: value.stack ? truncate(redactString(value.stack), opts.maxStringLength) : undefined,
    }
  }

  if (depth >= opts.maxDepth) return '[Truncated]'
  if (typeof value !== 'object') return String(value)

  if (seen.has(value)) return '[Circular]'
  seen.add(value)

  if (Array.isArray(value)) {
    const out = value
      .slice(0, opts.maxArrayLength)
      .map((item) => redactValue(item, opts, depth + 1, seen))
    if (value.length > opts.maxArrayLength) {
      out.push(`[+${value.length - opts.maxArrayLength} items]`)
    }
    return out
  }

  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  const out: Record<string, unknown> = {}
  for (const key of keys.slice(0, opts.maxKeys)) {
    out[key] = isSensitiveKey(key)
      ? REDACTED
      : redactValue(record[key], opts, depth + 1, seen)
  }
  if (keys.length > opts.maxKeys) {
    out.__truncatedKeys = keys.length - opts.maxKeys
  }
  return out
}

/**
 * 诊断包里的设置快照：敏感键整体替换，对话记录整体略去，
 * 其余值按模式脱敏并截断，避免把用户内容带出去。
 */
export function snapshotSettings(settings: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(settings).sort(([a], [b]) => a.localeCompare(b))) {
    if (isSensitiveKey(key)) {
      out[key] = REDACTED
    } else if (isConversationKey(key)) {
      out[key] = OMITTED
    } else {
      out[key] = truncate(redactString(String(value)), 500)
    }
  }
  return out
}
