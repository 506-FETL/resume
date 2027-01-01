// 只模拟 SDK 边界，保留测试的响应队列和请求断言。
export const functions = {
  async invoke(
    name: string,
    { body, headers }: { body: object; headers: HeadersInit },
  ) {
    try {
      const response = await fetch(name, {
        headers,
        body: JSON.stringify(body),
      })

      if (!response.ok) return { error: { context: response }, response }

      return { data: await response.json().catch(() => null), response }
    } catch (error) {
      return { error }
    }
  },
}
