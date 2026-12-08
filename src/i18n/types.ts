import type { Messages } from './messages/zh-CN'

export type Locale = 'zh-CN' | 'en-US'

export type Interpolations = Record<string, string | number>

/** 递归展开词典的点路径，例如 theme.warmDark.label。 */
export type DeepKeys<T> = T extends string
  ? never
  : {
      [K in keyof T & string]: T[K] extends string
        ? K
        : `${K}.${DeepKeys<T[K]>}`
    }[keyof T & string]

export type MessageKey = DeepKeys<Messages>

export type Translate = (key: MessageKey, vars?: Interpolations) => string

export const DEFAULT_LOCALE: Locale = 'zh-CN'

export const LOCALE_SETTING_KEY = 'ui.locale'

export function isLocale(value: unknown): value is Locale {
  return value === 'zh-CN' || value === 'en-US'
}
