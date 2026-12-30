// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import type { VariantChange } from '@/modules/resume/contracts/schema/variant/types'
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
    report,
  }

  const prepare = vi.fn(async () => ({ evidence: [], resolutions: {} }))

  const save = vi
    .fn<VariantGenerationPorts['drafts']['save']>()
    .mockResolvedValue({ draftId: 'copy', revision: 'r1' })

  const ports: VariantGenerationPorts = {
    model: {
      parse: async () => JSON.stringify({ keywords }),
      rewrite: async () => JSON.stringify({ changes }),
    },
    drafts: {
      assertCanDerive: async () => {},
      readParent: async () => ({ mode: 'offline', snapshot }),
      save,
    },
    preparation: {
      flush: async () => {},
      load: prepare,
      update: async () => {},
      derive: () => [],
    },
    now: () => metadata.generatedAt,
  }

  return {
    ports,
    scope,
    report,
    ctrl,
    save,
    run: () => generateVariant(args, scope, ports),
  }
}

it('成功改写后只保存一次完整副本，保留源简历', async () => {
  const { ports, report, save, run } = fixture()

  ports.model.rewrite = async () => {
    expect(save).not.toHaveBeenCalled()

    return JSON.stringify({ changes })
  }

  const result = await run()

  expect(report).toHaveBeenCalledWith({ stage: 'keywords', keywords })
  expect(save).toHaveBeenCalledOnce()

  expect(save.mock.calls[0][0]).toMatchObject({
    parent_resume_id: 'source',
    linked_jd_text: args.jdText,
    derived_status: 'ready',
    derived_metadata: { changes, keywords, generatedAt: metadata.generatedAt },
  })

  expect(
    save.mock.calls[0][0].snapshot.work_experience?.items?.[0].workInfo,
  ).toBe(changes[0].after)

  expect(snapshot.work_experience.items[0].workInfo).toBe(changes[0].before)
  expect(result.draft).toEqual({ draftId: 'copy', revision: 'r1' })
})

it.each(['短描述', '模型中断', '取消', '改写原文不匹配'])(
  '%s 不创建占位稿或写检查记录',
  async (reason) => {
    const { ports, ctrl, scope, save } = fixture()
    const update = vi.fn()

    ports.preparation.update = update
    ports.model.rewrite = async () => {
      if (reason === '模型中断') throw new Error('网络中断')
      if (reason === '取消') ctrl.abort()

      return JSON.stringify({
        changes: changes.map((c) => ({ ...c, before: '猜测内容' })),
      })
    }

    await expect(
      generateVariant(
        reason === '短描述' ? { ...args, jdText: '短' } : args,
        scope,
        ports,
      ),
    ).rejects.toThrow()

    expect(save).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  },
)

it('不因附属检查记录写入失败重复生成已保存的副本', async () => {
  const { ports, save, run } = fixture()

  ports.preparation.update = vi.fn().mockRejectedValue(Error('存储空间不足'))
  expect((await run()).draft.draftId).toBe('copy')
  expect(save).toHaveBeenCalledOnce()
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
