import type { AdminClient, SavedShareSettings } from '../types.ts'
import { broadcastCommentInvalidation } from '../../shared/review/resume-comment-events.ts'

export async function notifyShareCommentSettings({
  admin,
  share,
}: {
  admin: AdminClient
  share: SavedShareSettings
}) {
  if (!share.current_release_id || !share.version_id)
    throw new Error('Current share release not found')

  const { data: scope, error: scopeError } = await admin
    .from('resume_comment_scopes')
    .select('id')
    .eq('kind', 'version')
    .eq('version_id', share.version_id)
    .is('archived_at', null)
    .single()

  if (scopeError) throw scopeError

  const { data: eventSeqValue, error: eventError } = await admin.rpc(
    'next_resume_comment_event_seq',
    { p_scope_id: scope.id },
  )

  if (eventError) throw eventError

  await broadcastCommentInvalidation({
    admin,
    scopeId: scope.id,
    eventSeq: Number(eventSeqValue),
    type: 'settings_changed',
  })
}
