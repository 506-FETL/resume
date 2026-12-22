import { measureRequest } from '@/lib/diagnostics'
import { installOpeningTransport } from '@/lib/transport/supabase/options'

export function prepareWorkspaceTransport() {
  const start = document.querySelector('meta[name="workspace-start"]')

  if (!start) return

  // 首开传输只属于工作台，其他页面的认证分包不应为它付出下载成本。
  const ready = import('../../flows/workspace/start/browser').then(
    ({ createWorkspaceFetch }) =>
      createWorkspaceFetch(
        measureRequest,
        import.meta.env.VITE_SUPABASE_URL,
        start.getAttribute('content') === '1',
      ),
    () => measureRequest,
  )

  installOpeningTransport(async (input, init) => (await ready)(input, init))
}
