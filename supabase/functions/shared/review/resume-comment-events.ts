const encoder = new TextEncoder()
const REALTIME_BUCKET_SECONDS = 15 * 60

interface RealtimeChannel {
  httpSend: (
    event: 'invalidate',
    payload: { eventSeq: number; type: string },
  ) => Promise<unknown>
  unsubscribe: () => Promise<unknown>
}

export interface RealtimeAdminClient {
  channel: (topic: string) => RealtimeChannel
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''

  for (const byte of bytes) binary += String.fromCharCode(byte)

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

async function topicDigest(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )

  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(value))

  return bytesToBase64Url(new Uint8Array(digest))
}

function currentBucket(nowSeconds: number): {
  bucket: number
  expiresAt: number
} {
  const bucket = Math.floor(nowSeconds / REALTIME_BUCKET_SECONDS)

  return {
    bucket,
    expiresAt: (bucket + 1) * REALTIME_BUCKET_SECONDS,
  }
}

export async function deriveScopeRealtimeTopic({
  scopeId,
  versionId,
  secret,
  nowSeconds = Math.floor(Date.now() / 1_000),
}: {
  scopeId: string
  versionId: number
  secret: string
  nowSeconds?: number
}) {
  const { bucket, expiresAt } = currentBucket(nowSeconds)

  const digest = await topicDigest(
    `${scopeId}:version:${versionId}:${bucket}`,
    secret,
  )

  return {
    topic: `resume-comments:${digest}`,
    expiresAt: new Date(expiresAt * 1_000).toISOString(),
  }
}

export async function broadcastCommentInvalidation({
  admin,
  scopeId,
  versionId,
  secret,
  eventSeq,
  type,
}: {
  admin: RealtimeAdminClient
  scopeId: string
  versionId: number
  secret: string
  eventSeq: number
  type: string
}) {
  const { topic } = await deriveScopeRealtimeTopic({
    scopeId,
    versionId,
    secret,
  })

  const channel = admin.channel(topic)

  try {
    await channel.httpSend('invalidate', { eventSeq, type })
  } finally {
    await channel.unsubscribe()
  }
}
