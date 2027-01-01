import supabase from '@/lib/transport/supabase/client'
import type { DocumentId, Message, PeerId } from '@automerge/automerge-repo'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { decodeBase64ToBytes, encodeBytesToBase64 } from '@/lib/data/base64'

export function unsubscribe(channel: RealtimeChannel) {
  supabase.removeChannel(channel).then(
    (status) => {
      if (status !== 'ok') console.warn('协作频道清理未完成')
    },
    () => console.warn('协作频道清理失败'),
  )
}

export function decodeSyncMessage(
  message: {
    senderId: PeerId
    targetId?: PeerId
    messageType: Message['type']
    message: string
  },
  peerId: PeerId,
  localDocumentId: string,
): Message {
  const payload: Message = {
    type: message.messageType || 'message',
    senderId: message.senderId,
    targetId: message.targetId || peerId,
    data: decodeBase64ToBytes(message.message),
  }

  // An owner restore imports the same resume with a new Automerge ID while
  // guests retain the invite's ID. Server authorization binds this transport
  // to one resume/session; map its messages onto this repo's local handle.
  const routed = {
    ...payload,
    documentId: localDocumentId as DocumentId,
    channelId: localDocumentId,
  }

  return routed
}

export function encodeSyncMessage(message: Message) {
  return {
    targetId: message.targetId,
    messageType: message.type,
    message: encodeBytesToBase64(message.data!),
  }
}
