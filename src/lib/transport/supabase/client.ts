import { createClient } from '@supabase/supabase-js'
import { measureRequest } from '@/lib/diagnostics'
import { hasAuthorizationCode, openingTransport } from './options'

const transport = openingTransport ?? measureRequest

const send: typeof fetch = (input, init) => {
  if (
    init?.headers instanceof Headers &&
    init.headers.has('x-resume-keepalive')
  ) {
    const headers = new Headers(init.headers)

    headers.delete('x-resume-keepalive')

    return transport(input, { ...init, headers, keepalive: true })
  }

  return transport(input, init)
}

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    // Existing email links use implicit; PKCE callbacks are exchanged once by the SDK.
    auth: { flowType: hasAuthorizationCode ? 'pkce' : 'implicit' },
    realtime: {
      heartbeatIntervalMs: 30000,
      reconnectAfterMs: (tries: number) => Math.min(tries * 1000, 30000),
      logLevel: import.meta.env.DEV ? 'info' : 'error',
    },
    // 全局配置
    global: {
      fetch: send,
      headers: {
        'x-client-info': 'resume-app',
      },
    },
  },
)

export default supabase
