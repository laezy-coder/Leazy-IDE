'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getLeazy } from '@/lib/leazy'
import { translate, setActiveLocale } from './translate'
import {
  DEFAULT_LOCALE,
  LOCALE_SETTING_KEY,
  isLocale,
  type Locale,
  type MessageKey,
  type Translate,
} from './types'

export const LOCALE_OPTIONS: ReadonlyArray<{ id: Locale; label: string }> = [
  { id: 'zh-CN', label: '中文' },
  { id: 'en-US', label: 'English' },
]

interface I18nValue {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: Translate
}

const fallback: I18nValue = {
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, vars) => translate(DEFAULT_LOCALE, key, vars),
}

const I18nContext = createContext<I18nValue>(fallback)

function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE
  return /^zh/i.test(navigator.language || '') ? 'zh-CN' : 'en-US'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  // 首帧固定中文，挂载后再读取持久化设置，避免静态导出时 SSR/CSR 文案不一致。
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE)

  useEffect(() => {
    let cancelled = false
    const leazy = getLeazy()
    if (!leazy) {
      setLocaleState(detectLocale())
      return () => {
        cancelled = true
      }
    }
    void leazy.settings.get({ key: LOCALE_SETTING_KEY }).then((res) => {
      if (cancelled) return
      setLocaleState(res.ok && isLocale(res.data) ? res.data : detectLocale())
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    setActiveLocale(locale)
    document.documentElement.lang = locale
    document.documentElement.dataset.locale = locale
  }, [locale])

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    const leazy = getLeazy()
    if (leazy) void leazy.settings.set({ key: LOCALE_SETTING_KEY, value: next })
  }, [])

  const t = useCallback<Translate>((key, vars) => translate(locale, key, vars), [locale])

  const value = useMemo<I18nValue>(() => ({ locale, setLocale, t }), [locale, setLocale, t])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  return useContext(I18nContext)
}

export { LOCALE_SETTING_KEY, isLocale }
export type { Locale, MessageKey }
