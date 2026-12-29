import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'
import { preview, type PreviewServer } from 'vite'
import type { OfflineResumeRecord } from '@/modules/resume/contracts/offline-record'
import { serveTemplate } from '../../support/playwright/template.ts'

const [oldDir, newDir, option] = process.argv.slice(2)

assert(
  oldDir && newDir && (!option || option === '--full'),
  '用法 node tests/smoke/library/measure.ts 旧包目录 新包目录 [--full]',
)

const full = option === '--full'

const builds = {
  before: { root: resolve(oldDir), origin: 'http://127.0.0.1:4198' },
  after: { root: resolve(newDir), origin: 'http://127.0.0.1:4199' },
}

const target = 'local-pilot-current'

// 文件导入的计时从选中文件开始。准备阶段明确等待正式页面，避免点击跨越首屏接管。
async function openCreation(page: Page) {
  await page
    .locator('[data-route-viewport]')
    .getByRole('button', { name: '创建简历', exact: true })
    .click()

  return page.getByRole('dialog')
}

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

type Build = typeof builds.before

type Sample = { group: string; width: number; round: number; reverse: boolean }

function* schedule(): Generator<Sample> {
  for (let round = 1; round <= (full ? 7 : 1); round++) {
    const reverse = round % 2 === 0

    for (const width of [1440, 767, 768])
      yield { group: 'download', width, round, reverse }

    if (round <= 3) yield { group: 'legacy', width: 1440, round, reverse }
  }

  if (full) {
    for (const [group, count, width] of [
      ['confirm', 12, 768],
      ['menu', 8, 768],
      ['desktop', 12, 1440],
    ] as const) {
      for (let round = 1; round <= count; round++)
        yield { group, width, round, reverse: round % 2 === 1 }
    }
  }

  for (let round = 1; round <= (full ? 7 : 1); round++)
    yield { group: 'restore', width: 1440, round, reverse: round % 2 === 0 }

  for (const width of [767, 768])
    yield { group: 'restore', width, round: 1, reverse: width === 767 }
}

// Playwright 的 storageState 类型未列出 indexedDB。保留真实建库产生的版本、索引及其他元数据。
type Database = {
  name: string
  stores: { name: string; records: { value: OfflineResumeRecord }[] }[]
}

async function localDB(page: Page) {
  const { origins } = await page.context().storageState({ indexedDB: true })

  const origin = origins.find((o) => o.origin === new URL(page.url()).origin)

  assert(origin)

  const { indexedDB } = origin as { indexedDB?: Database[] }

  const db = indexedDB?.find((d) => d.name === 'offline-resumes')
  const records = db?.stores.find((s) => s.name === 'resumes')?.records

  assert(db && records)

  return { db, records }
}

async function isolate(page: Page, origin: string) {
  await page.route('**/*', (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  )

  await page.routeWebSocket('**/*', () => {})
  await serveTemplate(page)

  await page.route('https://p0.invalid/rest/v1/rpc/get_app_github_stars', (r) =>
    r.fulfill({ json: null }),
  )

  page.setDefaultTimeout(15000)
}

async function prepare(browser: Browser) {
  const { origin } = builds.before

  const page = await browser.newPage({
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 940 },
  })

  try {
    await isolate(page, origin)
    await page.goto(origin + '/resume')

    const dialog = await openCreation(page)

    await dialog.getByRole('button', { name: /新建空白简历/ }).click()
    await dialog.getByRole('button', { name: '选择验收模板' }).click()
    await dialog.getByRole('button', { name: '下一步' }).click()
    await dialog.getByRole('textbox', { name: '简历名称' }).fill('测试同名稿')
    await dialog.getByRole('button', { name: '创建简历', exact: true }).click()
    await page.getByRole('textbox', { name: /姓名/ }).waitFor()

    const { db, records } = await localDB(page)

    assert.equal(records.length, 1)
    records.push(structuredClone(records[0]))

    for (const [index, { value }] of records.entries()) {
      assert(value.data.basics && value.data.templateBinding)
      value.resume_id = index ? 'local-pilot-second' : target
      value.data.basics.name = index ? '测试乙' : '测试甲'
      value.updated_at = value.created_at = index
        ? '2026-12-01T00:00:00Z'
        : '2026-12-02T00:00:00Z'
    }

    const legacy = structuredClone(db)

    const old = legacy.stores.find((s) => s.name === 'resumes')!.records[0]
      .value.data

    for (const field of ['templateBinding', 'spacing', 'theme', 'font'])
      Reflect.deleteProperty(old, field)

    return { db, legacy }
  } finally {
    await page.close()
  }
}

