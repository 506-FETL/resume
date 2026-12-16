export function mapDifference(expected: string[], actual: string[]) {
  const listed = new Set(actual)
  const missing = expected.filter((url) => !listed.has(url))
  const extra = [...listed].filter((url) => !expected.includes(url))
  const duplicate = actual.length - listed.size

  if (!missing.length && !extra.length && !duplicate) return ''

  const sample = missing
    .slice(0, 3)
    .map((url) => new URL(url).pathname)
    .join('、')

  return [
    '构建 ' + expected.length + ' 页，地图 ' + actual.length + ' 条',
    '缺少 ' + missing.length + (sample ? '（' + sample + '）' : ''),
    '清单外 ' + extra.length,
    '重复 ' + duplicate,
  ].join(' · ')
}

export function discoveryIssues(
  urls: string[],
  links: Map<string, Set<string>>,
  tools: string[],
) {
  const home = links.get('/') ?? new Set<string>()
  const reached = new Set(['/', ...home])

  const issues = tools
    .filter((path) => !home.has(path))
    .map((path) => '首页缺少直达链接 ' + path)

  for (const path of home) {
    for (const next of links.get(path) ?? []) reached.add(next)
  }

  for (const url of urls) {
    const path = new URL(url).pathname

    if (!reached.has(path)) issues.push('从首页两次点击无法到达 ' + path)
  }

  return issues
}
