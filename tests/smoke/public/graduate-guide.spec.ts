import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

for (const width of [320, 390, 1024, 1440]) {
  test(
    '首次求职能从指南首屏读到范例，选择同一套单栏模板 · ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await page.goto('/resume-writing/no-internship')

      const article = page.locator('.lesson article')
      const example = article.getByRole('link', { name: '查看应届生简历范例' })

      await expect(example).toBeInViewport({ ratio: 1 })
      await expect(article).toContainText('校园经历')
      await expect(article).toContainText('课程项目')
      await expect(article).toContainText('前端')
      await expect(article).toContainText('试填')
      await expect(article).toContainText('周乔')

      await expect(article.locator('h1')).toHaveText(
        '没有实习经历，大学生简历怎么写？',
      )

      await expect(article.locator('a[href="/resume"]')).toHaveCount(0)

      await expect(example).toHaveAttribute(
        'href',
        '/resume-examples/new-graduate',
      )

      await expect(
        page.locator('.related a[href="/resume-examples/new-graduate"]'),
      ).toBeVisible()

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)

      await example.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/resume-examples\/new-graduate$/)

      const primary = page.getByRole('link', { name: '预览默认模板' })

      await expect(primary).toBeInViewport({ ratio: 1 })
      await expect(primary).toHaveAttribute('href', '/template?preview=default')
      await expect(page.locator('.paper')).toContainText('周乔')
      await expect(page.locator('.project')).toContainText('课程实践')
      await expect(page.locator('.paper')).toContainText('校园经历')
      await expect(page.locator('.recommendation')).toContainText('管理栏目')
      await expect(page.locator('.recommendation')).toContainText('实习经验')

      await expect(page.locator('.recommendation .jump')).toHaveAttribute(
        'href',
        '/template?preview=default',
      )

      await expect(page.locator('.recommendation h3 a')).toHaveAttribute(
        'href',
        '/resume-templates/default',
      )

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)

      await page
        .locator('.fieldwork a[href="/resume-writing/no-internship"]')
        .click()

      await expect(page).toHaveURL(/\/resume-writing\/no-internship$/)
    },
  )
}
