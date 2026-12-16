import { period, shift, type SearchData } from './model.ts'

export function example(urls: string[]): SearchData {
  const current = period('2026-12-12')
  const previous = period(shift(current.endDate, -28))

  for (const [i, p] of [previous, current].entries()) {
    const scale = 1 + i * 0.2

    p.total = {
      clicks: 150 + 40 * i,
      impressions: 8000 * scale,
      position: 10.5 - i,
    }

    p.pages.set(urls[0], {
      clicks: 100 + 30 * i,
      impressions: 4000 * scale,
      position: 8.2 - i,
    })

    p.pages.set(urls[1], {
      clicks: 35 - 5 * i,
      impressions: 2600 * scale,
      position: 11.4 + i,
    })

    p.queries.set('简历模板怎么选', {
      clicks: 12 - 2 * i,
      impressions: 800 * scale,
      position: 10.2 + i,
    })

    p.queries.set('在线制作简历', {
      clicks: 33 + 8 * i,
      impressions: 1400 * scale,
      position: 6.2 - i,
    })
  }

  return {
    current,
    previous,
    sitemap: '示例地图已处理',
    errors: [],
    inspections: urls.map((url, i) => ({
      url,
      verdict: i === 1 ? 'NEUTRAL' : i === 2 ? 'VERDICT_UNSPECIFIED' : 'PASS',
      coverageState:
        i === 1
          ? '重复网页，Google 选择了其他规范网址'
          : i === 2
            ? '暂无数据'
            : '已收录',
      googleCanonical: i === 1 ? urls[0] : undefined,
      lastCrawlTime: i === 2 ? undefined : '2026-12-11T06:00:00Z',
    })),
  }
}
