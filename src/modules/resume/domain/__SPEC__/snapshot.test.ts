import { it, expect } from 'vitest'
import { FORM_DATA_KEYS, DEFAULT_ORDER } from '../../contracts/fields'
import {
  RESUME_RENDER_SELECTOR,
  RESUME_PERSISTED_FIELDS,
} from '../../contracts/persisted-fields'
import { resumeSchema } from '../../contracts/schema/form'
import { RESUME_FORM_DEFAULTS } from '../../contracts/schema/normalize'
import { buildResumeSnapshot } from '../history/build-snapshot'
import {
  getFormPayload,
  mapSnapshotToState,
  mapSourceToPersistedSnapshot,
} from '../snapshot'

const templateBinding = {
  source: 'official' as const,
  templateId: 'classic',
  templateVersion: 1,
}

it('表单、默认值、渲染与持久化使用相同的栏目契约', () => {
  expect(FORM_DATA_KEYS).toEqual(Object.keys(resumeSchema.shape))
  expect(Object.keys(RESUME_FORM_DEFAULTS)).toEqual(FORM_DATA_KEYS)
  expect(DEFAULT_ORDER).toEqual(FORM_DATA_KEYS)

  expect(
    RESUME_RENDER_SELECTOR.split(',').slice(0, FORM_DATA_KEYS.length),
  ).toEqual(FORM_DATA_KEYS)

  expect(RESUME_PERSISTED_FIELDS.slice(0, FORM_DATA_KEYS.length)).toEqual(
    FORM_DATA_KEYS,
  )
})

it('旧字段和模板引用能还原到表单，文档元数据和外观不进入表单提交内容', () => {
  const jobIntent = {
    ...RESUME_FORM_DEFAULTS.job_intent,
    jobIntent: '前端开发',
  }

  const source = {
    template_binding: templateBinding,
    _metadata: { version: 2 },
    jobIntent,
    type: 'simple' as const,
  }

  const snapshot = mapSourceToPersistedSnapshot(source)
  const payload = getFormPayload(mapSnapshotToState(snapshot))

  expect(payload.job_intent).toEqual(jobIntent)
  expect(payload.templateBinding).toEqual(templateBinding)
  expect(payload.type).toBe('simple')
  expect(payload).not.toHaveProperty('font')
  expect(payload).not.toHaveProperty('_metadata')
  expect(payload).not.toHaveProperty('jobIntent')
  expect(mapSourceToPersistedSnapshot(payload)).toEqual(snapshot)
})

it('历史和编辑共用新旧字段优先级，历史不补写栏目内部默认值', () => {
  const source = {
    type: 'default' as const,
    templateBinding,
    jobIntent: { jobIntent: '旧值' },
    job_intent: {
      ...RESUME_FORM_DEFAULTS.job_intent,
      jobIntent: '新值',
      extra: [{ keep: 1, omit: undefined }],
    },
  }

  const snapshot = buildResumeSnapshot(source)
  const edit = mapSourceToPersistedSnapshot(source)

  for (const section of [snapshot.job_intent, edit.job_intent]) {
    expect(section).toMatchObject({ jobIntent: '新值', extra: [{ keep: 1 }] })
    expect(section).not.toHaveProperty('extra.0.omit')
    expect(section).not.toBe(source.job_intent)
  }

  expect(
    buildResumeSnapshot({ templateBinding, jobIntent: source.jobIntent })
      .job_intent,
  ).toStrictEqual(source.jobIntent)
})
