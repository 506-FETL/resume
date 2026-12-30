import { assertDraftBody } from '../../../domain/variant/draft'
import { expect, it } from 'vitest'
import {
  db,
  reject,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import {
  bindResumeContentReader,
  readCloudResumeAppearance,
  readCloudResumeJobDescription,
  readCloudResumeMetadata,
  readCloudResumeRevision,
  readCloudResumeSection,
  readCloudResumeType,
  readCloudVariantMetadata,
} from '../get-by-id'
import {
  readOwnedResumeLabel,
  readOwnedResumeName,
  readOwnedResumeRevision,
} from '../owned-metadata'
import { readOwnedRenderSource, readOwnedResumeForm } from '../owned-content'
import { readCloudVariantParent } from '../variant-parent'
import {
  readCloudResume,
  readSavedResumePreview,
  readSavedResumeSource,
} from '@/composition/library/cloud-documents'
import { bindCloudResumeReads } from '@/composition/resume/content/cloud-reads'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import { FORM_DATA_KEYS } from '../../../contracts/fields'
import {
  RESUME_PERSISTED_SELECTOR,
  RESUME_RENDER_SELECTOR,
} from '../../../contracts/persisted-fields'

const id = crypto.randomUUID()
const label = { resume_id: id, display_name: '投递版', updated_at: 'r1' }

it('指定归属的名称、修订和标签仅查询各自字段，不额外读取会话或正文', async () => {
  result({ display_name: null })
  expect(await readOwnedResumeName(id, 'a')).toBe('未命名简历')
  result({ updated_at: 'r1' })
  expect(await readOwnedResumeRevision(id, 'b')).toBe('r1')
  result({ ...label, basics: { name: '正文' } })
  expect(await readOwnedResumeLabel(id, 'c')).toEqual(label)

  expect(db.select.mock.calls).toEqual([
    ['display_name'],
    ['updated_at'],
    ['resume_id,display_name,updated_at'],
  ])

  expect(db.eq.mock.calls).toEqual(
    ['a', 'b', 'c'].flatMap((owner) => [
      ['user_id', owner],
      ['resume_id', id],
    ]),
  )

  expect(db.auth.getSession).not.toHaveBeenCalled()
})

it('按需读取分析正文和渲染源，预览转交取消信号且不写入缺失的模板', async () => {
  const { signal } = new AbortController()

  result({ basics: { name: '示例' } })

  expect(await readOwnedResumeForm(id, 'owner')).toEqual({
    basics: { name: '示例' },
  })

  result({ template_binding: null })

  expect(await readOwnedRenderSource(id, 'owner', signal)).toEqual({
    template_binding: null,
  })

  expect(db.select.mock.calls).toEqual([
    [FORM_DATA_KEYS.join(',')],
    [RESUME_RENDER_SELECTOR],
  ])

  expect(db.abortSignal).toHaveBeenCalledExactlyOnceWith(signal)
  expect(db.update).not.toHaveBeenCalled()
})

it('指定用途读取会话内的简历，选择器由简历查询限定并保留原有字段', async () => {
  const cases: [string, (id: string) => Promise<unknown>][] = [
    ['*', readCloudResume],
    ['type', readCloudResumeType],
    ['updated_at', readCloudResumeRevision],
    ['linked_jd_text', readCloudResumeJobDescription],
    ['derived_metadata', readCloudVariantMetadata],
    [
      'resume_id,display_name,description,type,created_at,updated_at',
      readCloudResumeMetadata,
    ],
    [
      'spacing,font,theme,display_name,updated_at,parent_resume_id',
      readCloudResumeAppearance,
    ],
    [`${RESUME_PERSISTED_SELECTOR},display_name`, readSavedResumeSource],
    [
      `${RESUME_RENDER_SELECTOR},display_name,updated_at`,
      readSavedResumePreview,
    ],
    ['basics', (resumeId) => readCloudResumeSection(resumeId, 'basics')],
  ]

  for (const [fields, read] of cases) {
    result(label)
    expect(await read(id)).toEqual(label)
    expect(db.select).toHaveBeenLastCalledWith(fields)
  }

  expect(db.auth.getSession).toHaveBeenCalledTimes(cases.length)

  expect(db.eq.mock.calls).toEqual(
    cases.flatMap(() => [
      ['user_id', 'owner'],
      ['resume_id', id],
    ]),
  )
})

it('拒绝无效栏目，不把缺失或查询失败当作有效的空记录', async () => {
  await expect(
    readCloudResumeSection(id, 'basics,font' as 'basics'),
  ).rejects.toThrow('简历栏目无效')

  expect(db.auth.getSession).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalled()
  result(null)

  await expect(readOwnedResumeLabel(id, 'owner')).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  reject('网络故障')

  await expect(readOwnedResumeName(id, 'owner')).rejects.toMatchObject({
    message: '网络故障',
  })
})

it('派生只向调用方交付正文、模板、标题和派生元数据，隔离存储列', async () => {
  const binding = {
    source: 'official',
    templateId: 'simple',
    templateVersion: 1,
  }

  result({
    ...label,
    template_binding: binding,
    derived_metadata: { matchRate: 83 },
    basics: { name: '示例' },
    user_id: 'owner',
  })

  const parent = await readCloudVariantParent(
    bindResumeContentReader(resolveTemplateBinding),
    id,
  )

  expect(db.select).toHaveBeenCalledExactlyOnceWith(
    `${RESUME_RENDER_SELECTOR},display_name,derived_metadata,updated_at`,
  )

  expect(parent).toMatchObject({
    displayName: label.display_name,
    metadata: { matchRate: 83 },
    snapshot: { basics: { name: '示例' }, templateBinding: binding },
  })

  for (const key of [
    'display_name',
    'template_binding',
    'derived_metadata',
    'updated_at',
    'user_id',
  ])
    expect(parent.snapshot).not.toHaveProperty(key)
  result(null)

  await expect(
    readCloudVariantParent(bindResumeContentReader(resolveTemplateBinding), id),
  ).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })
})

it('重试历史派生任务时保留父稿的缺省字段，避免补默认值后被误报冲突', async () => {
  const templateBinding = {
    source: 'official' as const,
    templateId: 'classic',
    templateVersion: 1,
  }

  const basics = { name: '旧版' }

  result({
    ...label,
    template_binding: templateBinding,
    basics,
    work_experience: null,
  })

  const { snapshot } = await readCloudVariantParent(
    bindResumeContentReader(resolveTemplateBinding),
    id,
  )

  expect(snapshot.basics).toEqual(basics)
  expect(snapshot.work_experience).toBeNull()

  const prior = { templateBinding, basics: snapshot.basics }

  expect(() => assertDraftBody(snapshot, prior)).not.toThrow()

  expect(() =>
    assertDraftBody(snapshot, {
      ...prior,
      basics: { ...snapshot.basics!, name: '另一次编辑' },
    }),
  ).toThrow('岗位副本已更改或删除')
})

it('跟进页预览旧简历时只解析模板，保留已有精确版本且不触发补写', async () => {
  const fallback = {
    source: 'official' as const,
    templateId: 'simple',
    templateVersion: 1,
  }

  const binding = {
    source: 'official',
    templateId: 'classic',
    templateVersion: 2,
  }

  const { readSavedResumePreview: preview } = bindCloudResumeReads(
    async () => fallback,
  )

  result({ template_binding: binding })
  expect((await preview(id)).template_binding).toEqual(binding)

  result({ template_binding: null })
  expect((await preview(id)).template_binding).toEqual(fallback)
  expect(db.update).not.toHaveBeenCalled()
  expect(db.select).toHaveBeenCalledTimes(2)
})
