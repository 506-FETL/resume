import { test as base } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { measure } from './coverage'

export { expect, type Locator, type Page, type Route } from '@playwright/test'

export const test = base.extend({
  page: async ({ page, browserName, baseURL }, use, info) => {
    const directory = process.env.FRONTEND_COVERAGE_DIR

    if (!directory || browserName !== 'chromium' || !baseURL) return use(page)

    const stop = await measure(page, directory, baseURL)

    await use(page)

    const entries = await stop()

    await writeFile(
      join(directory, info.testId + '.json'),
      JSON.stringify(entries),
    )
  },
})