interface Timings {
  ready?: number
  lcp?: number
  lcpTag?: string
  clicks: number[]
  focuses: number[]
  anchors: number[]
  ops: { action: string; target: boolean; step: number; at: number }[]
  end?: number
}

declare const window: Window & { libraryTrace: Timings }

function trace({ id, restore }: { id: string; restore: boolean }) {
  const t: Timings = { clicks: [], focuses: [], anchors: [], ops: [] }

  window.libraryTrace = t

  for (const action of ['add', 'put', 'get', 'getAll'] as const) {
    const original = IDBObjectStore.prototype[action]

    Object.defineProperty(IDBObjectStore.prototype, action, {
      value: function (this: IDBObjectStore, ...args: unknown[]) {
        if (this.name === 'resumes' && !t.end) {
          const key = (args[0] as { resume_id?: string })?.resume_id ?? args[0]

          if (restore && action === 'add') id = String(key)

          t.ops.push({
            action,
            target: key === id,
            step: t.clicks.length,
            at: performance.now(),
          })
        }

        return Reflect.apply(original, this, args)
      },
    })
  }

  if (restore) {
    document.addEventListener(
      'change',
      (e) => {
        if (e.target instanceof HTMLInputElement && e.target.files?.length)
          t.clicks.push(performance.now())
      },
      true,
    )

    for (const key of ['replaceState', 'pushState'] as const) {
      const original = history[key]

      history[key] = function (...args) {
        if (
          !t.end &&
          t.clicks.length &&
          String(args[2]).includes('/resume/editor')
        )
          t.end = performance.now()

        return original.apply(this, args)
      }
    }

    return
  }

  function mark() {
    const row = document.querySelector('[data-resume-row="' + id + '"]')

    if (
      row &&
      row.getBoundingClientRect().height >= 3 &&
      row.querySelector('button:not(:disabled)')
    )
      t.ready = performance.now()
    else requestAnimationFrame(mark)
  }

  requestAnimationFrame(mark)

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as LargestContentfulPaint[]) {
      t.lcp = entry.startTime
      t.lcpTag = entry.element?.tagName
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true })

  document.addEventListener(
    'click',
    (e) => {
      const btn =
        e.target instanceof Element
          ? e.target.closest('button,[role=menuitem]')
          : null

      if (
        btn?.getAttribute('aria-label') === '备份' ||
        btn?.textContent?.trim() === '下载备份'
      )
        t.clicks.push(performance.now())
    },
    true,
  )

  const focus = HTMLElement.prototype.focus

  HTMLElement.prototype.focus = function (...args) {
    focus.apply(this, args)

    const i = t.clicks.length - 1

    if (
      i >= 0 &&
      document.activeElement === this &&
      this.getAttribute('aria-label') === '简历更多操作'
    )
      t.focuses[i] ??= performance.now()
  }

  const click = HTMLAnchorElement.prototype.click

  HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.href.startsWith('blob:'))
      t.anchors.push(performance.now())

    click.call(this)
  }
}

