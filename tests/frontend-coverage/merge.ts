type ById<T> = Record<string, T>

type Location = { start: { line: number; column: number } }

type FunctionLocation = { decl: Location; loc: Location }

type Branch = { type: string; loc: Location; locations: Location[] }

interface FileCounts {
  statementMap: ById<Location>
  fnMap: ById<FunctionLocation>
  branchMap: ById<Branch>
  s: ById<number>
  f: ById<number>
  b: ById<number[]>
}

function position(location: Location) {
  return [location.start.line, location.start.column].join(':')
}

// 浏览器和测试环境的 JSX 包装代码不同，不能直接对齐编译后的编号。
// 只合并两侧都唯一的源码位置，保留全量报告中未执行和不能唯一定位的行。
function uniquePositions<T>(entries: ById<T>, key: (item: T) => string) {
  const positions = new Map<string, string | null>()

  for (const [id, item] of Object.entries(entries)) {
    const name = key(item)

    positions.set(name, positions.has(name) ? null : id)
  }

  return positions
}

function align<T>(
  target: ById<T>,
  client: ById<T>,
  key: (item: T) => string,
  add: (id: string, source: string) => void,
) {
  const browser = uniquePositions(client, key)

  for (const [name, id] of uniquePositions(target, key)) {
    const source = browser.get(name)

    if (id != null && source != null) add(id, source)
  }
}

export function mergeHits(target: FileCounts, browser: FileCounts) {
  align(target.statementMap, browser.statementMap, position, (id, source) => {
    target.s[id] += browser.s[source]
  })

  align(
    target.fnMap,
    browser.fnMap,
    (item) => position(item.decl) + '/' + position(item.loc),
    (id, source) => {
      target.f[id] += browser.f[source]
    },
  )

  align(
    target.branchMap,
    browser.branchMap,
    (item) =>
      [item.type, position(item.loc), ...item.locations.map(position)].join(
        '/',
      ),
    (id, source) => {
      target.b[id] = target.b[id].map(
        (count, index) => count + (browser.b[source][index] ?? 0),
      )
    },
  )
}

export function remainingLines({
  covered,
  total,
}: {
  covered: number
  total: number
}) {
  if (!total) throw new Error('全量报告中没有前端可执行行')

  return Math.max(0, Math.ceil((total * 95) / 100) - covered)
}
