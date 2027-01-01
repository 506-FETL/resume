import { TemplateResolutionError } from '@/modules/template/domain/errors'

export type TemplateTransport = (
  path: string,
  params?: Record<string, string>,
) => Promise<unknown>

export function createTemplateTransport(
  baseUrl: string,
  publishableKey: string,
  fetcher: typeof fetch = fetch,
): TemplateTransport {
  // 模板接口回显来源但 Vary 缺少 Origin，开发和本机预览切换端口时会误用旧响应。
  const local =
    import.meta.env.DEV ||
    ['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)

  const versionCache = local ? 'no-store' : 'force-cache'

  return async (path, params = {}) => {
    // 仅公开资源，无认证锁、用户 token 或 Edge Function 冷启动。
    try {
      const url = new URL(`/rest/v1/${path}`, baseUrl)

      url.search = new URLSearchParams(params).toString()

      const response = await fetcher(url, {
        headers: { apikey: publishableKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
        cache: path.endsWith('_versions') ? versionCache : 'default',
        credentials: 'omit',
      })

      if (!response.ok)
        throw new TemplateResolutionError(
          'LOAD_FAILED',
          '线上模板资源暂时不可用，请重试',
        )

      return await response.json()
    } catch (error) {
      if (error instanceof TemplateResolutionError) throw error

      throw new TemplateResolutionError(
        'LOAD_FAILED',
        '无法连接模板服务，请检查网络后重试',
      )
    }
  }
}

export const publicTemplateTransport = createTemplateTransport(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)
