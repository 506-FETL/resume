// 必须在认证 SDK 消费回调 URL 前确定验证流程。
export const hasAuthorizationCode = new URL(
  window.location.href,
).searchParams.has('code')

export let openingTransport: typeof fetch | undefined

export function installOpeningTransport(fetcher: typeof fetch) {
  openingTransport = fetcher
}
