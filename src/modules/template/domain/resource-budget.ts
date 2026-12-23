export const MAX_CACHE_BYTES = 32 * 1024 * 1024

export function resourceBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength
}
