import { enUS } from './messages/en-US'
import { zhCN, type Messages } from './messages/zh-CN'
import type { Interpolations, Locale, MessageKey } from './types'

const DICTIONARIES: Record<Locale, Messages> = {
  'zh-CN': zhCN,
  'en-US': enUS,
}

function lookup(messages: Messages, path: string): string | null {
  let current: unknown = messages
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return null
    current = (current as Record<string, unknown>)[part]
  }
  return typeof current === 'string' ? current : null
}

/** 缺失键时回退中文，再回退键名本身，避免界面出现空白。 */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Interpolations,
): string {
  const value = lookup(DICTIONARIES[locale], key) ?? lookup(zhCN, key) ?? key
  if (!vars) return value
  return value.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] === undefined ? match : String(vars[name]),
  )
}

let activeLocale: Locale = 'zh-CN'

/** 供非 React 模块（Monaco 补全、菜单等一次性注册）读取当前语言。 */
export function setActiveLocale(locale: Locale): void {
  activeLocale = locale
}

export function getActiveLocale(): Locale {
  return activeLocale
}
