import { getDefaultConfig, validators, type Config } from 'tailwind-merge'
import type { Plugin } from 'vite'
import type { ClassRules } from '../../src/lib/styles/merge-classes'

type Group = Config<string, string>['classGroups'][string]

export function compileClassRules(): ClassRules {
  const { classGroups, theme, ...config } = getDefaultConfig()
  const groups = Object.keys(classGroups)
  const names = Object.keys(validators) as (keyof typeof validators)[]
  const literals: Record<string, number> = {}
  const matches = new Map<string, { ids: number[]; tests: number[] }>()

  function collect(group: Group, id: number, prefix = '') {
    const path = (name: string) =>
      prefix && name ? prefix + '-' + name : prefix + name

    for (const part of group) {
      if (typeof part === 'string') {
        literals[path(part)] = id
      } else if (typeof part !== 'function') {
        for (const [key, children] of Object.entries(part))
          collect(children, id, path(key))
      } else if ('isThemeGetter' in part) {
        collect(part(theme), id, prefix)
      } else {
        const index = names.findIndex((name) => validators[name] === part)

        if (index < 0 || !prefix)
          throw new Error('无法预编译样式校验规则 ' + prefix)

        const list = matches.get(prefix) ?? { ids: [], tests: [] }

        list.ids.push(id)
        list.tests.push(index)
        matches.set(prefix, list)
      }
    }
  }

  Object.values(classGroups).forEach((group, i) => collect(group, i + 1))

  // 很多方向和尺寸共享同一组校验器，客户端只接收一次。
  const patterns: Record<string, number[]> = {}
  const tests: number[][] = []
  const dedup = new Map<string, number>()

  for (const [key, list] of matches) {
    const signature = list.tests.join(',')
    let index = dedup.get(signature)

    if (index === undefined) {
      index = tests.length
      tests.push(list.tests)
      dedup.set(signature, index)
    }

    patterns[key] = [index, ...list.ids]
  }

  const longestPrefix = Math.max(
    ...Array.from(matches.keys(), (key) => key.length),
  )

  return {
    config,
    groups: groups.join(' '),
    names,
    literals,
    patterns,
    tests,
    longestPrefix,
  }
}

export const classRulesId = '\0compiled-class-rules'

export function compiledClassRules(): Plugin {
  return {
    name: 'compiled-class-rules',
    apply: 'build',
    enforce: 'pre',
    resolveId(id, importer) {
      if (id !== 'tailwind-merge' || !importer) return

      // 应用与流式 Markdown 共用同一份规则，避免构建两套冲突表。
      if (
        importer.endsWith('/src/lib/utils.ts') ||
        importer.includes('/node_modules/streamdown/')
      )
        return classRulesId
    },
    load(id) {
      if (id !== classRulesId) return

      return `import { createClassMerger } from '@/lib/styles/merge-classes'
export const twMerge = createClassMerger(${JSON.stringify(compileClassRules())})`
    },
  }
}
