import { measureRequest } from '@/lib/diagnostics'
import { createClient } from '@supabase/supabase-js'
import { hasAuthCallback, recoveryCallback } from '@/lib/auth/recovery-callback'

function transport(): typeof fetch {
  const start = document.querySelector('meta[name="workspace-start"]')

  if (hasAuthCallback || !start) return measureRequest

  // 首开传输只属于工作台，其他页面的认证分包不应为它付出下载成本。
  const ready = import('./workspace-start').then(
    ({ createWorkspaceFetch }) =>
      createWorkspaceFetch(
        measureRequest,
        import.meta.env.VITE_SUPABASE_URL,
        start.getAttribute('content') === '1',
      ),
    () => measureRequest,
  )

  return async (input, init) => (await ready)(input, init)
}

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    // Existing email links use implicit; PKCE callbacks are exchanged once by the SDK.
    auth: { flowType: recoveryCallback.hasCode ? 'pkce' : 'implicit' },
    realtime: {
      heartbeatIntervalMs: 30000,
      reconnectAfterMs: (tries: number) => Math.min(tries * 1000, 30000),
      logLevel: import.meta.env.DEV ? 'info' : 'error',
    },
    // 全局配置
    global: {
      fetch: transport(),
      headers: {
        'x-client-info': 'resume-app',
      },
    },
  },
)

export default supabase
