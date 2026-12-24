import { BASE64_CHUNK_SIZE, decodeBase64ToBytes } from '@/lib/data/base64'

export { decodeBase64ToBytes, encodeBytesToBase64 } from '@/lib/data/base64'

const AUTOMERGE_MAGIC_BYTES = [0x85, 0x6f, 0x4a, 0x83] as const

function hasAutomergeMagic(bytes: Uint8Array): boolean {
  return AUTOMERGE_MAGIC_BYTES.every((byte, index) => bytes[index] === byte)
}

function decodeByteaPayload(bytes: Uint8Array): Uint8Array {
  if (
    hasAutomergeMagic(bytes) ||
    bytes.length === 0 ||
    bytes.length % 4 !== 0
  ) {
    return bytes
  }

  let ascii = ''

  for (let index = 0; index < bytes.length; index += BASE64_CHUNK_SIZE) {
    const chunk = bytes.subarray(index, index + BASE64_CHUNK_SIZE)

    ascii += String.fromCharCode.apply(null, chunk as unknown as number[])
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(ascii)) {
    return bytes
  }

  try {
    const decoded = decodeBase64ToBytes(ascii)

    return hasAutomergeMagic(decoded) ? decoded : bytes
  } catch {
    return bytes
  }
}

/**
 * 将 Supabase 返回的 BYTEA / Base64 / Uint8Array 统一解码为 Uint8Array。
 */
export function decodeDocumentData(raw: unknown): Uint8Array | null {
  if (raw instanceof Uint8Array) {
    return decodeByteaPayload(raw)
  }

  if (raw instanceof ArrayBuffer) {
    return decodeByteaPayload(new Uint8Array(raw))
  }

  if (Array.isArray(raw)) {
    return decodeByteaPayload(new Uint8Array(raw))
  }

  if (typeof raw === 'string') {
    if (raw.startsWith('\\x')) {
      const hex = raw.slice(2)

      if (
        hex.length === 0 ||
        hex.length % 2 !== 0 ||
        !/^[0-9a-f]+$/iu.test(hex)
      ) {
        return null
      }

      const bytes = new Uint8Array(hex.length / 2)

      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
      }

      return decodeByteaPayload(bytes)
    }

    return decodeBase64ToBytes(raw)
  }

  return null
}
