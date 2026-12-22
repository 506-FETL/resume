import { expect, it } from 'vitest'
import {
  database,
  seed,
} from '../../../../resume/adapters/indexeddb/__SPEC__/memory-database'
import {
  hasPersistedAppearance,
  readLegacyLocalAppearance,
} from '../../../../resume/adapters/indexeddb/appearance'
import { fetchOfflineVariantTree } from '../lineage'
import {
  updateOfflineResume,
  updateOfflineResumeMeta,
} from '../../../../resume/adapters/indexeddb/mutations'
import * as variants from '../variants'

it('从中间节点查找根简历，沿索引读取派生树并限制岗位摘要长度', async () => {
  seed('local-a')

  seed('local-b', {
    parent_resume_id: 'local-a',
    derived_status: 'ready',
    linked_jd_text: '岗位'.repeat(60),
  })

  seed('local-c', { parent_resume_id: 'local-b' })

  const lineage = await fetchOfflineVariantTree('local-b')

  expect(lineage).toMatchObject({
    currentId: 'local-b',
    root: {
      resumeId: 'local-a',
      children: [
        {
          resumeId: 'local-b',
          derivedStatus: 'ready',
          jdSnippet: '岗位'.repeat(40),
          children: [{ resumeId: 'local-c', children: [] }],
        },
      ],
    },
  })
})

it('异常父级环路不得重复返回节点，缺失父级时提示无法定位', async () => {
  seed('local-a', { parent_resume_id: 'local-b' })
  seed('local-b', { parent_resume_id: 'local-a' })

  const { root } = await fetchOfflineVariantTree('local-a')

  expect(root.children).toMatchObject([{ resumeId: 'local-a', children: [] }])
  await database.delete('resumes', 'local-b')

  await expect(fetchOfflineVariantTree('local-a')).rejects.toThrow(
    '简历节点不存在',
  )
})

it('原件或草稿被删后，修改和标记操作都不能重建空白记录', async () => {
  const id = 'local-missing'

  await expect(updateOfflineResume(id, {})).rejects.toThrow('简历不存在')

  await expect(
    updateOfflineResumeMeta(id, { display_name: '改名' }),
  ).rejects.toThrow('简历不存在')

  await expect(
    variants.setVariantFieldsOffline(id, { derived_status: 'ready' }),
  ).rejects.toThrow('简历不存在')

  await expect(
    variants.cloneOfflineResumeAsDraft({
      parentResumeId: id,
      jdText: '岗位',
      keywords: [],
    }),
  ).rejects.toThrow('源简历不存在')

  await expect(variants.applyOfflineVariantChanges(id, [])).rejects.toThrow(
    '草稿不存在',
  )

  await expect(
    variants.markOfflineVariantReady(id, {
      matchRate: 1,
      generatedAt: '2026-01-01',
    }),
  ).rejects.toThrow('草稿不存在')

  await expect(variants.markOfflineVariantFailed(id, '失败')).rejects.toThrow(
    '草稿不存在',
  )

  expect(await database.count('resumes')).toBe(0)
})

it('无浏览器环境不读取旧版外观，数组不视作已保存的外观', () => {
  expect(readLegacyLocalAppearance()).toBeNull()
  expect(hasPersistedAppearance([])).toBe(false)
})
