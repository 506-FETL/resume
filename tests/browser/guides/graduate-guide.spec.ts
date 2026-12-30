import { createHash } from 'node:crypto'
import { expect, test } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { metadata } from '../../support/playwright/template'

for (const width of [375, 1366]) {
  test(
    '游客从无实习指南选用默认模板，本机创建后可继续编辑 · ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 840 })

      await page.emulateMedia({
        reducedMotion: width === 375 ? 'reduce' : 'no-preference',
      })

      await setupNetwork(page, baseURL)

      await page.route(
        '**/official_resume_example_versions?*',
        async (route) => {
          const content = JSON.stringify({
            ...metadata.defaultExample,
            name: '应届生',
            projectionReferenceDate: '2026-12-01',
            content: await page.evaluate(async () => {
              const path = '/src/modules/resume/creation/profile-example.ts'

              const { createProfileExample } = (await import(
                path
              )) as typeof import('@/modules/resume/creation/profile-example')

              return createProfileExample('graduate')
            }),
          })

          const content_hash = createHash('sha256')
            .update(content)
            .digest('hex')

          await route.fulfill({ json: [{ content, content_hash }] })
        },
      )

      await page.route('**/official_template_card_summaries?*', (route) =>
        route.fulfill({ json: [] }),
      )

      await page.route('**/rpc/official_resume_template_facets*', (route) =>
        route.fulfill({ json: { styles: ['简约'], layouts: ['单栏'] } }),
      )

      const lookups: string[] = []

      page.on('request', (request) => {
        const url = new URL(request.url())

        if (url.pathname.endsWith('/official_resume_template_catalog'))
          lookups.push(url.searchParams.get('template_id') ?? '')
      })

      await page.goto('/resume-writing/no-internship')

      await page
        .getByRole('link', { name: '查看应届生简历范例' })
        .click({ timeout: 5000 })

      await page.getByRole('link', { name: '预览默认模板' }).click()

      const dialog = page.getByRole('dialog')

      await expect(
        dialog.getByRole('heading', { name: '验收模板' }),
      ).toBeVisible()

      await expect(page).toHaveURL(/\/template$/)
      expect(lookups).toEqual(['eq.default'])

      const use = dialog.getByRole('button', { name: '使用此模板' })

      await expect(use).toBeEnabled({ timeout: 12000 })
      await use.click()

      const title = dialog.getByRole('textbox', { name: '简历名称' })

      await expect(title).toBeEditable()
      await expect(page).toHaveURL(/\/template$/)
      await dialog.getByRole('button', { name: '返回预览' }).click()
      await expect(use).toBeFocused()
      await use.press('Enter')
      await title.fill('校园运营申请')
      await title.press('Escape')
      await expect(dialog).toBeHidden()

      await page.goto('/template?preview=default')
      await use.click()
      await expect(title).toHaveValue('校园运营申请')

      const description = dialog.getByRole('textbox', { name: '描述（选填）' })

      await description.fill('应届生投递')

      await expect
        .poll(() =>
          page.evaluate(async (key) => {
            const path = '/src/modules/resume/creation/adapters/drafts.ts'
            const { openTemplateCreationDraft } = await import(path)
            const { draft } = await openTemplateCreationDraft(key)

            return draft?.description
          }, `guest:${metadata.templateId}@${metadata.currentVersion}`),
        )
        .toBe('应届生投递')

      await expect(description).toBeFocused()
      await page.reload()
      await page.goto('/template?preview=default')
      await use.click()
      await expect(title).toHaveValue('校园运营申请')
      await expect(description).toHaveValue('应届生投递')

      await dialog
        .getByRole('button', { name: '创建简历', exact: true })
        .click()

      await expect(page).toHaveURL(/\/resume\/editor/)

      const preview = page.getByRole('region', { name: '页面内容' })

      await expect(preview.getByText('示例用户', { exact: true })).toBeVisible({
        timeout: 15000,
      })

      await page.getByRole('button', { name: '编辑简历', exact: true }).click()

      const name = page.getByRole('textbox', { name: /姓名/ })
      const manage = page.getByRole('button', { name: '管理栏目' })
      const internship = page.getByRole('switch', { name: /实习经验/ })

      await expect(name).toHaveValue('示例用户', { timeout: 15000 })

      await manage.click()

      await expect(internship).toBeChecked()
      await internship.click()

      await page.getByRole('button', { name: '确认', exact: true }).click()
      await expect(manage).toBeFocused()

      await name.fill('周禾')
      await expect(page.getByText('有未保存的更改')).toBeVisible()

      await expect(page.getByText(/已保存到本地/)).toBeVisible({
        timeout: 10000,
      })

      await page.reload()

      await expect(preview.getByText('周禾', { exact: true })).toBeVisible({
        timeout: 15000,
      })

      await page.getByRole('button', { name: '编辑简历', exact: true }).click()

      await manage.click()

      await expect(internship).toBeVisible()
      await expect(internship).not.toBeChecked()
    },
  )
}
