// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import type { VariantChange } from '@/modules/resume/contracts/schema/variant/types'
import { DraftConflict } from '@/modules/resume/contracts/variant-draft'
import { createEvidenceRecorder } from '../../evidence'
import type { GenerationScope } from '../../../contracts/variant'
import type { VariantGenerationPorts } from '../ports'
import { generateVariant } from '../generate'

const args = {
  parentResumeId: 'source',
  jdText:
    '负责前端组件、业务表单和页面样式的开发维护，与产品设计共同推进高质量交付。',
}

const keywords = ['组件', '表单', '样式']

const changes: VariantChange[] = keywords.map((key, index) => ({
  section: 'work_experience',
  itemId: 'id' + index,
  fieldPath: 'description',
  before: '负责页面开发' + index,
  after: '负责' + key + '开发' + index,
  matchedKeywords: [key],
  reason: '聚焦岗位',
}))

const snapshot = {
  work_experience: normalizeResumeSection('work_experience', {
    items: changes.map((c) => ({ entryId: c.itemId, workInfo: c.before })),
  }),
}

const metadata = {
  changes,
  keywords,
  matchRate: 0.45,
  generatedAt: '2026-12-22T02:00:00Z',
}

function fixture() {
  const ctrl = new AbortController()
  const report = vi.fn()

  const scope: GenerationScope = {
    ownerId: null,
    signal: ctrl.signal,
    assertCurrent: () => ctrl.signal.throwIfAborted(),
    report,
  }

  const prepare = vi.fn(async () => ({ evidence: [], resolutions: {} }))

  const clone = vi.fn(async () => ({
    ...args,
    snapshot,
    draftId: 'copy',
    revision: 'r1',
  }))

  const apply = vi.fn(async () => ({ metadata, revision: 'r2' }))
  const release = vi.fn(async () => {})
  const reserve = vi.fn(async () => ({ draftId: 'copy', newlyReserved: true }))

  const ports: VariantGenerationPorts = {
    model: {
      parse: async () => JSON.stringify({ keywords }),
      rewrite: async () => JSON.stringify({ changes }),
    },
    drafts: {
      assertCanDerive: async () => {},
      readParent: async () => ({ mode: 'offline', snapshot }),
      clone,
      apply,
    },
    preparation: {
      flush: async () => {},
      load: prepare,
      reserve,
      update: async () => {},
      derive: () => [],
      release,
    },
    now: () => metadata.generatedAt,
  }

  return {
    ports,
    scope,
    report,
    ctrl,
    clone,
    apply,
    release,
    reserve,
    run: () => generateVariant(args, scope, ports),
  }
}

it('仅注入业务能力即可完成离线改写，采用实际回执的匹配率、时钟和修订', async () => {
  const { run, report, apply, release } = fixture()

  const result = await run()

  expect(result).toMatchObject({
    draft: { revision: 'r2', status: 'ready', draftId: 'copy' },
    metadata,
  })

  expect(report.mock.calls.map(([event]) => event.stage)).toEqual([
    'keywords',
    'draft',
  ])

  expect(apply).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 'r1' }),
    expect.objectContaining({
      changes,
      keywords,
      generatedAt: metadata.generatedAt,
    }),
    expect.any(Function),
  )

  expect(release).toHaveBeenCalledAfter(apply)

  expect(release).toHaveBeenCalledWith(
    JSON.stringify([null, 'source', args.jdText, null]),
    'copy',
  )
})

it('读取证据期间失去账户，未给旧操作创建重试映射', async () => {
  const { ports, ctrl, reserve, clone, run } = fixture()

  ports.preparation.load = async () => {
    ctrl.abort(new Error('用户已切换'))

    return { evidence: [], resolutions: {} }
  }

  await expect(run()).rejects.toThrow('用户已切换')
  expect(reserve).not.toHaveBeenCalled()
  expect(clone).not.toHaveBeenCalled()
})

it('同号恢复时发现人工修改，释放映射并放弃该副本，不能继续调用改写', async () => {
  const { ports, clone, apply, report, release, run } = fixture()

  clone.mockRejectedValueOnce(new DraftConflict())

  const rewrite = vi.spyOn(ports.model, 'rewrite')

  await expect(run()).rejects.toThrow('副本已更改')
  expect(release).toHaveBeenCalledOnce()
  expect(report).toHaveBeenLastCalledWith({ stage: 'conflict' })
  expect(rewrite).not.toHaveBeenCalled()
  expect(apply).not.toHaveBeenCalled()
})

