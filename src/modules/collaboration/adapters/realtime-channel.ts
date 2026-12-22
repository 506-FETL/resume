import supabase from '@/lib/transport/supabase/client'
import { buildCollaborationUIChannelName } from './ui-channel/channel'

export function openCollaborationChannel(roomName: string) {
  return supabase.channel(buildCollaborationUIChannelName(roomName))
}
