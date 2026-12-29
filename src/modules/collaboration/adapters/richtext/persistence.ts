import { decodeBase64ToBytes, encodeBytesToBase64 } from '@/lib/data/base64'
import supabase from '@/lib/transport/supabase/client'

export interface PersistedYjsState {
  state: Uint8Array
  fieldHashes: Record<string, string>
  updatedAt: string | null
}

function normalizeFieldHashes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {}
  }

  const result: Record<string, string> = {}

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string') {
      result[key] = value
    }
  }

  return result
}

export async function loadPersistedYjsState(
  resumeId: string,
): Promise<PersistedYjsState | null> {
  if (typeof supabase.rpc !== 'function') {
    return null
  }

  const { data, error } = await supabase.rpc('get_resume_yjs_state', {
    p_resume_id: resumeId,
  })

  if (error || !Array.isArray(data) || data.length === 0) {
    return null
  }

  const row = data[0] as {
    state?: unknown
    field_hashes?: unknown
    updated_at?: unknown
  }

  if (typeof row?.state !== 'string' || row.state.length === 0) {
    return null
  }

  return {
    state: decodeBase64ToBytes(row.state),
    fieldHashes: normalizeFieldHashes(row.field_hashes),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  }
}

export async function savePersistedYjsState(
  resumeId: string,
  state: Uint8Array,
  fieldHashes: Record<string, string>,
): Promise<void> {
  if (state.byteLength === 0 || typeof supabase.rpc !== 'function') {
    return
  }

  const { error } = await supabase.rpc('save_resume_yjs_state', {
    p_resume_id: resumeId,
    p_state_base64: encodeBytesToBase64(state),
    p_field_hashes: fieldHashes,
  })

  if (error) {
    console.warn('[richtext-collab] persist yjs state failed:', error.message)
  }
}
