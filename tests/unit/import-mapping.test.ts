// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { mergeImportMapping } from '@/lib/resume-import/mapping'
import { organizeResumeText } from '@/lib/resume-import/organize'
import { parseResumeText } from '@/lib/resume-import/parse'
import { resumeHtmlToText } from '@/lib/resume-import/text'
import {
  normalizeImportLines,
  validateImportMapping,
  type ImportMapping,
} from '../../supabase/functions/shared/resume-import-contract'

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({
    data: { session: { user: { id: 'alice' }, access_token: 'fixture' } },
  })),
}))

vi.mock('@/lib/supabase/client', () => ({
  default: { auth: { getSession } },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function source(text: string) {
  const lines = normalizeImportLines(text)

  function span(line: number, value: string) {
    const start = lines[line].indexOf(value)

    if (start < 0) throw new Error(`第 ${line} 行找不到 ${value}`)

    return { line, start, end: start + value.length }
  }

  const mapping: ImportMapping = { basics: {}, entries: [], sections: [] }
  const local = parseResumeText(lines.join('\n'))

  function merge() {
    expect(validateImportMapping(mapping, lines)).toBe(true)

    return mergeImportMapping(text, local, mapping)
  }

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

function organize(text: string, signal = new AbortController().signal) {
  return organizeResumeText(text, {
    allowOnline: true,
    ownerId: 'alice',
    signal,
    onStage: vi.fn(),
  })
}

test('在线识别只补原文中可定位的空字段，保留已明确填写的姓名', async () => {
  const text = '姓名：林晓\n曾用名：林南\n杭州\n研究助理\n公开报告'
  const { mapping, span } = source(text)

  mapping.basics = {
    name: span(1, '林南'),
    city: span(2, '杭州'),
    jobTitle: span(3, '研究助理'),
  }

  mapping.sections.push({ section: 'self_evaluation', start: 4, end: 4 })

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ version: 1, mapping })),
  )

  const { content, unassignedText, warnings } = await organize(text)

  expect(content.basics.name).toBe('林晓')

  expect(content.job_intent).toMatchObject({
    intentionalCity: '杭州',
    jobIntent: '研究助理',
  })

  expect(content.self_evaluation.content).toBe('<p>公开报告</p>')
  expect(unassignedText).toContain('林南')
  expect(warnings).toEqual([])
})

test('读取会话期间切换用户、超长文本和空白稿都不会发送原文', async () => {
  const request = vi.fn()

  vi.stubGlobal('fetch', request)

  getSession.mockResolvedValueOnce({
    data: { session: { user: { id: 'bob' }, access_token: 'fixture' } },
  })

  expect((await organize('姓名：林晓')).content.basics.name).toBe('林晓')

  expect((await organize('资料\n'.repeat(401))).warnings.join('')).toContain(
    '内容较长',
  )

  await organize(' \n ')
  expect(getSession).toHaveBeenCalledOnce()
  expect(request).not.toHaveBeenCalled()
})

test.each([
  {
    payload: { version: 1, mapping: { basics: { name: '自造姓名' } } },
    message: '暂时不可用',
  },
  { payload: { error: 'processing' }, message: '仍在识别' },
])(
  '无效的模型结果保留本机数据并提示 $message',
  async ({ payload, message }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(payload)),
    )

    const result = await organize('姓名：林晓')

    expect(result.content.basics.name).toBe('林晓')
    expect(result.warnings.join('')).toContain(message)
  },
)

test('请求失败允许本机继续编辑，主动取消则向调用方传递取消原因', async () => {
  const controller = new AbortController()

  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error('断网'))
    .mockImplementationOnce(async () => {
      controller.abort()

      return Response.json({ version: 1 })
    })

  vi.stubGlobal('fetch', request)

  const local = await organize('姓名：林晓')

  expect(local.content.basics.name).toBe('林晓')
  expect(local.warnings.join('')).toContain('未完成')

  await expect(organize('姓名：林晓', controller.signal)).rejects.toMatchObject(
    { name: 'AbortError' },
  )
})
