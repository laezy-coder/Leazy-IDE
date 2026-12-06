import type { LeazyApi } from '@shared/api'

/** 获取 preload 暴露的 API；在纯浏览器（无 Electron）环境下返回 null。 */
export function getLeazy(): LeazyApi | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { leazy?: LeazyApi }).leazy ?? null
}