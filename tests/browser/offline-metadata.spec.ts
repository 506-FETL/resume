import { expect, test } from '@playwright/test'
import type { OfflineResumeRecord } from '@/lib/offline-resume-manager/database'
import { setupNetwork } from './page'

test('本地名称、版本与存在性走索引，仅缺少日期的旧记录读正文', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/options.html')

  const result = await page.evaluate(async () => {
    const dir = '/src/lib/offline-resume-manager/'

    const { getDB } = (await import(
      dir + 'database.ts'
    )) as typeof import('@/lib/offline-resume-manager/database')

    const queries = (await import(
      dir + 'queries.ts'
    )) as typeof import('@/lib/offline-resume-manager/queries')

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

    const first = await queries.getOfflineResumeOptions(20)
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