it('旧版离线稿缺少改写记录所指栏目时保留原稿，只收集仍可定位的证据', () => {
  const { derivedEvidence } = createEvidenceRecorder({
    toText: (s) => s,
    updatePreparation: async () => {},
    onFailure: vi.fn(),
  })

  expect(derivedEvidence(metadata, {})).toEqual([])
  expect(derivedEvidence(metadata, snapshot)).toHaveLength(3)
})

it('短岗位描述在调用模型和登记副本前停止', async () => {
  const { ports, scope, reserve } = fixture()
  const parse = vi.spyOn(ports.model, 'parse')

  await expect(
    generateVariant({ ...args, jdText: '  职位  ' }, scope, ports),
  ).rejects.toThrow('至少')

  expect(parse).not.toHaveBeenCalled()
  expect(reserve).not.toHaveBeenCalled()
})

it.each([true, false])(
  '复用和新解析的关键词都在去重后核对下限，复用=%s',
  async (reuse) => {
    const { ports, scope, reserve, clone } = fixture()
    const words = [' 编程', '编程', ' ', '前端']

    ports.model.parse = async () => JSON.stringify({ keywords: words })

    await expect(
      generateVariant(
        { ...args, reuseKeywords: reuse ? words : undefined },
        scope,
        ports,
      ),
    ).rejects.toThrow('关键词太少')

    expect(reserve).not.toHaveBeenCalled()
    expect(clone).not.toHaveBeenCalled()
  },
)

it('迁移后的明确重试只恢复所选副本，不再按新父稿预留或覆盖现有证据', async () => {
  const { ports, scope, reserve, release, clone } = fixture()
  const retryDraft = { draftId: 'migrated', revision: 'r0' }
  const update = vi.spyOn(ports.preparation, 'update')

  scope.ownerId = 'owner'
  ports.drafts.readParent = async () => ({
    mode: 'cloud',
    snapshot: {
      ...snapshot,
      templateBinding: {
        source: 'official',
        templateId: 'classic',
        templateVersion: 1,
      },
    },
  })

  clone.mockResolvedValueOnce({
    ...args,
    ...retryDraft,
    snapshot,
    revision: 'r1',
  })

  const result = await generateVariant({ ...args, retryDraft }, scope, ports)

  expect(clone).toHaveBeenCalledWith(
    expect.objectContaining({
      draftId: 'migrated',
      retryRevision: 'r0',
      ownerId: 'owner',
    }),
  )

  expect(result.draft).toMatchObject({ draftId: 'migrated', revision: 'r2' })
  expect(reserve).not.toHaveBeenCalled()
  expect(update).not.toHaveBeenCalled()
  expect(release).toHaveBeenCalledWith(expect.any(String), 'migrated')
})

it('修改失败副本的原文后另建，不接管另一份相同岗位的预留，原请求仍可续用', async () => {
  const { ports, scope, reserve, release } = fixture()
  const forkedFrom = { draftId: 'failed-other', revision: 'r0' }
  const changed = { ...args, forkedFrom }

  await generateVariant(changed, scope, ports)

  const key = JSON.stringify([
    null,
    args.parentResumeId,
    args.jdText,
    null,
    'failed-other',
    'r0',
  ])

  expect(reserve).toHaveBeenCalledWith(key, true)
  expect(release).toHaveBeenCalledWith(key, 'copy')

  const { clone } = ports.drafts

  await generateVariant(
    {
      ...changed,
      retryDraft: { draftId: 'copy', revision: 'r1', attemptId: 'request' },
    },
    scope,
    ports,
  )

  expect(clone).toHaveBeenLastCalledWith(
    expect.objectContaining({
      draftId: 'copy',
      retryRevision: 'r1',
      retryAttemptId: 'request',
    }),
  )

  expect(reserve).toHaveBeenCalledTimes(1)
  expect(release).toHaveBeenLastCalledWith(key, 'copy')
})

it('遇到别的窗口已接续明确重试时，不释放该窗口的预留或改写它的副本', async () => {
  const { clone, release, ports, report, run } = fixture()
  const rewrite = vi.spyOn(ports.model, 'rewrite')

  clone.mockRejectedValueOnce(new DraftConflict('in-progress'))
  await expect(run()).rejects.toThrow('正在生成')
  expect(release).not.toHaveBeenCalled()
  expect(rewrite).not.toHaveBeenCalled()
  expect(report).toHaveBeenLastCalledWith({ stage: 'conflict' })
})
