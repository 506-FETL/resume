import { expect, test } from '../../support/playwright/test'
import { createExample } from '../../support/playwright/editor-example'
import { definition } from '../../support/playwright/template'
import { image, pixel } from './template-gallery'

test('模板装饰图按哈希从公开桶加载，预览和打印共用原地址', async ({
  page,
  baseURL,
}) => {
  const url =
    'https://p0.invalid/storage/v1/object/public/resume-template-previews/' +
    image.hash

  const content = JSON.stringify({
    ...definition,
    capabilities: ['images'],
    assets: [
      {
        id: 'logo',
        required: true,
        sha256: image.hash,
        width: 1,
        height: 1,
        mimeType: image.mimeType,
        bytes: pixel.length,
      },
    ],
    document: [
      { id: 'logo', type: 'image', asset: 'logo', alt: '装饰图' },
      ...definition.document,
    ],
  })

  await page.addInitScript(() => {
    if (window === parent) return

    window.print = () => {
      const logo = document.querySelector<HTMLImageElement>(
        '[data-resume-page] img[alt="装饰图"]',
      )

      if (logo?.naturalWidth)
        parent.document.body.dataset.printedLogo = logo.src
    }
  })

  const originalRequests: string[] = []

  page.on('request', (request) => {
    if (request.url().includes('/rest/v1/official_resume_assets'))
      originalRequests.push(request.url())
  })

  await createExample(page, baseURL, async () => {
    await page.route('**/official_resume_template_versions?*', (route) =>
      route.fulfill({ json: [{ content }] }),
    )

    await page.route(url, (route) =>
      route.fulfill({ contentType: image.mimeType, body: pixel }),
    )
  })

  await expect(
    page.locator('[data-resume-page] img[alt="装饰图"]').first(),
  ).toHaveAttribute('src', url)

  await page.getByRole('button', { name: '导出简历' }).click()
  await page.getByRole('button', { name: '导出 PDF' }).click()

  await expect(page.locator('body')).toHaveAttribute('data-printed-logo', url, {
    timeout: 15000,
  })

  expect(originalRequests).toEqual([])
})
