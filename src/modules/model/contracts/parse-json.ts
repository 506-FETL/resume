export function parseLlmJsonObject<T>(value: string): T {
  const text = value.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)
  const message = 'LLM 未返回有效的 JSON 对象，请重试'
  let result: unknown

  try {
    result = JSON.parse(fenced ? fenced[1] : text)
  } catch {
    // 原生解析异常可能附带简历正文，禁止透传或记录。
    throw new Error(message)
  }

  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error(message)
  }

  return result as T
}
