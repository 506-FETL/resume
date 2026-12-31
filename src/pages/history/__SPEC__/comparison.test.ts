// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { diffSnapshots, totalChangedFields } from '../compare'
import { compareWords } from '../components/compare-dialog/compare-words'

function snapshot(source: Record<string, unknown>) {
  return buildResumeSnapshot({
    templateBinding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
    ...source,
  })
}

test('到岗时间从不填变为随时到岗记作新增，反向是清空，未填与旧版缺省值一致', () => {
  const empty = snapshot({
    job_intent: { dateEntry: '不填', expectedSalary: 0 },
  })

  const current = snapshot({
    job_intent: { dateEntry: '随时到岗', expectedSalary: 0 },
  })

  const changes = diffSnapshots(empty, current)

  expect(totalChangedFields(changes)).toBe(1)

  expect(changes[0]).toMatchObject({
    sectionLabel: '求职意向',
    fields: [
      { label: '到岗时间', before: '', after: '随时到岗', kind: 'added' },
    ],
  })

  expect(diffSnapshots(current, empty)[0].fields[0].kind).toBe('removed')
  expect(diffSnapshots(empty, snapshot({ job_intent: {} }))).toEqual([])
})

test('历史对比里的报考栏目和院校名称与编辑表单一致', () => {
  const current = snapshot({
    application_info: { applicationSchool: '青山大学' },
  })

  expect(diffSnapshots(snapshot({}), current)).toMatchObject([
    {
      sectionLabel: '报考信息',
      fields: [{ label: '报考院校', after: '青山大学' }],
    },
  ])
})

test('经历根据条目身份对应，插入新经历不会把原经历标成重写，内部字段与隐藏默认值不计入', () => {
  const job = {
    entryId: 'job-old',
    companyName: '青山公司',
    position: '产品经理',
  }

  const old = snapshot({ work_experience: { items: [job] } })

  const next = snapshot({
    work_experience: {
      items: [
        { entryId: 'job-new', companyName: '海风公司', hidden: false },
        { ...job, position: '高级产品经理', hidden: false },
      ],
    },
  })

  const changes = diffSnapshots(old, next)

  expect(changes[0].fields).toMatchObject([
    { before: '', after: '海风公司', kind: 'added' },
    {
      before: '产品经理',
      after: '高级产品经理',
      kind: 'modified',
      label: expect.stringContaining('青山公司'),
    },
  ])

  expect(JSON.stringify(changes)).not.toContain('job-old')
})

test('富文本保留换行，忽略标签和脚本，只高亮修改的数字，原样保留中文、空格和标点', () => {
  const from = snapshot({
    self_evaluation: {
      content: '<p>整理简历</p><p>响应时间缩短至 <strong>2</strong> 秒。</p>',
    },
  })

  const to = snapshot({
    self_evaluation: {
      content:
        '<p>整理简历</p><p>响应时间缩短至 1.2 秒。</p><script>隐藏</script>',
    },
  })

  const [field] = diffSnapshots(from, to)[0].fields

  expect(field.before).toBe('整理简历\n响应时间缩短至 2 秒。')
  expect(field.after).toBe('整理简历\n响应时间缩短至 1.2 秒。')

  const parts = compareWords(field.before, field.after)

  expect(parts.before.filter((p) => p.changed).map((p) => p.text)).toEqual([
    '2',
  ])

  expect(parts.after.filter((p) => p.changed).map((p) => p.text)).toEqual([
    '1.2',
  ])

  for (const side of ['before', 'after'] as const)
    expect(parts[side].map((p) => p.text).join('')).toBe(field[side])
})

test('只有文字格式变化时没有虚假改动，正文中的“不填”仍是实际文字', () => {
  const before = snapshot({ self_evaluation: { content: '<p>不填</p>' } })

  const after = snapshot({
    self_evaluation: { content: '<strong>不填</strong>' },
  })

  expect(diffSnapshots(before, after)).toEqual([])

  expect(
    diffSnapshots(before, snapshot({ self_evaluation: { content: '' } }))[0]
      .fields[0].before,
  ).toBe('不填')
})

test('同一批工作经历调序只记一次，隐藏状态单独比较', () => {
  const a = { entryId: 'job-a', companyName: '甲公司' }
  const b = { entryId: 'job-b', companyName: '乙公司' }
  const before = snapshot({ work_experience: { items: [a, b] } })

  const after = snapshot({
    work_experience: { items: [{ ...b, hidden: true }, a] },
  })

  expect(diffSnapshots(before, after)[0].fields).toMatchObject([
    { label: '乙公司 · 显示状态', before: '显示', after: '隐藏' },
    { label: '条目顺序', before: '甲公司 → 乙公司', after: '乙公司 → 甲公司' },
  ])
})

test('旧快照按位置比较，不把空时间段或已删除的条目展示成新内容', () => {
  const before = snapshot({
    work_experience: {
      items: [
        { position: '测试', workDuration: ['', ''] },
        { position: '开发' },
      ],
    },
  })

  const after = snapshot({ work_experience: { items: [{ position: '测试' }] } })

  expect(diffSnapshots(before, after)[0].fields).toMatchObject([
    { label: '第 2 项 · 职位', kind: 'removed', before: '开发', after: '' },
  ])
})

test('整段替换和超长文本保留两侧全文，不给整段上色', () => {
  for (const [before, after] of [
    ['上海', '杭州'],
    ['初稿'.repeat(7000), '初稿修订'],
  ]) {
    expect(compareWords(before, after)).toEqual({
      before: [{ text: before, start: 0, changed: false }],
      after: [{ text: after, start: 0, changed: false }],
    })
  }
})
