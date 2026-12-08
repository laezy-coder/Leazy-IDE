import { describe, expect, it } from 'vitest'
import {
  OMITTED,
  REDACTED,
  redactString,
  redactValue,
  snapshotSettings,
} from '@shared/redact'

describe('redactString', () => {
  it('redacts common provider key formats', () => {
    expect(redactString('key=sk-abcdefghijklmnopqrstuvwxyz0123456789')).not.toContain('sk-abcdef')
    expect(redactString('ghp_abcdefghijklmnopqrstuvwxyz0123')).toBe(REDACTED)
    expect(redactString('AIzaSyA1234567890abcdefghijklmnopqrst')).toBe(REDACTED)
    expect(redactString('AKIAIOSFODNN7EXAMPLE')).toBe(REDACTED)
  })

  it('redacts authorization headers and bearer tokens', () => {
    const text = redactString('Authorization: Bearer abc.def.ghi-123')
    expect(text).toContain(REDACTED)
    expect(text).not.toContain('abc.def.ghi-123')
  })

  it('redacts URL query parameters', () => {
    const text = redactString('https://api.example.com/v1?api_key=supersecret&x=1&token=abc123')
    expect(text).not.toContain('supersecret')
    expect(text).not.toContain('token=abc123')
    expect(text).toContain('x=1')
  })

  it('is idempotent', () => {
    const once = redactString('sk-abcdefghijklmnopqrstuvwxyz0123456789')
    expect(redactString(once)).toBe(once)
  })
})

describe('redactValue', () => {
  it('redacts sensitive object keys at any depth', () => {
    const value = {
      provider: 'anthropic',
      apiKey: 'sk-live-abcdefghijklmnop',
      nested: { authorization: 'Bearer xyz', token: 'abc', safe: 'ok' },
    }
    const redacted = redactValue(value) as Record<string, unknown>
    expect(redacted.provider).toBe('anthropic')
    expect(redacted.apiKey).toBe(REDACTED)
    expect((redacted.nested as Record<string, unknown>).authorization).toBe(REDACTED)
    expect((redacted.nested as Record<string, unknown>).token).toBe(REDACTED)
    expect((redacted.nested as Record<string, unknown>).safe).toBe('ok')
  })

  it('handles circular references and long strings', () => {
    const value: Record<string, unknown> = { name: 'x'.repeat(5000) }
    value.self = value
    const redacted = redactValue(value) as Record<string, unknown>
    expect(String(redacted.name)).toContain('chars)')
    expect(redacted.self).toBe('[Circular]')
  })

  it('converts Error to a redacted object', () => {
    const redacted = redactValue(new Error('bad sk-abcdefghijklmnopqrstuvwxyz')) as Record<
      string,
      unknown
    >
    expect(redacted.name).toBe('Error')
    expect(String(redacted.message)).not.toContain('sk-abcdef')
  })
})

describe('snapshotSettings', () => {
  it('redacts sensitive keys and omits conversation history', () => {
    const snapshot = snapshotSettings({
      'ai.apiKey': 'sk-secret-value-1234567890',
      'ai.threads.v1': '[{"turns":[{"content":"source code"}]}]',
      theme: 'warm-dark',
      'editor.token': 'abc123',
    })
    expect(snapshot['ai.apiKey']).toBe(REDACTED)
    expect(snapshot['ai.threads.v1']).toBe(OMITTED)
    expect(snapshot['editor.token']).toBe(REDACTED)
    expect(snapshot.theme).toBe('warm-dark')
    const serialized = JSON.stringify(snapshot)
    expect(serialized).not.toContain('sk-secret')
    expect(serialized).not.toContain('source code')
  })
})
