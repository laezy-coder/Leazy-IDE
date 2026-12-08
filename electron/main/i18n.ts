import { translate } from '../../src/i18n/translate'
import type { Interpolations, Locale, MessageKey } from '../../src/i18n/types'

let currentLocale: Locale = 'zh-CN'

export function setAppLocale(value: string | null | undefined): void {
  currentLocale = value === 'en-US' ? 'en-US' : 'zh-CN'
}

export function getAppLocale(): Locale {
  return currentLocale
}

/** Electron 主进程内的文案入口，与渲染进程共用同一套词典。 */
export function m(key: MessageKey, vars?: Interpolations): string {
  return translate(currentLocale, key, vars)
}
