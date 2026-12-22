// JSON 修复：大模型输出 HTML/文本字段时常见两类破坏——字符串内未转义的双引号、字符串内的裸控制字符
// （换行/制表符）。标准 JSON.parse 对此直接抛错。这里用一个「字符串感知」状态机逐字符扫描：
// - 处于字符串内遇到 " 时，向后跳过空白看下一个有效字符：若是 :,}] 或结尾 → 视为合法闭合引号；
//   否则视为字符串内的游离引号 → 补转义为 \"。
// - 字符串内的裸换行/回车/制表符 → 转义；其余控制字符丢弃。
// - 非字符串区遇到 , 且其后（跳空白）紧邻 } 或 ] → 删除尾逗号。
// 仅在标准解析失败后兜底调用，不改变语义。
function repairJsonText(text: string): string {
  const cleaned = text.replace(/[\u200B-\u200D\uFEFF]/g, '')
  const out: string[] = []
  let inString = false
  let escaped = false

  const nextMeaningfulChar = (from: number): string => {
    for (let j = from; j < cleaned.length; j++) {
      const c = cleaned[j]

      if (c !== ' ' && c !== '\n' && c !== '\r' && c !== '\t') return c
    }

    return ''
  }

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]

    if (inString) {
      if (escaped) {
        out.push(ch)
        escaped = false
        continue
      }
      if (ch === '\\') {
        out.push(ch)
        escaped = true
        continue
      }
      if (ch === '"') {
        const next = nextMeaningfulChar(i + 1)

        if (
          next === '' ||
          next === ',' ||
          next === '}' ||
          next === ']' ||
          next === ':'
        ) {
          out.push('"')
          inString = false
        } else {
          // 字符串内的游离引号 → 补转义
          out.push('\\"')
        }

        continue
      }
      if (ch === '\n') {
        out.push('\\n')
        continue
      }
      if (ch === '\r') {
        out.push('\\r')
        continue
      }
      if (ch === '\t') {
        out.push('\\t')
        continue
      }
      // 丢弃其余不可见控制字符
      if (ch.charCodeAt(0) < 0x20) {
        continue
      }

      out.push(ch)
      continue
    }

    // 非字符串区
    if (ch === '"') {
      out.push('"')
      inString = true
      continue
    }
    if (ch === ',') {
      const next = nextMeaningfulChar(i + 1)

      if (next === '}' || next === ']') continue // 删除尾逗号
    }

    out.push(ch)
  }

  return out.join('')
}

export function parseLlmJsonObject<T>(value: string): T {
  const normalized = value
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

  const firstBraceIndex = normalized.indexOf('{')
  const lastBraceIndex = normalized.lastIndexOf('}')

  if (firstBraceIndex < 0 || lastBraceIndex <= firstBraceIndex) {
    throw new Error('LLM 未返回有效的 JSON 对象')
  }

  const jsonText = normalized.slice(firstBraceIndex, lastBraceIndex + 1)

  // 先原样解析，失败再用状态机修复后重试。
  let lastError: unknown

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const parsed = JSON.parse(
        attempt === 0 ? jsonText : repairJsonText(jsonText),
      )

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error('LLM 返回的 JSON 结构无效')

      return parsed as T
    } catch (error) {
      lastError = error
    }
  }

  // 两次都失败：打印错误位置附近的原文窗口，便于定位是「游离引号」还是「被截断」。
  const posMatch = /position (\d+)/.exec(String((lastError as Error)?.message))

  if (posMatch) {
    const pos = Number(posMatch[1])

    console.error(
      '[ATS JSON parse] 解析失败，错误位置附近原文：',
      JSON.stringify(jsonText.slice(Math.max(0, pos - 100), pos + 100)),
      `｜总长度=${jsonText.length}`,
    )
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('LLM 返回的 JSON 无法解析')
}
