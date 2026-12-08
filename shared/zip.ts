// 极简 ZIP 写入器（仅 store，不压缩）。用于诊断包导出，避免引入额外依赖。
// 支持 UTF-8 文件名（通用标志位 bit 11）。不处理 >4GB 或 ZIP64 场景。

export interface ZipEntry {
  /** ZIP 内路径，使用 / 分隔。 */
  path: string
  data: Uint8Array
  /** 修改时间，默认当前时间。 */
  modified?: Date
}

const LOCAL_FILE_HEADER = 0x04034b50
const CENTRAL_DIRECTORY_HEADER = 0x02014b50
const END_OF_CENTRAL_DIRECTORY = 0x06054b50
const FLAG_UTF8 = 0x0800
const VERSION_NEEDED = 20
const METHOD_STORE = 0

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  return {
    time:
      (date.getHours() << 11) | (date.getMinutes() << 5) | (Math.floor(date.getSeconds() / 2) & 0x1f),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

function concat(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

export function createZip(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder()
  const localChunks: Uint8Array[] = []
  const centralChunks: Uint8Array[] = []
  let offset = 0
  let localTotal = 0
  let centralTotal = 0

  for (const entry of entries) {
    const name = encoder.encode(entry.path.replace(/\\/g, '/'))
    const data = entry.data
    const crc = crc32(data)
    const stamp = dosDateTime(entry.modified ?? new Date())

    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, LOCAL_FILE_HEADER, true)
    lv.setUint16(4, VERSION_NEEDED, true)
    lv.setUint16(6, FLAG_UTF8, true)
    lv.setUint16(8, METHOD_STORE, true)
    lv.setUint16(10, stamp.time, true)
    lv.setUint16(12, stamp.date, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true)
    local.set(name, 30)

    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, CENTRAL_DIRECTORY_HEADER, true)
    cv.setUint16(4, VERSION_NEEDED, true)
    cv.setUint16(6, VERSION_NEEDED, true)
    cv.setUint16(8, FLAG_UTF8, true)
    cv.setUint16(10, METHOD_STORE, true)
    cv.setUint16(12, stamp.time, true)
    cv.setUint16(14, stamp.date, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)

    localChunks.push(local, data)
    centralChunks.push(central)
    offset += local.length + data.length
    localTotal += local.length + data.length
    centralTotal += central.length
  }

  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, END_OF_CENTRAL_DIRECTORY, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralTotal, true)
  ev.setUint32(16, localTotal, true)
  ev.setUint16(20, 0, true)

  return concat([...localChunks, ...centralChunks, end], localTotal + centralTotal + end.length)
}
