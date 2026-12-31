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

// 频道只发送失效信号。读取正文、作者和锚点仍需重新通过现时访问权限。
export function commentTopic(scopeId: string) {
  return `resume-comments:${scopeId}`
}

export async function broadcastCommentInvalidation({
  admin,
  scopeId,
  eventSeq,
  type,
}: {
  admin: RealtimeAdminClient
  scopeId: string
  eventSeq: number
  type: string
}) {
  const channel = admin.channel(commentTopic(scopeId))

  try {
    await channel.httpSend('invalidate', { eventSeq, type })
  } finally {
    await channel.unsubscribe()
  }
}
