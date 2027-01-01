import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'

export async function cacheRecognition(
  admin: SupabaseClient,
  kind: 'resume' | 'job',
  user_id: string,
  content_hash: string,
  version: number,
  mapping: object,
) {
  // 免费识别已经计次。缓存只供再次导入时复用，写入失败仍返回本次结果。
  const { error } = await admin.from('recognition_cache').upsert({
    kind,
    user_id,
    content_hash,
    version,
    mapping,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  })

  if (error) console.warn('识别结果未缓存')
}
