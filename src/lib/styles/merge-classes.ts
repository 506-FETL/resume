import { createTailwindMerge, validators, type Config } from 'tailwind-merge'

export interface ClassRules {
  config: Omit<Config<string, string>, 'classGroups' | 'theme'>
  groups: string
  longestPrefix: number
  literals: Record<string, number>
  patterns: Record<string, number[]>
  tests: number[][]
  names: (keyof typeof validators)[]
}

// 默认配置在构建时展开为完整类名和带校验器的前缀。数字只用于查找冲突组，
// 变体、重要标记、任意属性、冲突顺序、缓存及返回的原始类名仍由库处理。
export function createClassMerger(rules: ClassRules) {
  const { literals, patterns, tests } = rules
  const checks = rules.names.map((name) => validators[name])

  function group(raw: string) {
    const value = raw.startsWith('-') ? raw.slice(1) : raw

    if (Object.hasOwn(literals, value)) return literals[value]

    // 例如 text-shadow 必须在 text 前匹配。相同前缀保留原配置的校验顺序。
    let end = Math.min(value.length, rules.longestPrefix + 1)

    while ((end = value.lastIndexOf('-', end - 1)) > 0) {
      const prefix = value.slice(0, end)

      if (!Object.hasOwn(patterns, prefix)) continue

      const ids = patterns[prefix]
      const sequence = tests[ids[0]]
      const suffix = value.slice(end + 1)

      for (let i = 0; i < sequence.length; i++)
        if (checks[sequence[i]](suffix)) return ids[i + 1]
    }
  }

  return createTailwindMerge(() => {
    const classGroups: Record<string, string[]> = {}
    const groups = rules.groups.split(' ')

    for (let i = 0; i < groups.length; i++)
      classGroups[groups[i]] = [String(i + 1)]

    return {
      ...rules.config,
      classGroups,
      theme: {},
      experimentalParseClassName({ className, parseClassName }) {
        const parsed = parseClassName(className)

        const { baseClassName: value, maybePostfixModifierPosition: slash } =
          parsed

        if (value.startsWith('[')) return parsed

        // 带斜杠时先尝试字号/行高等组合，匹配失败才把分数等当作完整值。
        const beforeSlash = slash && group(value.slice(0, slash))
        const id = beforeSlash || group(value)

        if (!id) {
          parsed.isExternal = true

          return parsed
        }

        parsed.baseClassName = String(id)
        parsed.maybePostfixModifierPosition = beforeSlash
          ? parsed.baseClassName.length
          : undefined

        return parsed
      },
    }
  })
}
