import { expect, it } from 'vitest'
import { database, seed } from './memory-database'
import {
  hasPersistedAppearance,
  readLegacyLocalAppearance,
} from '../appearance'
import { fetchOfflineVariantTree } from '@/composition/optimization/offline-lineage'
import { updateOfflineResume, updateOfflineResumeMeta } from '../mutations'
import { assertOfflineDerivation } from '../lineage'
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

it('异常父级环路拒绝展示，父稿已删除时把现存副本当作根稿', async () => {
  seed('local-a', { parent_resume_id: 'local-b' })
  seed('local-b', { parent_resume_id: 'local-a' })

  await expect(fetchOfflineVariantTree('local-a')).rejects.toThrow('循环')
  await database.delete('resumes', 'local-b')

  expect((await fetchOfflineVariantTree('local-a')).root).toMatchObject({
    resumeId: 'local-a',
    children: [],
  })

  await expect(fetchOfflineVariantTree('local-b')).rejects.toThrow(
    '源简历不存在',
  )
})

it('原件或草稿被删后，修改和标记操作都不能重建空白记录', async () => {
  const id = 'local-missing'

  await expect(updateOfflineResume(id, () => ({}))).rejects.toThrow(
    '简历不存在',
  )

  await expect(
    updateOfflineResumeMeta(
      id,
      { display_name: '改名' },
      { display_name: '原名' },
    ),
  ).rejects.toThrow('简历不存在')

  await expect(
    variants.cloneOfflineResumeAsDraft({
      assertCurrent: () => {},
      parentResumeId: id,
      parentSnapshot: {},
      jdText: '岗位',
      keywords: [],
    }),
  ).rejects.toThrow('源简历不存在')

  const draft = {
    draftId: id,
    parentResumeId: 'local-parent',
    jdText: '岗位',
    revision: 'v1',
    snapshot: {},
  }

  await expect(
    variants.applyOfflineVariantChanges(
      draft,
      { changes: [], keywords: [], matchRate: () => 0, generatedAt: 'now' },
      () => {},
    ),
  ).rejects.toThrow('副本已更改或删除')

  await expect(
    variants.markOfflineVariantFailed(draft, '失败'),
  ).rejects.toThrow('副本已更改或删除')

  expect(await database.count('resumes')).toBe(0)
})

it('无浏览器环境不读取旧版外观，数组不视作已保存的外观', () => {
  expect(readLegacyLocalAppearance()).toBeNull()
  expect(hasPersistedAppearance([])).toBe(false)
})

it('派生核实完整父链，四层允许、五层拒绝，旧父稿已删除时按剩余链长判断', async () => {
  seed('local-0')

  for (let depth = 1; depth <= 5; depth++) {
    seed('local-' + depth, {
      parent_resume_id: 'local-' + (depth - 1),
      derived_status: 'ready',
    })
  }

  await expect(assertOfflineDerivation('local-4')).resolves.toBeUndefined()

  await expect(assertOfflineDerivation('local-5')).rejects.toThrow(
    '派生层级上限',
  )

  await database.delete('resumes', 'local-0')
  await expect(assertOfflineDerivation('local-5')).resolves.toBeUndefined()
  seed('local-1', { parent_resume_id: 'local-5' })
  await expect(assertOfflineDerivation('local-5')).rejects.toThrow('循环')
})

it.each(['generating', 'failed'] as const)(
  '未完成的来源不能继续派生 %s',
  async (status) => {
    seed('local-source', { derived_status: status })

    await expect(assertOfflineDerivation('local-source')).rejects.toThrow(
      '源简历尚未生成成功',
    )
  },
)
