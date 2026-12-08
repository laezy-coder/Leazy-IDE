import { describe, expect, it } from 'vitest'
import { backupPath, planRotation, shouldRotate } from '@shared/log-rotation'

describe('shouldRotate', () => {
  it('does not rotate an empty log', () => {
    expect(shouldRotate(0, 10 * 1024 * 1024, 5 * 1024 * 1024)).toBe(false)
  })

  it('rotates when the incoming line would exceed the limit', () => {
    expect(shouldRotate(5 * 1024 * 1024, 10, 5 * 1024 * 1024)).toBe(true)
    expect(shouldRotate(4 * 1024 * 1024, 1, 5 * 1024 * 1024)).toBe(false)
  })
})

describe('backupPath', () => {
  it('inserts the index before the extension', () => {
    expect(backupPath('/logs/main.log', 1)).toBe('/logs/main.1.log')
    expect(backupPath('/logs/main.log', 4)).toBe('/logs/main.4.log')
    expect(backupPath('/logs/main', 2)).toBe('/logs/main.2')
  })
})

describe('planRotation', () => {
  it('keeps at most maxFiles files by dropping the oldest first', () => {
    const steps = planRotation('/logs/main.log', 5 * 1024 * 1024, 100, {
      maxBytes: 5 * 1024 * 1024,
      maxFiles: 5,
    })
    expect(steps).toEqual([
      { op: 'remove', path: '/logs/main.4.log' },
      { op: 'rename', from: '/logs/main.3.log', to: '/logs/main.4.log' },
      { op: 'rename', from: '/logs/main.2.log', to: '/logs/main.3.log' },
      { op: 'rename', from: '/logs/main.1.log', to: '/logs/main.2.log' },
      { op: 'rename', from: '/logs/main.log', to: '/logs/main.1.log' },
    ])
  })

  it('returns no steps when under the limit', () => {
    expect(
      planRotation('/logs/main.log', 10, 10, { maxBytes: 5 * 1024 * 1024, maxFiles: 5 }),
    ).toEqual([])
  })

  it('removes the current file when maxFiles is 1', () => {
    expect(
      planRotation('/logs/main.log', 10, 10, { maxBytes: 5, maxFiles: 1 }),
    ).toEqual([{ op: 'remove', path: '/logs/main.log' }])
  })
})
