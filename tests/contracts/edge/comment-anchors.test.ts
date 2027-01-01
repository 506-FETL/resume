import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import {
  buildCommentAnchorDocument,
  projectCommentRichTextBlocks,
  relocateResumeCommentAnchor,
  type ResumeCommentAnchor,
} from '../../../supabase/functions/shared/resume-comment-core'

const date = '2026-03-01'

test('按展示顺序生成评论目标，隐藏栏目、隐藏条目和空经历不能泄露到节点', () => {
  const hidden = {
    hidden: true,
    name: '已隐藏',
    label: '已隐藏',
    companyName: '已隐藏',
  }

  const resume = {
    basics: {
      name: '林晓',
      gender: '不填',
      birthMonth: '2000-03-02',
      heightCm: 170,
      weightKg: 60,
    },
    order: ['work_experience', 'unknown', 'work_experience', 'basics'],
    visibility: { self_evaluation: true, application_info: false },
    self_evaluation: { content: '仅自己可见' },
    work_experience: {
      items: [
        hidden,
        {},
        {
          entryId: 'job',
          companyName: '海风公司',
          position: '工程师',
          workDuration: ['2022/3/1', ''],
          workInfo: '<p>维护搜索</p>',
        },
      ],
    },
    edu_background: {
      items: [{ schoolName: '青山大学', professional: '中文', degree: '本科' }],
    },
    skill_specialty: {
      skills: [hidden, { label: '排版', proficiencyLevel: '熟练' }],
    },
    honors_certificates: { certificates: [hidden, { name: '毕业证' }] },
    hobbies: { hobbies: [hidden, { name: '摄影' }] },
    job_intent: {
      intentionalCity: '杭州',
      expectedSalary: 15,
      dateEntry: '不填',
    },
    application_info: {
      applicationSchool: '新城大学',
      applicationMajor: '中文',
    },
  }

  const { document, documentHash } = buildCommentAnchorDocument(resume, date)
  const texts = document.nodes.map((node) => node.text)

  expect(texts.slice(0, 5)).toEqual([
    '海风公司',
    '工程师',
    '2022-03 - 至今',
    '维护搜索',
    '林晓',
  ])

  expect(texts).toEqual(
    expect.arrayContaining([
      '25岁',
      '170cm',
      '60kg',
      '中文 / 本科',
      '排版 · 熟练',
      '毕业证',
      '摄影',
      '杭州',
      '15K',
      '申请院校：新城大学',
      '申请专业：中文',
    ]),
  )

  expect(texts.join('')).not.toMatch(/已隐藏|仅自己可见|不填/)

  expect(new Set(document.nodes.map((node) => node.nodeKey)).size).toBe(
    document.nodes.length,
  )

  const hiddenEdit = {
    ...resume,
    self_evaluation: { content: '换一份私密内容' },
  }

  expect(buildCommentAnchorDocument(hiddenEdit, date).documentHash).toBe(
    documentHash,
  )

  expect(
    buildCommentAnchorDocument(resume, '2026-03-02').document.nodes.map(
      (node) => node.text,
    ),
  ).toContain('26岁')

  for (const birthMonth of ['invalid', null]) {
    const projection = buildCommentAnchorDocument(
      { basics: { birthMonth } },
      date,
    )

    expect(
      projection.document.nodes.map((node) => node.text).join(''),
    ).not.toContain('岁')
  }
})

test('重复身份和缺失身份能稳定补齐，属性插入顺序不影响旧条目的评论或内容哈希', () => {
  const first = { entryId: 'saved', companyName: '甲公司' }
  const second = { entryId: 'saved', companyName: '乙公司' }
  const third = { position: '后端开发', workDuration: ['2019-01', '2021/2/3'] }

  const project = (items: unknown[]) =>
    buildCommentAnchorDocument({ work_experience: { items } }, date)

  const original = project([first, second, third])

  const reordered = project([
    first,
    second,
    { workDuration: third.workDuration, position: third.position },
  ])

  const titles = original.document.nodes.filter(
    (node) => node.fieldKey === 'companyName',
  )

  expect(titles.map((node) => node.text)).toEqual(['甲公司', '乙公司', '公司'])
  expect(titles[0].entryId).toBe('saved')
  expect(new Set(titles.map((node) => node.entryId)).size).toBe(3)
  expect(original).toEqual(reordered)

  expect(original.document.nodes.map((node) => node.text)).toContain(
    '2019-01 - 2021-02',
  )

  expect(
    project([first, { ...second, companyName: '新名称' }, third]).documentHash,
  ).not.toBe(original.documentHash)
})

test('投影日期必须是有效日历日期，异常出生年月不产生误导性年龄', () => {
  for (const invalid of ['2025-02-29', '2024-13-01', '昨天']) {
    expect(() => buildCommentAnchorDocument({}, invalid)).toThrow(
      'Invalid projection reference date',
    )
  }

  for (const birthMonth of ['2027-01', '1990-13', '2000-02-32', '未知']) {
    const { document } = buildCommentAnchorDocument(
      { basics: { birthMonth } },
      new Date(date),
    )

    expect(document.nodes.some((node) => node.fieldKey === 'age')).toBe(false)
  }
})

