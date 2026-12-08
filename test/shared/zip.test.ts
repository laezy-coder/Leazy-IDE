import { describe, expect, it } from 'vitest'
import { createZip, crc32 } from '@shared/zip'

const encoder = new TextEncoder()

describe('crc32', () => {
  it('matches the standard CRC-32 of "hello"', () => {
    expect(crc32(encoder.encode('hello'))).toBe(0x3610a686)
  })
})

describe('createZip', () => {
  it('writes a store-only archive with local headers, central directory and EOCD', () => {
    const zip = createZip([
      { path: 'manifest.json', data: encoder.encode('{"ok":true}') },
      { path: 'logs/main.log', data: encoder.encode('line1\nline2\n') },
    ])
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)

    expect(view.getUint32(0, true)).toBe(0x04034b50)
    const eocdOffset = zip.byteLength - 22
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50)
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2)

    const centralOffset = view.getUint32(eocdOffset + 16, true)
    expect(view.getUint32(centralOffset, true)).toBe(0x02014b50)
    const nameLength = view.getUint16(centralOffset + 28, true)
    const name = new TextDecoder().decode(
      zip.subarray(centralOffset + 46, centralOffset + 46 + nameLength),
    )
    expect(name).toBe('manifest.json')

    const stored = new TextDecoder().decode(
      zip.subarray(30 + encoder.encode('manifest.json').length, 30 + encoder.encode('manifest.json').length + 11),
    )
    expect(stored).toBe('{"ok":true}')
  })

  it('handles empty archives', () => {
    const zip = createZip([])
    expect(zip.byteLength).toBe(22)
    const view = new DataView(zip.buffer)
    expect(view.getUint32(0, true)).toBe(0x06054b50)
    expect(view.getUint16(10, true)).toBe(0)
  })
})
