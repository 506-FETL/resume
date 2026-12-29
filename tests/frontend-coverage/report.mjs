import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mergeScriptCovs } from '@bcoe/v8-coverage'
import convert from 'ast-v8-to-istanbul'
import { parseAstAsync } from 'vite'
import coverage from 'istanbul-lib-coverage'
import report from 'istanbul-lib-report'
import reports from 'istanbul-reports'
import { mergeHits, remainingLines } from './merge.ts'

function collect(directories) {
  const groups = new Map()
  const tests = new Set()

  for (const directory of directories) {
    const files = readdirSync(directory).filter((file) =>
      file.endsWith('.json'),
    )

    let collected = false

    for (const file of files) {
      if (tests.has(file)) throw new Error('浏览器用例重复 ' + file)

      tests.add(file)

      const entries = JSON.parse(readFileSync(join(directory, file), 'utf8'))

      for (const { path, source, functions } of entries) {
        // source 是 Chromium 返回的脚本内容哈希，同一份源码只转换一次。
        const key = path + ':' + source

        const group = groups.get(key) ?? {
          path,
          source: join(directory, source),
          scripts: [],
        }

        group.scripts.push({ scriptId: '0', url: path, functions })
        groups.set(key, group)
        collected = true
      }
    }

    if (!collected) throw new Error('浏览器覆盖率空分片 ' + directory)
  }

  return groups.values()
}

export async function combinedCoverage(unit, directories, output) {
  const data = JSON.parse(readFileSync(unit, 'utf8'))

  let mapped = 0

  for (const { path, source, scripts } of collect(directories)) {
    const file = resolve('.' + decodeURIComponent(path))

    // Vitest 的全量清单决定范围。只处理该清单中来自当前工作树的模块。
    if (!Object.hasOwn(data, file)) continue

    const code = readFileSync(source, 'utf8')
    const encoded = code.match(/sourceMappingURL=data:.*?base64,(.+)/)?.[1]
    const original = readFileSync(file, 'utf8')
    const url = pathToFileURL(file).href
    let sourceMap

    if (encoded) {
      sourceMap = JSON.parse(Buffer.from(encoded, 'base64').toString())

      if (
        sourceMap.sources.length !== 1 ||
        sourceMap.sourcesContent?.[0] !== original
      ) {
        throw new Error('浏览器与源文件版本不一致 ' + path)
      }

      sourceMap.sources = [url]
    } else if (code.trim() !== original.trim()) {
      throw new Error('转换后的模块缺少源码映射 ' + path)
    }

    const { functions } = mergeScriptCovs(scripts)

    const result = await convert({
      code,
      sourceMap,
      ast: parseAstAsync(code),
      coverage: { url, functions },
    })

    if (!result[file]) {
      if (!Object.keys(result).length) continue

      throw new Error('覆盖率没有映射到原文件 ' + file)
    }

    mergeHits(data[file], result[file])
    mapped++
  }

  if (!mapped) throw new Error('没有采集到浏览器执行的前端模块')

  const map = coverage.createCoverageMap(data)
  const context = report.createContext({ dir: output, coverageMap: map })

  for (const type of ['json', 'json-summary', 'html', 'text-summary'])
    reports.create(type).execute(context)

  const summary = map.getCoverageSummary().lines
  const remaining = remainingLines(summary)

  console.warn(
    '浏览器源码映射完成，共 ' +
      mapped +
      ' 个模块。合并行覆盖率 ' +
      summary.pct +
      '%（距 95% 参考线差 ' +
      remaining +
      ' 行，不再作为全局阻断门槛）。',
  )

  return remaining === 0
}

if (import.meta.main) {
  const [, , unit, ...directories] = process.argv

  await combinedCoverage(unit, directories, 'coverage/frontend')
}
