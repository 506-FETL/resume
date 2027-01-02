import { workspaceQueryClient } from '@/lib/data/query-client'
import supabase from '@/lib/transport/supabase/client'
import {
  connectionHeader,
  type AiConnection,
  type ConnectionChange,
} from '../../../../supabase/functions/shared/model-contract'

export function connectionQuery(userId: string) {
  return {
    queryKey: ['ai-connections', userId] as const,
    enabled: !!userId,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const { data, error } = await supabase
        .from('ai_connections')
        .select('id,revision,name,base_url,model,fast_model,active')
        .eq('user_id', userId)
        .order('name')
        .abortSignal(signal)

      if (error || !data) throw new Error('无法读取 AI 服务，请重试。')

      return data as AiConnection[]
    },
  }
}

export async function connectionHeaders(userId: string) {
  const query = connectionQuery(userId)

  // 以页面当前展示的连接发起请求，其他设备切换后由服务端拒绝旧版本。
  const connections = await workspaceQueryClient.ensureQueryData(query)
  const active = connections.find((row) => row.active)
  const headers: Record<string, string> = {}

  if (active) headers[connectionHeader] = active.revision

  return headers
}

export async function changeConnection(
  userId: string,
  change: ConnectionChange,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (session?.user.id !== userId) throw new Error('登录账号已变更，请刷新。')

  const response = await fetch(
    import.meta.env.VITE_SUPABASE_URL + '/functions/v1/llm-proxy/connections',
    {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(change),
      signal: AbortSignal.timeout(40000),
    },
  ).catch(() => null)

  const result = await response?.json().catch(() => null)

  if (!response?.ok || result?.ok !== true) {
    if (response?.status === 409)
      await workspaceQueryClient.invalidateQueries({
        queryKey: connectionQuery(userId).queryKey,
      })

    throw new Error(
      result?.error === 'connection_error'
        ? result.message
        : '操作未确认，请刷新后检查。',
    )
  }

  await workspaceQueryClient.invalidateQueries({
    queryKey: connectionQuery(userId).queryKey,
  })
}
