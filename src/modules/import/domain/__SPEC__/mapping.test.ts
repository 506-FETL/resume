// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { mergeImportMapping } from '@/modules/import/application/mapping-service'
import { parseResumeText } from '../parse'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { mappingSource } from './mapping-source'

function source(text: string) {
  const { lines, span, mapping } = mappingSource(text)
  const local = parseResumeText(lines.join('\n'))

  const merge = () => mergeImportMapping(text, local, mapping)

  return { local, span, mapping, merge }
}

test('同名公司按原文位置合并，不覆盖完整职位、不复制到模型误判的实习栏目', () => {
  const { span, mapping, merge, local } = source(
    '工作经历\n海风公司 | 前端工程师 | 2020-01 至 2021-02\n负责搜索\n海风公司 | 设计师 | 2022-03 至今\n负责设计',
  )

  const original = structuredClone(local)
  const originals = local.content.work_experience.items

  mapping.entries.push({
    section: 'internship_experience',
    start: 1,
    end: 2,
    fields: {
      title: span(1, '海风'),
      subtitle: span(1, '工程师'),
      startDate: span(1, '2020-01'),
      endDate: span(1, '2021-02'),
    },
  })

  const result = merge()

  expect(result.content.work_experience.items).toEqual(originals)
  expect(result.content.internship_experience.items).toEqual([])
  expect(local).toEqual(original)
})

test('技能迁出工作正文时只移走被标注的原文行，续页的职责不变成独立经历', () => {
  const { span, mapping, merge } = source(
    '工作经历\n青山公司 | 工程师\n负责 React 维护\nReact\n工作经历（续）\n维护业务平台',
  )

  mapping.sections.push({ section: 'skill_specialty', start: 3, end: 3 })

  mapping.entries.push({
    section: 'work_experience',
    start: 5,
    end: 5,
    fields: { title: span(5, '维护业务平台') },
  })

  const { content } = merge()

  expect(content.work_experience.items).toMatchObject([
    { workInfo: '<p>负责 React 维护<br>维护业务平台</p>' },
  ])

  expect(content.skill_specialty.description).toBe('<p>React</p>')
})

test.each(['至', '到'])(
  '日期之间的“%s”随日期移除，职责里的相同文字保留',
  (separator) => {
    const heading = '海风公司 | 2020.1 ' + separator + ' 2022.3'
    const body = '到多个城市开展调研并至少回访两次'
    const { span, mapping, merge } = source([heading, body].join('\n'))

    mapping.entries.push({
      section: 'work_experience',
      start: 0,
      end: 1,
      fields: {
        title: span(0, '海风公司'),
        startDate: span(0, '2020.1'),
        endDate: span(0, '2022.3'),
      },
    })

    expect(merge().content.work_experience.items).toMatchObject([
      { workDuration: ['2020-01', '2022-03'], workInfo: '<p>' + body + '</p>' },
    ])
  },
)

test('日期之间有实际工作内容时保留完整原文', () => {
  const { span, mapping, merge } = source(
    '海风公司 | 2020.1 到上海开展调研 2022.3',
  )

  mapping.entries.push({
    section: 'work_experience',
    start: 0,
    end: 0,
    fields: {
      title: span(0, '海风公司'),
      startDate: span(0, '2020.1'),
      endDate: span(0, '2022.3'),
    },
  })

  expect(merge().content.work_experience.items).toMatchObject([
    { workDuration: ['2020-01', '2022-03'], workInfo: '<p>到上海开展调研</p>' },
  ])
})

test('从未分类文字补充教育经历，陌生学位名称保留原文，其他内容继续待核对', () => {
  const { span, mapping, merge } = source(
    '海风研修中心 | 工业设计 | 结业生\n2020年3月 - 2022.12\n作品：纸灯\n待核对备注',
  )

  mapping.entries.push({
    section: 'edu_background',
    start: 0,
    end: 2,
    fields: {
      title: span(0, '海风研修中心'),
      subtitle: span(0, '工业设计'),
      degree: span(0, '结业生'),
      startDate: span(1, '2020年3月'),
      endDate: span(1, '2022.12'),
    },
  })

  const result = merge()
  const [item] = result.content.edu_background.items

  expect(item).toMatchObject({
    schoolName: '海风研修中心',
    professional: '工业设计',
    duration: ['2020-03', '2022-12'],
    degree: '不填',
    entryId: expect.any(String),
  })

  expect(resumeHtmlToText(item.eduInfo)).toBe('结业生\n作品:纸灯')
  expect(result.unassignedText).toBe('待核对备注')

  expect(result.sources?.entries[item.entryId!]).toMatchObject({
    headerLine: 0,
    bodyLines: [1, 2],
  })
})

test('已有教育条目补齐学位，按源行去重。没有字段定位的求职段落不直接写入职位', () => {
  const { span, mapping, merge } = source(
    '希望从事研究，方向待定\n教育经历\n青山大学 | 数学\n硕士\n自我评价：坚持记录',
  )

  mapping.entries.push({
    section: 'edu_background',
    start: 2,
    end: 3,
    fields: {
      title: span(2, '青山大学'),
      subtitle: span(2, '数学'),
      degree: span(3, '硕士'),
    },
  })

  mapping.sections.push(
    { section: 'job_intent', start: 0, end: 0 },
    { section: 'self_evaluation', start: 4, end: 4 },
  )

  const result = merge()

  expect(result.content.edu_background.items).toMatchObject([
    { degree: '硕士' },
  ])

  expect(result.content.self_evaluation.content).toBe('<p>坚持记录</p>')
  expect(result.content.job_intent.jobIntent).toBe('')
  expect(result.unassignedText).toBe('希望从事研究,方向待定')
})

test('映射把工作职责误标为学历时，保留原文字句', () => {
  const { span, mapping, merge } = source('青山公司\n培训新同事')

  mapping.entries.push({
    section: 'work_experience',
    start: 0,
    end: 1,
    fields: { title: span(0, '青山公司'), degree: span(1, '培训新同事') },
  })

  expect(merge().content.work_experience.items[0].workInfo).toContain(
    '培训新同事',
  )
})
