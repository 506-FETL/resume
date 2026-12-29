import { afterEach, expect, it, vi } from 'vitest'
import { seed, transaction } from './memory-database'
import {
  readOfflineResumeOption,
  readOfflineResumeOptionPage,
} from '../options'
import {
  readOfflineResumeRevision,
  readOfflineResumeJobDescription,
  readOfflineResumeSection,
} from '../queries'
import { readOfflineResumeTree } from '../lineage'
import { getOfflineResumeLibraryGroups } from '../library-index'

afterEach(() => {
  vi.unstubAllGlobals()
})

function trackOptions() {
  const bound = vi.fn((from: string[]) => from[0])

  vi.stubGlobal('IDBKeyRange', { lowerBound: () => undefined, bound })

  const tx = transaction('resumes')

  transaction.mockClear()
  transaction.mockReturnValueOnce(tx)

  const get = vi.spyOn(tx.store, 'get')
  const index = tx.store.index('option_metadata')
  const original = tx.store.index

  const key = vi.fn((id: unknown) => ({
    key: [id, '名称', '2026-01-01', '2026-02-02'],
  }))

  tx.store.index = (name) =>
    name === 'option_metadata'
      ? { ...index, openKeyCursor: key }
      : original(name)

  return { get, key }
}

it('同一只读快照确定下一页并只读取本页元数据，不加载正文或多余的一条', async () => {
  for (let n = 1; n <= 4; n++)
    seed('local-' + n, { updated_at: '2026-02-0' + n })

  const { get, key } = trackOptions()
  const page = await readOfflineResumeOptionPage(1, 2)

  expect(page).toMatchObject({
    hasMore: true,
    items: [{ resume_id: 'local-3' }, { resume_id: 'local-2' }],
  })

  expect(key.mock.calls.map(([id]) => id)).toEqual(['local-3', 'local-2'])
  expect(get).not.toHaveBeenCalled()
  expect(transaction.mock.calls).toEqual([['resumes', 'readonly']])
})

it('选中项使用指定 ID，索引缺项时仅读旧记录并保留修订', async () => {
  const { get } = trackOptions()

  expect(await readOfflineResumeOption('local-picked')).toEqual({
    resume_id: 'local-picked',
    display_name: '名称',
    created_at: '2026-01-01',
    updated_at: '2026-02-02',
  })

  expect(get).not.toHaveBeenCalled()

  seed('local-old', { updated_at: '', display_name: '旧简历' })

  const page = await readOfflineResumeOptionPage(0, 2)

  expect(page).toMatchObject({
    hasMore: false,
    items: [{ resume_id: 'local-old', display_name: '旧简历', updated_at: '' }],
  })

  expect(await readOfflineResumeRevision('local-old')).toBe('')

  await expect(readOfflineResumeOption('missing')).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })
})

it('读取岗位描述只返回指定内容，非法栏目在读取数据库前被拒绝', async () => {
  await expect(
    readOfflineResumeSection('local-a', 'display_name' as 'basics'),
  ).rejects.toThrow('简历栏目无效')

  expect(transaction).not.toHaveBeenCalled()

  seed('local-a', { linked_jd_text: '职位描述', updated_at: 'r1' })
  seed('local-b')

  expect(await readOfflineResumeJobDescription('local-a')).toEqual({
    linked_jd_text: '职位描述',
    updated_at: 'r1',
  })

  expect(await readOfflineResumeJobDescription('local-b')).toEqual({
    linked_jd_text: null,
    updated_at: '2026-02-01',
  })
})

it('完整追溯父链后限制返回深度和摘要，不暴露数据库记录或正文', async () => {
  seed('a')

  seed('b', {
    parent_resume_id: 'a',
    linked_jd_text: 'ABC',
    data: { self_evaluation: { content: '不应返回' } },
  })

  seed('c', { parent_resume_id: 'b' })

  const root = await readOfflineResumeTree('c', {
    maxDepth: 1,
    excerptLength: 2,
  })

  expect(root.resumeId).toBe('a')

  expect(root.children).toEqual([
    {
      resumeId: 'b',
      displayName: 'b',
      jdSnippet: 'AB',
      generatedAt: null,
      derivedStatus: null,
      matchRate: null,
      children: [],
    },
  ])

  expect(transaction.mock.calls).toEqual([['resumes', 'readonly']])
})

it('派生分组和就绪统计来自一次只读事务，生成中和失败副本继续可见', async () => {
  seed('a')
  seed('b', { parent_resume_id: 'a', derived_status: 'ready' })
  seed('c', { parent_resume_id: 'a', derived_status: 'generating' })
  seed('d', { parent_resume_id: 'c', derived_status: 'failed' })

  const groups = await getOfflineResumeLibraryGroups()

  expect(groups.counts).toEqual({
    all: 4,
    roots: 1,
    variants: 3,
    readyVariants: 1,
    pending: 2,
  })

  expect(groups.ready).toEqual(new Set(['b']))
  expect(groups.pending).toEqual(new Set(['c', 'd']))
  expect(transaction.mock.calls).toEqual([['resumes', 'readonly']])
})
