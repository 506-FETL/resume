import { decodeBase64ToBytes, encodeBytesToBase64 } from '@/lib/data/base64'
import supabase from '@/lib/transport/supabase/client'

export const COMPACT_AT = 1024 * 1024

const LIMIT = 2 * COMPACT_AT
const PACK_AT = 32 * 1024
// Yjs V1 以结构数量的变长整数开头。压缩包以本地格式标记区分。
const HEADER = [0xff, 0x59, 0x4a, 0x53, 1]

export class YjsSnapshotConflict extends Error {
  constructor() {
    super('协作快照已更新，请重新连接')
  }
}

const RETRY_DELAYS = [500, 1000] as const

// 重试沿用同一份载荷及 CAS，不能重新取一份新修订号强制覆盖。
async function requestSnapshot<
  T extends { status: number; error: { code: string } | null },
>(
  request: () => PromiseLike<T>,
  current: () => boolean,
  closing = false,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (!current()) throw new Error('协作会话已切换')

    const delay = RETRY_DELAYS[attempt]
    const retry = !closing && delay !== undefined

    try {
      const result = await request()

      if (
        !retry ||
        !result.error ||
        result.error.code ||
        ![0, 408, 429, 500, 502, 503, 504].includes(result.status)
      )
        return result
    } catch (error) {
      if (!retry || !(error instanceof TypeError)) throw error
    }

    await new Promise((resolve) => setTimeout(resolve, delay))
  }
}

export interface PersistedYjsState {
  state: Uint8Array | null
  fieldHashes: Record<string, string>
  revision: string
}

export async function unpackYjsState(bytes: Uint8Array): Promise<Uint8Array> {
  if (!HEADER.every((byte, i) => bytes[i] === byte)) return bytes

  const stream = new Blob([bytes.slice(HEADER.length)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))

  const reader = stream.getReader()
  let length = 0
  const chunks: Uint8Array[] = []

  for (;;) {
    const { done, value } = await reader.read()

    if (done) break

    length += value.byteLength

    if (length > 16 * COMPACT_AT) {
      await reader.cancel()

      throw new Error('协作快照解压后超出限制')
    }

    chunks.push(value)
  }

  const result = new Uint8Array(length)
  let offset = 0

  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }

  return result
}

export async function packYjsState(bytes: Uint8Array) {
  if (bytes.length > 16 * COMPACT_AT)
    throw new Error('协作内容过大，请保存并重新开启协作')
  if (bytes.length < PACK_AT || typeof CompressionStream === 'undefined')
    return bytes

  const compressed = await new Response(
    new Blob([bytes.slice()])
      .stream()
      .pipeThrough(new CompressionStream('gzip')),
  ).arrayBuffer()

  if (compressed.byteLength + HEADER.length >= bytes.length) return bytes

  const result = new Uint8Array(HEADER.length + compressed.byteLength)

  result.set(HEADER)
  result.set(new Uint8Array(compressed), HEADER.length)

  return result
}

export async function loadPersistedYjsState(
  resumeId: string,
  current: () => boolean = () => true,
): Promise<PersistedYjsState> {
  const { data, error } = await requestSnapshot(
    () =>
      supabase.rpc('load_resume_yjs_state', {
        p_resume_id: resumeId,
      }),
    current,
  )

  if (
    error ||
    !data ||
    typeof data.revision !== 'string' ||
    !data.revision ||
    (data.state !== null && (typeof data.state !== 'string' || !data.state)) ||
    !data.field_hashes ||
    typeof data.field_hashes !== 'object' ||
    Array.isArray(data.field_hashes) ||
    !Object.values(data.field_hashes).every(
      (value) => typeof value === 'string' && /^[a-f0-9]{16}$/.test(value),
    )
  )
    throw new Error('协作快照读取失败，请重新连接')

  return {
    revision: data.revision,
    state: data.state
      ? await unpackYjsState(decodeBase64ToBytes(data.state))
      : null,
    fieldHashes: data.field_hashes,
  }
}

export async function savePersistedYjsState(
  resumeId: string,
  state: Uint8Array,
  fieldHashes: Record<string, string>,
  revision: string,
  closing = false,
  current: () => boolean = () => true,
): Promise<string> {
  const packed = state.length < PACK_AT ? state : await packYjsState(state)

  if (!packed.length || packed.length > LIMIT)
    throw new Error('协作快照过大，请保存简历后重新开启协作')

  const args = {
    p_resume_id: resumeId,
    p_state_base64: encodeBytesToBase64(packed),
    p_field_hashes: fieldHashes,
    p_expected_revision: revision,
  }

  const { data, error } = await requestSnapshot(
    () => {
      const request = supabase.rpc('save_resume_yjs_state', args)

      // 浏览器跨页面请求有约 64 KiB 的共享配额，大快照在隐藏时提前提交。
      if (closing && new Blob([JSON.stringify(args)]).size < 60 * 1024)
        request.setHeader('x-resume-keepalive', '1')

      return request
    },
    current,
    closing,
  )

  if (error?.code === '40001') throw new YjsSnapshotConflict()
  if (error || typeof data !== 'string' || !data)
    throw new Error('协作快照保存失败，请检查网络')

  return data
}