async function importFile(
  page: Page,
  phase: { stage: string },
  backup: Buffer,
) {
  const dialog = await openCreation(page)

  await dialog.getByRole('button', { name: /导入旧简历/ }).click()

  const file = dialog.locator('input[type=file]')

  await file.setInputFiles([])
  await page.waitForLoadState('networkidle')
  assert.equal((await localDB(page)).records.length, 0)
  phase.stage = 'file'

  await file.setInputFiles({
    name: 'resume.JSON',
    mimeType: 'application/json',
    buffer: backup,
  })

  await page.waitForURL(/\/resume\/editor/)
  phase.stage = 'editor'

  const { records } = await localDB(page)

  assert.equal(records.length, 1)

  const row = records[0].value

  assert(row.resume_id !== target && row.data.basics?.name === '测试甲')

  assert.deepEqual(
    row.data.templateBinding,
    JSON.parse(backup.toString()).data.templateBinding,
  )
}

async function downloadTwice(
  page: Page,
  phase: { stage: string },
  width: number,
  elapsed: number[],
) {
  let backup: Buffer | undefined

  await page.waitForFunction(() => window.libraryTrace.ready)
  await page.waitForLoadState('networkidle')
  assert.equal(await page.locator('[data-resume-row]').count(), 2)

  const card = page.locator('[data-resume-row="' + target + '"]')
  const press = width < 768 ? 'tap' : 'click'

  for (const next of ['first', 'repeat']) {
    if (width < 1440) {
      phase.stage = 'menu'
      await card.getByRole('button', { name: '简历更多操作' })[press]()
    }

    const trigger =
      width < 1440
        ? page.getByRole('menuitem', { name: '下载备份' })
        : card.getByRole('button', { name: '备份', exact: true })

    await trigger.waitFor()
    phase.stage = next

    const waiting = page.waitForEvent('download').then(async (dl) => {
      elapsed.push(
        await page.evaluate(
          () => performance.now() - window.libraryTrace.clicks.at(-1)!,
        ),
      )

      return dl
    })

    await trigger[press]()

    const dl = await waiting
    const bytes = await readFile(await dl.path())
    const file = JSON.parse(bytes.toString())

    assert(
      file.format === 'gresume-v1' &&
        file.data.basics.name === '测试甲' &&
        file.data.templateBinding.templateId === 'default',
    )

    assert(
      !Object.hasOwn(file, 'resume_id') &&
        !Object.hasOwn(file, 'parent_resume_id'),
    )

    assert(!backup || bytes.equals(backup))
    backup = bytes
  }

  assert(backup)

  return backup
}

