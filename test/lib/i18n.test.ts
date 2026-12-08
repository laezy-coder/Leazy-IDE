import { describe, expect, it } from 'vitest'
import { zhCN } from '@/i18n/messages/zh-CN'
import { enUS } from '@/i18n/messages/en-US'
import { getActiveLocale, setActiveLocale, translate } from '@/i18n/translate'
import type { MessageKey } from '@/i18n/types'

function flatten(value: unknown, prefix = '', out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(prefix)
    return out
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out)
    }
  }
  return out
}

describe('词典', () => {
  it('中英文键完全一致', () => {
    const zhKeys = flatten(zhCN).sort()
    const enKeys = flatten(enUS).sort()
    expect(enKeys).toEqual(zhKeys)
  })

  it('每个键都有非空文案', () => {
    for (const key of flatten(zhCN)) {
      expect(translate('zh-CN', key as MessageKey).trim()).not.toBe('')
      expect(translate('en-US', key as MessageKey).trim()).not.toBe('')
    }
  })

  it('按当前语言插值', () => {
    expect(translate('zh-CN', 'appShell.workspaceOpened', { name: 'demo' })).toBe('工作区：demo')
    expect(translate('en-US', 'appShell.workspaceOpened', { name: 'demo' })).toBe(
      'Workspace: demo',
    )
  })

  it('缺失键回退为键名', () => {
    expect(translate('en-US', 'missing.key' as MessageKey)).toBe('missing.key')
    expect(translate('zh-CN', 'missing.key' as MessageKey)).toBe('missing.key')
  })

  it('可设置非 React 模块读取的当前语言', () => {
    const previous = getActiveLocale()
    setActiveLocale('en-US')
    expect(getActiveLocale()).toBe('en-US')
    setActiveLocale(previous)
  })
})
