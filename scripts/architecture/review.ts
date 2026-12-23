import { log, table } from 'node:console'
import { readFileSync } from 'node:fs'
import { describeBoundaries } from './cohesion.ts'
import { readGraph } from './import-graph.ts'

const { files, access } = readGraph()

const entries = describeBoundaries(files, access, (file) =>
  readFileSync(file, 'utf8'),
)

if (process.argv.includes('--json')) {
  log(JSON.stringify(entries, null, 2))
} else {
  const bindings = entries.filter((entry) =>
    entry.file.startsWith('src/composition/'),
  )

  const contracts = entries.filter((entry) =>
    entry.file.startsWith('src/modules/'),
  )

  log(
    '装配入口',
    bindings.length,
    '仅转导出',
    bindings.filter((entry) => entry.forwardingOnly).length,
  )

  log('按外部领域数、消费文件数列出契约和装配的复审顺序')

  for (const group of [contracts, bindings]) {
    table(
      group.slice(0, 10).map((entry) => ({
        文件: entry.file,
        外部领域: entry.externalDomains.join(', '),
        消费文件: entry.consumers,
        使用符号: entry.used.length,
        运行依赖: entry.runtimeSources.length,
        加载: entry.loading.join(', '),
      })),
    )
  }

  for (const entry of entries) {
    if (entry.unusedForwards.length)
      log(
        '核对无直接使用者的转导出',
        entry.file,
        entry.unusedForwards.join(', '),
      )
  }
}