async function run(
  browser: Browser,
  build: Build,
  sample: Sample,
  seed: Awaited<ReturnType<typeof prepare>>,
  backup?: Buffer,
) {
  const { origin, root } = build
  const { width, group } = sample
  const restore = group === 'restore'
  const db = group === 'legacy' ? seed.legacy : seed.db

  const state = {
    cookies: [],
    origins: [{ origin, localStorage: [], indexedDB: [db] }],
  }

  const page = await browser.newPage({
    viewport: { width, height: restore ? 960 : 940 },
    hasTouch: width < 768,
    serviceWorkers: 'block',
    storageState: restore ? undefined : state,
  })

  try {
    const cdp = await page.context().newCDPSession(page)

    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

    const requests: { stage: string; method: string; resource: string }[] = []
    const errors: string[] = []
    const phase = { stage: 'open' }

    cdp.on('Network.requestWillBeSent', ({ request }) => {
      const url = new URL(request.url)

      if (!['http:', 'https:'].includes(url.protocol)) return

      const api = url.pathname.match(
        /\/(official_resume_template_versions|official_resume_template_catalog|get_app_github_stars|resume-import)$/,
      )

      const asset =
        url.origin === origin && /^\/assets\/[\w.-]+\.js$/.test(url.pathname)

      requests.push({
        stage: phase.stage,
        method: request.method,
        resource: asset ? url.pathname.slice(8) : (api?.[1] ?? 'other'),
      })
    })

    page.on('pageerror', (e) => errors.push(e.name))
    await isolate(page, origin)
    await page.addInitScript(trace, { id: target, restore })
    await page.goto(origin + '/resume', { waitUntil: 'domcontentloaded' })

    const elapsed: number[] = []

    if (restore) {
      assert(backup)
      await importFile(page, phase, backup)
    } else {
      backup = await downloadTwice(page, phase, width, elapsed)
    }

    const stats = await page.evaluate(() => {
      const resource = performance
        .getEntriesByType('resource')
        .find((r) => r.name.includes('/assets/backup-')) as
        | PerformanceResourceTiming
        | undefined

      return {
        ...window.libraryTrace,
        chunkMs: resource && resource.responseEnd - resource.startTime,
      }
    })

    assert.deepEqual(errors, [])
    assert(!requests.some((r) => r.resource === 'resume-import'))

    assert.deepEqual(
      requests
        .filter((r) => r.resource.startsWith('backup-'))
        .map((r) => r.stage),
      [restore ? 'file' : 'first'],
    )

    const actions = stats.ops
      .filter((o) => o.step)
      .map((o) => [o.step, o.action, o.target])

    if (restore) {
      assert.deepEqual(actions, [
        [1, 'add', true],
        [1, 'get', true],
      ])

      assert(stats.end && stats.end >= stats.clicks[0])
      elapsed.push(stats.end - stats.clicks[0])
    } else {
      const reads = group === 'legacy' ? ['get', 'get', 'put'] : ['get']

      assert.deepEqual(actions, [
        ...reads.map((a) => [1, a, true]),
        [2, 'get', true],
      ])

      if (width < 1440) {
        for (const i of [0, 1])
          assert(
            stats.clicks[i] <= stats.focuses[i] &&
              stats.focuses[i] <= stats.anchors[i],
          )
      }
    }

    assert(elapsed.every(Number.isFinite))

    const scripts: Record<string, { count: number; bytes: number }> = {}

    for (const { stage, resource } of requests) {
      if (!resource.endsWith('.js')) continue

      const js = (scripts[stage] ??= { count: 0, bytes: 0 })

      js.count++
      js.bytes += (await stat(join(root, 'assets', resource))).size
    }

    return {
      backup,
      result: { elapsed, stats, scripts, digest: sha(backup), requests },
    }
  } finally {
    await page.close()
  }
}

const servers: PreviewServer[] = []
let browser: Browser | undefined

try {
  for (const { origin, root } of Object.values(builds)) {
    servers.push(
      await preview({
        configFile: false,
        build: { outDir: root },
        preview: {
          host: '127.0.0.1',
          port: Number(new URL(origin).port),
          strictPort: true,
        },
        logLevel: 'error',
      }),
    )
  }

  browser = await chromium.launch()

  const seed = await prepare(browser)
  const downloads = new Map<number, Buffer>()

  const manifest = async ({ root }: Build) =>
    sha(await readFile(join(root, '.vite/manifest.json')))

  const meta = {
    chromium: browser.version(),
    full,
    beforeManifest: await manifest(builds.before),
    afterManifest: await manifest(builds.after),
  }

  let pairs = 0

  for (const sample of schedule()) {
    const first = sample.reverse ? 'after' : 'before'
    const second = sample.reverse ? 'before' : 'after'
    const { group, width, round } = sample
    const input = group === 'restore' ? downloads.get(width) : undefined
    const a = await run(browser, builds[first], sample, seed, input)
    const b = await run(browser, builds[second], sample, seed, input)

    assert.equal(a.result.digest, b.result.digest)

    if (group === 'download') downloads.set(width, a.backup)

    process.stdout.write(
      JSON.stringify({
        ...meta,
        group,
        width,
        round,
        first,
        [first]: a.result,
        [second]: b.result,
      }) + '\n',
    )

    console.error(++pairs, group, width, round)
  }

  assert.equal(pairs, full ? 65 : 7)

  assert.equal(
    await manifest(builds.before),
    meta.beforeManifest,
    '测量期间基线包发生变化',
  )

  assert.equal(
    await manifest(builds.after),
    meta.afterManifest,
    '测量期间候选包发生变化',
  )
} finally {
  await browser?.close()

  for (const server of servers) await server.close()
}
