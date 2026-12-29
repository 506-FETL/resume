import { expect, test } from '../../../support/playwright/test'
import type { OfflineResumeRecord } from '@/modules/resume/adapters/indexeddb/storage/database'
import { setupNetwork } from '../../../support/playwright/network'

test('本地名称、版本与存在性走索引，仅缺少日期的旧记录读正文', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/fixtures/options/options.html')

  const result = await page.evaluate(async () => {
    const dir = '/src/modules/resume/adapters/indexeddb'

    const { getDB } = (await import(
      dir + '/storage/database.ts'
    )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

    const queries = (await import(
      dir + '/queries.ts'
    )) as typeof import('@/modules/resume/adapters/indexeddb/queries')

    const db = await getDB()
    const tx = db.transaction('resumes', 'readwrite')

    for (let i = 0; i < 23; i++) {
      const row = {
        resume_id: 'local-' + i,
        display_name: '同名',
        created_at: '2026-12-01',
        updated_at: '2026-12-' + String(i + 1).padStart(2, '0'),
        type: 'default',
        data: { basics: { name: '原文'.repeat(16000) } },
      }

      if (i === 0) Reflect.deleteProperty(row, 'updated_at')

      await tx.store.put(row as OfflineResumeRecord)
    }

    await tx.done

    const reads: unknown[] = []
    const get = IDBObjectStore.prototype.get

    IDBObjectStore.prototype.get = function (key) {
      if (this.name === 'resumes') reads.push(key)

      return get.call(this, key)
    }

    const read = queries.getOfflineResumeProjection
    const version = await read('local-22', ['updated_at'])
    const name = await read('local-21', ['display_name', 'resume_id'])
    const old = await read('local-0', ['updated_at'])

    const missing = await read('local-missing', ['resume_id']).catch(
      (e) => e.code,
    )

    const { getOfflineResumeOptions } = (await import(
      dir + '/options.ts'
    )) as typeof import('@/modules/resume/adapters/indexeddb/options')

    const first = await getOfflineResumeOptions(20)
    const ids = first.map((r) => r.resume_id)

    const updated = {
      resume_id: 'local-22',
      display_name: '修改后',
      type: 'default' as const,
      created_at: '2026-12-01',
      updated_at: '2026-12-24',
      data: {},
    }

    await db.put('resumes', updated)

    const next = await read('local-22', ['updated_at', 'display_name'])

    const legacy = await read('local-0', ['basics'])

    return {
      version,
      name,
      next,
      old: old.updated_at === undefined,
      missing,
      ids,
      reads,
      body: Boolean(legacy.basics),
    }
  })

  expect(result.version).toEqual({ updated_at: '2026-12-23' })

  expect(result.next).toEqual({
    updated_at: '2026-12-24',
    display_name: '修改后',
  })

  expect(result.name).toEqual({ display_name: '同名', resume_id: 'local-21' })

  expect(result.ids).toEqual(
    Array.from({ length: 20 }, (_, i) => 'local-' + (22 - i)),
  )

  expect(result.old && result.body).toBe(true)
  expect(result.missing).toBe('RESUME_NOT_FOUND')
  expect(result.reads).toEqual(['local-0', 'local-0'])
})

test('本地库同批搜索顺序扫描名称和描述各一次，写入失效后重新读取', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/fixtures/options/options.html')

  const result = await page.evaluate(async () => {
    const src = '/src/'

    const { getDB } = (await import(
      src + 'modules/resume/adapters/indexeddb/storage/database.ts'
    )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

    const { createLibraryRuntime, getQueryCache, readLocalIndex, clearCache } =
      (await import(
        src + 'modules/resume/library/store/library/load-cache.ts'
      )) as typeof import('@/modules/resume/library/store/library/load-cache')

    const db = await getDB()
    const tx = db.transaction('resumes', 'readwrite')
    const runtime = createLibraryRuntime()

    const row = (index: number): OfflineResumeRecord => ({
      resume_id: 'local-' + index,
      display_name: '简历' + index,
      description: index % 2 ? 'React' : undefined,
      created_at: '2026-12-01',
      updated_at: '2026-12-' + String(index + 1).padStart(2, '0'),
      type: 'default',
      data: {},
    })

    for (let i = 0; i < 24; i++) {
      const item = row(i)

      if (!i) Reflect.deleteProperty(item, 'updated_at')
      if (i === 1) {
        item.parent_resume_id = 'local-2'
        item.derived_status = 'ready'
      }

      await tx.store.put(item)
    }

    await tx.done

    let active = 0
    let maxActive = 0
    const scans: string[] = []
    const open = IDBIndex.prototype.openKeyCursor

    IDBIndex.prototype.openKeyCursor = function (...args) {
      const request = open.apply(this, args)

      scans.push(this.name)
      active += 1
      maxActive = Math.max(maxActive, active)

      request.addEventListener('success', () => {
        if (!request.result) active -= 1
      })

      return request
    }

    const find = (query: string) =>
      readLocalIndex(
        getQueryCache(runtime, query),
        query,
        getQueryCache(runtime, ''),
      )

    await find('')

    const before = scans.length

    const [text, name] = await Promise.all([find('react'), find('简历')])

    for (let i = 0; i < 5; i++) await find(String(i))

    const initialScans = scans.slice().sort()

    await db.put('resumes', { ...row(1), description: 'Vue' })
    clearCache(runtime)

    const changed = await find('vue')

    return {
      before,
      maxActive,
      initialScans,
      scans: scans.sort(),
      text: text.all,
      variants: text.variants,
      last: name.all.at(-1),
      changed: changed.all,
    }
  })

  expect(result.before).toBe(0)
  expect(result.maxActive).toBe(1)
  expect(result.initialScans).toEqual(['description', 'display_name'])

  expect(result.scans).toEqual([
    'description',
    'description',
    'display_name',
    'display_name',
  ])

  expect(result.text).toEqual(
    Array.from({ length: 12 }, (_, i) => 'local-' + (23 - i * 2)),
  )

  expect(result.variants).toEqual(['local-1'])
  expect(result.last).toBe('local-0')
  expect(result.changed).toEqual(['local-1'])
})
