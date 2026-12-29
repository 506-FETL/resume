// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { DEFAULT_BASICS } from '@/modules/resume/contracts/schema/form/identity/basic'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import {
  collectCheckFields,
  readCheckTarget,
  createCheckPatch,
  checkIssueSignature,
} from '../../../adapters/checks/targets'
import type { CheckTarget, ResumeCheckIssue } from '../types'
import { findCheckTerms } from '../terms'
import { checkResume } from '@/modules/optimization/application/content-check'

const first = { entryId: 'a', companyName: '甲', workInfo: '开发 Javscript' }

const second = {
  entryId: 'b',
  companyName: '乙',
  workInfo: '<p>Javscript 和 <b>Javscript</b></p>',
}

const templateBinding = {
  source: 'official',
  templateId: 'default',
  templateVersion: 3,
}

function resume(items: unknown[] = [first, second]) {
  return buildResumeSnapshot({
    templateBinding,
    order: ['work_experience'],
    work_experience: { items },
    basics: { ...DEFAULT_BASICS, name: '读者', gender: '不填', photo: 'photo' },
  })
}

const target: CheckTarget = {
  section: 'work_experience',
  path: '/items/@b/workInfo',
  entryId: 'b',
  quote: 'Javscript',
}

function issue(
  targets: CheckTarget[],
  replacement = 'JavaScript',
): ResumeCheckIssue {
  return {
    id: 'term',
    kind: 'term',
    section: target.section,
    source: 'rule',
    severity: 'warning',
    title: '检查术语',
    detail: '',
    targets,
    replacement,
    signature: '',
    resolved: false,
  }
}

test('只提交可见文本，不带内部标识、隐藏经历、照片和不填的选项', () => {
  const doc = resume([{ ...first, hidden: true }, second])
  const fields = collectCheckFields(doc)

  expect(fields.filter((f) => f.entryId)).toEqual([
    { ...target, path: '/items/@b/companyName', quote: '乙' },
    { ...target, quote: 'Javscript 和 Javscript' },
  ])

  expect(fields.map((field) => field.quote)).not.toEqual(
    expect.arrayContaining(['不填']),
  )

  expect(fields.some((f) => f.path.endsWith('/photo'))).toBe(false)

  const hidden = resume()

  hidden.visibility.work_experience = true
  expect(readCheckTarget(hidden, target)).toBeNull()
  expect(collectCheckFields(hidden).some((f) => f.entryId)).toBe(false)
})

test('条目换序后仍按身份读写，重复目标只改一次，修改补丁不改变原文', () => {
  const doc = resume([second, first])
  const another = { ...target, path: '/items/@a/workInfo', entryId: 'a' }
  const signature = checkIssueSignature(resume(), [target, another])

  expect(checkIssueSignature(doc, [another, target, target])).toBe(signature)
  expect(readCheckTarget(doc, target)).toBe(second.workInfo)

  const patches = createCheckPatch(
    doc,
    issue([target, target, { ...target, occurrence: 1 }, another]),
  )

  expect(patches).toHaveLength(1)

  expect(patches?.[0].after).toMatchObject({
    items: [
      { ...second, workInfo: '<p>JavaScript 和 <b>JavaScript</b></p>' },
      { ...first, workInfo: '开发 JavaScript' },
    ],
  })

  expect(patches?.[0].before).toBe(doc.work_experience)
  expect(doc.work_experience.items[0].workInfo).toBe(second.workInfo)

  expect(
    checkIssueSignature(resume([{ ...second, workInfo: '已改' }]), [
      target,
      another,
    ]),
  ).not.toBe(signature)
})

test.each([
  'items/@b/workInfo',
  '/items/0/workInfo',
  '/items/01/workInfo',
  '/items/@b/hidden',
  '/items/@b/entryId',
  '/items/@b/missing',
  '/items/@z/workInfo',
  '/items/@b/workInfo/other',
  '/items',
  '/items/@b/constructor',
])('无法安全定位时拒绝读写 %s', (path) => {
  const doc = resume()
  const field = { ...target, path }

  expect(readCheckTarget(doc, field)).toBeNull()
  expect(createCheckPatch(doc, issue([field]))).toBeNull()
})

test('重复、隐藏、身份不一致的目标不能直接替换', () => {
  expect(readCheckTarget(resume([second, second]), target)).toBeNull()

  expect(
    readCheckTarget(resume([{ ...second, hidden: true }]), target),
  ).toBeNull()

  expect(readCheckTarget(resume(), { ...target, entryId: 'x' })).toBeNull()
})

test('纯文本按原始位置反向应用，保留未选中的重复项', () => {
  const doc = resume([{ ...second, workInfo: 'C++ C++ C++' }])
  const field = { ...target, quote: 'C++' }

  const result = createCheckPatch(
    doc,
    issue([field, { ...field, occurrence: 2 }], 'Cpp'),
  )

  expect(result?.[0].after).toMatchObject({
    items: [{ workInfo: 'Cpp C++ Cpp' }],
  })

  expect(createCheckPatch(doc, issue([{ ...field, occurrence: 4 }]))).toBeNull()
})

test.each([
  'Javscript &amp; 说明',
  '<p>Jav<b>script</b> Javscript</p>',
  '<style>b{}</style>Javscript',
  '<p>其他内容</p>',
  '<script>noop</script>Javscript',
])('无法唯一映射可见文字时不改写 %s', (workInfo) => {
  expect(
    createCheckPatch(resume([{ ...second, workInfo }]), issue([target])),
  ).toBeNull()
})

test('不自动改动日期、数字、大小写风格、提示类问题和混合原文', () => {
  const doc = resume()

  for (const suggestion of [
    issue([]),
    issue([target], ''),
    issue([target], '<b>'),
    issue([target], '版本二2'),
    issue([{ ...target, quote: 'Javascript' }]),
    issue([{ ...target, quote: '2' }]),
    issue([{ ...target, quote: '' }]),
    issue([{ ...target, path: '/items/@b/workDuration/0' }]),
    issue([target, { ...target, quote: '另一个词' }]),
    { ...issue([target]), kind: 'date' as const },
  ])
    expect(createCheckPatch(doc, suggestion)).toBeNull()
})

test('命令、代码、包名和网址不会被误改，保留正文同词的真实出现序号', () => {
  expect(findCheckTerms('Javscript', '<pre>Javscript</pre>')).toEqual([])

  expect(
    findCheckTerms(
      '`Javscript`；执行 Javscript；@Javscript；Javscript --help；Javscript',
    ),
  ).toEqual([
    expect.objectContaining({
      from: 'Javscript',
      to: 'JavaScript',
      occurrence: 4,
    }),
  ])
})

test('从检测到用户确认，只有原字段内容未变时保留已处理状态', () => {
  const record = { evidence: [], resolutions: {} }
  const original = resume([first])

  const term = checkResume(original, record).issues.find(
    (i) => i.kind === 'term',
  )!

  expect(term).toBeDefined()

  const accepted = {
    ...record,
    resolutions: { [term.id]: { signature: term.signature, reason: '已核对' } },
  }

  expect(
    checkResume(original, accepted).issues.find((i) => i.id === term.id)
      ?.resolved,
  ).toBe(true)

  const changed = resume([{ ...first, workInfo: '改为 Javscript' }])

  expect(
    checkResume(changed, accepted).issues.find((i) => i.id === term.id)
      ?.resolved,
  ).toBe(false)
})
