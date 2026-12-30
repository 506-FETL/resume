import { sha256 } from 'npm:@noble/hashes@1.8.0/sha2.js'

export function sha256Hex(value: string) {
  return Array.from(sha256(value), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}
