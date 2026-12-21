/**
 * Zero-dependency pure-JS ZIP writer (Store + CRC32 + UTF-8 flag) and reader
 * used for native `.xmind` workbook export and round-trip verification.
 */

const CRC32_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  CRC32_TABLE[i] = c >>> 0
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export interface ZipInputEntry {
  name: string
  data: string | Uint8Array
}

export interface ZipParsedEntry {
  name: string
  data: Uint8Array
  crc32: number
  compressionMethod: number
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear()) - 1980
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const seconds = Math.floor(date.getSeconds() / 2)
  const dosTime = (hours << 11) | (minutes << 5) | seconds
  const dosDate = (year << 9) | (month << 5) | day
  return { dosTime, dosDate }
}

/**
 * Builds a standard PKZIP archive ArrayBuffer containing the given entries.
 */
export function buildZip(entries: readonly ZipInputEntry[], timestamp = new Date()): ArrayBuffer {
  const encoder = new TextEncoder()
  const { dosTime, dosDate } = toDosTimeDate(timestamp)

  const prepared = entries.map((entry) => {
    const nameBytes = encoder.encode(entry.name)
    const dataBytes = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data
    const checksum = crc32(dataBytes)
    return { nameBytes, dataBytes, checksum }
  })

  let localSize = 0
  let centralSize = 0
  for (const item of prepared) {
    localSize += 30 + item.nameBytes.length + item.dataBytes.length
    centralSize += 46 + item.nameBytes.length
  }

  const totalSize = localSize + centralSize + 22
  const buffer = new ArrayBuffer(totalSize)
  const view = new DataView(buffer)
  const out = new Uint8Array(buffer)

  let offset = 0
  const localOffsets: number[] = []

  // Local file headers + file data
  for (const item of prepared) {
    localOffsets.push(offset)
    view.setUint32(offset, 0x04034b50, true) // Local file header signature
    view.setUint16(offset + 4, 20, true) // Version needed to extract (2.0)
    view.setUint16(offset + 6, 0x0800, true) // General purpose bit flag (UTF-8)
    view.setUint16(offset + 8, 0, true) // Compression method: 0 (store)
    view.setUint16(offset + 10, dosTime, true)
    view.setUint16(offset + 12, dosDate, true)
    view.setUint32(offset + 14, item.checksum, true)
    view.setUint32(offset + 18, item.dataBytes.length, true) // Compressed size
    view.setUint32(offset + 22, item.dataBytes.length, true) // Uncompressed size
    view.setUint16(offset + 26, item.nameBytes.length, true)
    view.setUint16(offset + 28, 0, true) // Extra field length
    out.set(item.nameBytes, offset + 30)
    out.set(item.dataBytes, offset + 30 + item.nameBytes.length)
    offset += 30 + item.nameBytes.length + item.dataBytes.length
  }

  const centralDirStart = offset

  // Central directory headers
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i]
    view.setUint32(offset, 0x02014b50, true) // Central file header signature
    view.setUint16(offset + 4, 20, true) // Version made by
    view.setUint16(offset + 6, 20, true) // Version needed
    view.setUint16(offset + 8, 0x0800, true) // UTF-8 flag
    view.setUint16(offset + 10, 0, true) // Compression method: store
    view.setUint16(offset + 12, dosTime, true)
    view.setUint16(offset + 14, dosDate, true)
    view.setUint32(offset + 16, item.checksum, true)
    view.setUint32(offset + 20, item.dataBytes.length, true)
    view.setUint32(offset + 24, item.dataBytes.length, true)
    view.setUint16(offset + 28, item.nameBytes.length, true)
    view.setUint16(offset + 30, 0, true) // Extra length
    view.setUint16(offset + 32, 0, true) // Comment length
    view.setUint16(offset + 34, 0, true) // Disk number start
    view.setUint16(offset + 36, 0, true) // Internal file attributes
    view.setUint32(offset + 38, 0, true) // External file attributes
    view.setUint32(offset + 42, localOffsets[i], true) // Relative offset of local header
    out.set(item.nameBytes, offset + 46)
    offset += 46 + item.nameBytes.length
  }

  const centralDirLength = offset - centralDirStart

  // End of central directory record (EOCD)
  view.setUint32(offset, 0x06054b50, true)
  view.setUint16(offset + 4, 0, true) // Disk number
  view.setUint16(offset + 6, 0, true) // Start disk
  view.setUint16(offset + 8, prepared.length, true)
  view.setUint16(offset + 10, prepared.length, true)
  view.setUint32(offset + 12, centralDirLength, true)
  view.setUint32(offset + 16, centralDirStart, true)
  view.setUint16(offset + 20, 0, true) // Comment length

  return buffer
}

/**
 * Parses a stored PKZIP archive and verifies every entry's CRC32 checksum.
 */
export function readZipEntries(buffer: ArrayBuffer): Map<string, ZipParsedEntry> {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const decoder = new TextDecoder()

  // Locate EOCD signature from the end of the buffer
  let eocdOffset = -1
  for (let pos = bytes.length - 22; pos >= Math.max(0, bytes.length - 65557); pos--) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      eocdOffset = pos
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory not found')
  }

  const entryCount = view.getUint16(eocdOffset + 10, true)
  let cdOffset = view.getUint32(eocdOffset + 16, true)
  const result = new Map<string, ZipParsedEntry>()

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP archive: corrupted Central Directory header')
    }
    const compressionMethod = view.getUint16(cdOffset + 10, true)
    const expectedCrc = view.getUint32(cdOffset + 16, true)
    const compressedSize = view.getUint32(cdOffset + 20, true)
    const nameLength = view.getUint16(cdOffset + 28, true)
    const extraLength = view.getUint16(cdOffset + 30, true)
    const commentLength = view.getUint16(cdOffset + 32, true)
    const localHeaderOffset = view.getUint32(cdOffset + 42, true)

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLength))
    cdOffset += 46 + nameLength + extraLength + commentLength

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP archive: bad local header for ${name}`)
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const data = bytes.slice(dataStart, dataStart + compressedSize)

    if (compressionMethod === 0) {
      const actualCrc = crc32(data)
      if (actualCrc !== expectedCrc) {
        throw new Error(`CRC32 mismatch for ${name}: expected ${expectedCrc}, got ${actualCrc}`)
      }
    }

    result.set(name, { name, data, crc32: expectedCrc, compressionMethod })
  }

  return result
}