test('去除不可见内容并解码实体，以显示的字素计算跨段落偏移及 SHA-256', () => {
  const html =
    '<style>隐藏</style><p>e\u0301👩‍💻</p><script>忽略</script><p>A&nbsp;&amp; &#x42;<br>&#67;</p>'

  const text = 'é👩‍💻\nA & B\nC'

  expect(projectCommentRichTextBlocks(html)).toEqual([
    { text: 'é👩‍💻' },
    { text: 'A & B\nC' },
  ])

  const node = review(html)

  expect(node.text).toBe(text)

  expect(node.nodeTextHash).toBe(
    createHash('sha256').update(text).digest('hex'),
  )

  expect(node.blocks).toEqual([
    { ordinal: 0, startGraphemeOffset: 0, endGraphemeOffset: 2 },
    { ordinal: 1, startGraphemeOffset: 3, endGraphemeOffset: 10 },
  ])
})

function review(content: string) {
  const { document } = buildCommentAnchorDocument(
    { self_evaluation: { content } },
    date,
  )

  const node = document.nodes.find(
    (item) => item.sectionKey === 'self_evaluation',
  )

  if (!node) throw new Error('缺少自我评价节点')

  return node
}

function selection(): ResumeCommentAnchor {
  const original = review('做搜索优化')

  return {
    nodeKey: original.nodeKey,
    nodeTextHash: original.nodeTextHash,
    createdAtContentHash: 'original',
    exactQuote: '搜索',
    prefix: '做',
    suffix: '优化',
    blockOrdinal: 0,
    startGraphemeOffset: 1,
    endGraphemeOffset: 3,
  }
}

test('插入新段落后，重复引文依靠上下文定位，emoji 只占一个字素', () => {
  const anchor = selection()
  const node = review('<p>搜索结果</p><p>👩‍💻做搜索优化</p>')

  expect(relocateResumeCommentAnchor(anchor, node, 'next')).toMatchObject({
    status: 'anchored',
    moved: true,
    contextChanged: false,
    anchor: {
      startGraphemeOffset: 7,
      endGraphemeOffset: 9,
      blockOrdinal: 1,
      nodeTextHash: node.nodeTextHash,
      createdAtContentHash: 'next',
    },
  })

  expect(anchor.startGraphemeOffset).toBe(1)
})

test('引文仍在原位或只出现一次时可保留评论，并标明上下文是否变过', () => {
  const anchor = selection()

  expect(
    relocateResumeCommentAnchor(anchor, review('做搜索优化')),
  ).toMatchObject({
    status: 'anchored',
    moved: false,
    contextChanged: false,
  })

  expect(
    relocateResumeCommentAnchor(anchor, review('改搜索速度')),
  ).toMatchObject({
    status: 'anchored',
    moved: false,
    contextChanged: true,
  })

  expect(
    relocateResumeCommentAnchor(anchor, review('维护搜索服务')),
  ).toMatchObject({
    status: 'anchored',
    moved: true,
    contextChanged: true,
    anchor: { startGraphemeOffset: 2, createdAtContentHash: 'original' },
  })
})

test('正文重复且无法消歧、引文删除或条目被替换时不把评论挂到无关内容', () => {
  const anchor = selection()
  const node = review('搜索和搜索')

  expect(relocateResumeCommentAnchor(anchor, node)).toEqual({
    status: 'detached',
    reason: 'ambiguous',
  })

  expect(relocateResumeCommentAnchor(anchor, review('新'))).toEqual({
    status: 'detached',
    reason: 'quote_missing',
  })

  for (const target of [
    null,
    { ...node, nodeKey: 'work_experience/other/content' },
  ]) {
    expect(relocateResumeCommentAnchor(anchor, target)).toEqual({
      status: 'detached',
      reason: 'node_missing',
    })
  }
})

test('数据库旧栏目顺序与显隐生成的评论锚点和编辑器一致', async () => {
  const { confirmedWorkingProjection } =
    await import('../../../supabase/functions/resume-comments/collaboration/working-projection')

  const saved = {
    order: ['basics', 'jobIntent', 'selfEvaluation', 'hobbies'],
    self_evaluation: { content: '自评' },
    hobbies: { description: '摄影' },
    application_info: { applicationSchool: '默认隐藏' },
    jobIntent: { jobIntent: '工程师' },
  }

  const normalized = {
    order: ['basics', 'job_intent', 'self_evaluation', 'hobbies'],
    self_evaluation: saved.self_evaluation,
    hobbies: saved.hobbies,
    job_intent: saved.jobIntent,
  }

  const { document, documentHash } = buildCommentAnchorDocument(
    normalized,
    date,
  )

  expect(document.nodes.map((node) => node.text)).toEqual([
    '姓名',
    '工程师',
    '自评',
    '摄影',
  ])

  expect(confirmedWorkingProjection(saved, date, date, documentHash)).toEqual(
    document,
  )

  const hidden = buildCommentAnchorDocument(
    { ...saved, visibility: { selfEvaluation: true } },
    date,
  )

  expect(hidden.document.nodes.map((node) => node.text)).toEqual([
    '姓名',
    '工程师',
    '摄影',
  ])

  expect(saved.order[2]).toBe('selfEvaluation')
})

test('同步用已保存正文重建锚点，拒绝客户端旧正文和跨日投影', async () => {
  const { confirmedWorkingProjection } =
    await import('../../../supabase/functions/resume-comments/collaboration/working-projection')

  const saved = { basics: { name: '当前内容' } }
  const { document, documentHash } = buildCommentAnchorDocument(saved, date)
  const old = buildCommentAnchorDocument({ basics: { name: '旧内容' } }, date)

  expect(confirmedWorkingProjection(saved, date, date, documentHash)).toEqual(
    document,
  )

  expect(() =>
    confirmedWorkingProjection(saved, date, date, old.documentHash),
  ).toThrow('简历内容已变化')

  expect(() =>
    confirmedWorkingProjection(saved, date, '2026-03-02', documentHash),
  ).toThrow('简历内容已变化')
})
