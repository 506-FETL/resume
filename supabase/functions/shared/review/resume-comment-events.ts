const encoder = new TextEncoder()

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

export async function deriveScopeRealtimeTopic({
  scopeId,
  versionId,
  secret,
}: {
  scopeId: string
  versionId: number
  secret: string
}) {
  const digest = await topicDigest(`${scopeId}:version:${versionId}`, secret)

  return {
    topic: `resume-comments:${digest}`,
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
