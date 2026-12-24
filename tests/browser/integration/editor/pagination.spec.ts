import { expect, test } from '../../../support/playwright/test'
import { setupNetwork } from '../../../support/playwright/network'
import { definition } from '../../../support/playwright/template'

test('分页只略过超出末页的留白，保留真实末行和不可拆分的元素', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/fixtures/options/options.html')

  const results = await page.evaluate(async () => {
    const path = '/src/modules/template/ui/pagination/utils/measurement.ts'

    const { measurePaginationSnapshot } = (await import(
      path
    )) as typeof import('@/modules/template/ui/pagination/utils/measurement')

    const viewport = document.createElement('div')
    const source = document.createElement('div')

    viewport.style.cssText = 'width:300px;height:100px'
    source.style.cssText = 'font:14px/24px sans-serif;padding-bottom:24px'
    viewport.append(source)
    document.body.append(viewport)

    function measure(tail: string, region = false) {
      source.innerHTML =
        '<div>第一行<br>第二行<br>第三行<br>第四行</div>' + tail

      const container = region ? viewport : source

      if (region) {
        source.dataset.resumeRegionSource = 'main'
        viewport.dataset.resumeRegionViewport = 'main'
      }

      return measurePaginationSnapshot({
        page: viewport,
        source: container,
        viewport,
        fontFamily: 'sans-serif',
      }).regions[0].segments.map((segment) => [segment.start, segment.end])
    }

    return {
      blank: measure(''),
      extra: measure('<div>最后一行</div>'),
      atomic: measure('<div data-pagination-atomic style="height:18px"></div>'),
      multiple: measure('<div>第五行<br>第六行<br>第七行<br>第八行</div>'),
      region: measure('', true),
    }
  })

  expect(results.extra).toHaveLength(2)
  expect(results.atomic).toHaveLength(2)
  expect(results.blank).toEqual([[0, 100]])
  expect(results.multiple).toHaveLength(2)
  expect(results.region).toEqual([[0, 100]])
})

test('未声明分页规则的栏目标题随第一行换页，后面的正文允许跨页', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/fixtures/options/options.html')

  const positions = await page.evaluate(async (template) => {
    const root = '/src/modules/template/ui/'
    const fixture = '/tests/browser/fixtures/editor/pagination-heading.tsx'

    const { mountHeading } = (await import(
      fixture
    )) as typeof import('../../fixtures/editor/pagination-heading')

    const { measurePaginationSnapshot } = (await import(
      root + 'pagination/utils/measurement.ts'
    )) as typeof import('@/modules/template/ui/pagination/utils/measurement')

    const viewport = document.createElement('div')
    const source = document.createElement('div')

    viewport.style.cssText = 'width:300px;height:100px'
    source.style.cssText = 'font:14px/24px sans-serif'
    source.innerHTML =
      '<div>一<br>二<br>三</div><div data-pagination-atomic></div><div>首行<br>第二行<br>第三行<br>第四行<br>最后一行</div>'

    mountHeading(
      source.querySelector<HTMLElement>('[data-pagination-atomic]')!,
      template,
    )

    viewport.append(source)
    document.body.append(viewport)

    return measurePaginationSnapshot({
      page: viewport,
      viewport,
      source,
      fontFamily: 'sans-serif',
    }).segments.map((s) => s.end)
  }, definition)

  expect(positions[0]).toBeLessThanOrEqual(72)
  expect(positions[1]).toBeGreaterThanOrEqual(120)
  expect(positions).toHaveLength(3)
})
