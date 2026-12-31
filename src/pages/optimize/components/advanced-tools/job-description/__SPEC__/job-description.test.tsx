// @vitest-environment jsdom
import useJdVariantStore, { makeIdleTask } from '@/modules/optimization/store'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import useAtsStore from '@/pages/optimize/store'
import { jobDescriptionQuery } from '../query'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import JobDescriptionTool from '..'
import { normalizeJobDescriptionComparisonResult } from '../utils'
import useSessions, { initialSession } from '../store'
import { resumeStamp } from '../comparison/keywords'

const api = vi.hoisted(() => ({
  read: vi.fn(),
  analyze: vi.fn(),
  open: vi.fn(),
  sync: vi.fn(),
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
  })),
}))

vi.mock('@/modules/model/flows/components/quota/use-ai-quota', () => ({
  useAiQuota: () => ({}),
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: (select: (value: object) => unknown) =>
    select({ setCurrentResume: api.open }),
}))

vi.mock('@/modules/tracker/store/job-context', async () => ({
  useJobContextStore: (await import('zustand')).create(() => ({
    context: {
      userId: 'reader',
      id: 'job',
      resumeId: 'resume',
      company: '甲',
      position: '研发',
    },
  })),
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  readJobContextDescription: api.read,
}))

vi.mock('../analysis/analyze', () => ({ analyzeDescription: api.analyze }))

vi.mock('@/modules/resume/adapters/automerge/document/sync', () => ({
  syncAutomergeDocument: api.sync,
}))

vi.mock(
  '@/modules/optimization/flows/components/jd-variant/components/generator-dialog',
  () => ({
    JdVariantDialog: ({
      initialJd,
      onOpenResume,
    }: {
      initialJd: string
      onOpenResume: (id: string) => void
    }) => <button onClick={() => onOpenResume('copy')}>{initialJd}</button>,
  }),
)

vi.mock('../../../analysis/custom-editor/deferred', () => ({
  ValueEditor: ({
    value,
    onChange,
  }: {
    value: string
    onChange: (v: string) => void
  }) => (
    <textarea
      aria-label='改写内容'
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}))

const resume = normalizeResumeFormData({
  work_experience: {
    items: [{ companyName: '甲公司', workInfo: '<p>负责前端研发</p>' }],
  },
})

const context = {
  resumeId: 'resume',
  resumeType: 'online',
  resume,
  atsConfig: null,
} as const

const key = 'reader:online:resume'
const storage = 'optimize-job-description-tool-storage:'
const jd = '负责基于 React 的界面开发、接口联调、性能优化与线上问题排查'
const textbox = () => screen.getByRole('textbox', { name: '职位描述' })
const button = (name: string) => screen.getByRole('button', { name })

function Location() {
  const { pathname, search } = useLocation()

  return <output>{pathname + search}</output>
}

function show(initialJobDescription?: Promise<string>) {
  useAtsStore.setState({
    selectedResumeId: context.resumeId,
    selectedResumeType: context.resumeType,
  })

  useAtsStore.getState().setAdvancedToolResumeContext(context)

  if (initialJobDescription) {
    window.history.replaceState({}, '', '/?jobId=job')
    api.read.mockImplementationOnce(() => initialJobDescription)
  }

  return render(
    <MemoryRouter>
      <JobDescriptionTool {...context} />
      <Location />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  client.clear()
  useSessions.setState({ sessions: {} })

  useAtsStore.setState({
    writingDrafts: {},
    selectedResumeId: null,
    selectedResumeType: null,
  })

  window.history.replaceState({}, '', '/')
  localStorage.clear()
  vi.resetAllMocks()
})

it('读取岗位期间允许输入，迟到的描述不会覆盖草稿，本地保留手写内容', async () => {
  let finish!: (value: string) => void

  const { unmount } = show(
    new Promise((done) => {
      finish = done
    }),
  )

  const preload = client.prefetchQuery(
    jobDescriptionQuery(useJobContextStore.getState().context),
  )

  expect(textbox()).toHaveAttribute('aria-busy', 'true')
  expect(screen.getByText('甲 · 研发')).toBeInTheDocument()
  fireEvent.change(textbox(), { target: { value: '手动内容' } })

  await act(async () => {
    finish('远程描述')
    await preload
  })

  expect(api.read).toHaveBeenCalledOnce()
  expect(textbox()).toHaveValue('手动内容')
  expect(textbox()).toHaveAttribute('aria-busy', 'false')
  unmount()

  expect(
    JSON.parse(localStorage.getItem(storage + 'reader:job:online:resume')!),
  ).toMatchObject({
    jobDescription: '手动内容',
    jobDescriptionEdited: true,
  })
})

it('读取失败可以重试，按原岗位和去空格的描述生成副本并打开编辑器', async () => {
  const failure = Promise.reject(new Error('读取超时'))

  failure.catch(() => {})
  show(failure)
  api.read.mockResolvedValueOnce('  ' + jd + ' ')
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))

  const generate = await screen.findByRole('button', { name: '生成岗位版简历' })

  expect(api.read).toHaveBeenCalledWith(expect.objectContaining({ id: 'job' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(generate).toHaveAccessibleDescription(/生成副本 2 点/)

  useJdVariantStore.setState({
    tasks: {
      resume: {
        ...makeIdleTask('resume'),
        phase: 'error',
        errorMessage: '上次生成失败',
      },
    },
  })

  fireEvent.click(generate)
  expect(useJdVariantStore.getState().tasks.resume).toBeUndefined()
  fireEvent.click(await screen.findByRole('button', { name: jd }))
  expect(api.open).toHaveBeenCalledExactlyOnceWith('copy')
  expect(screen.getByText('/resume/editor?jobId=job')).toBeInTheDocument()
})

it('比对使用当前简历和描述，运行时锁定输入，内容变化后提示重新比对', () => {
  show()
  expect(screen.queryByText('开始 AI 比对')).toBeNull()
  fireEvent.change(textbox(), { target: { value: '开发' } })
  expect(screen.queryByText('生成岗位版简历')).toBeNull()
  fireEvent.click(button('开始 AI 比对'))

  expect(api.analyze).toHaveBeenCalledWith(
    key,
    resume,
    '开发',
    resumeStamp(resume),
  )

  const { update } = useSessions.getState()

  act(() => update(key, { analyzing: true }))
  expect(textbox()).toHaveAttribute('readonly')
  expect(screen.getByRole('button', { busy: true })).toBeDisabled()

  act(() =>
    update(key, {
      analyzing: false,
      comparedDescription: '开发',
      comparedResume: resumeStamp(resume),
      analysisError: '失败',
    }),
  )

  expect(button('重试 AI 比对')).toBeEnabled()

  act(() =>
    update(key, {
      analysisError: null,
      result: {
        summary: '已完成',
        strengths: [],
        risks: [],
        extractedKeywords: [],
        recommendations: [],
        sectionMatches: [],
      },
    }),
  )

  fireEvent.change(textbox(), { target: { value: '数据开发' } })
  expect(screen.getByText('内容已变更，请重新比对。')).toBeInTheDocument()
})

it('按当前账号读取比对进度，刷新后将中断的请求标为可重试', () => {
  localStorage.setItem(
    storage + key,
    JSON.stringify({
      analyzing: true,
      analysisOpen: true,
      jobDescription: '前端',
      analysisState: { logs: { send: '已发送' } },
    }),
  )

  show()
  expect(textbox()).toHaveValue('前端')

  expect(useSessions.getState().sessions[key]).toMatchObject({
    analyzing: false,
    analysisOpen: false,
    analysisError: '上次比对已中断，请重试。',
    analysisState: { logs: { send: '已发送' } },
  })
})

it('损坏的持久化记录可重新编辑，保留最后一次编辑的草稿', () => {
  localStorage.setItem(storage + key, '{')

  const { load, update } = useSessions.getState()

  load(key)
  expect(useSessions.getState().sessions[key]).toEqual(initialSession)
  update(key, { jobDescription: '初稿' })
  update(key, { jobDescription: '终稿' })

  expect(JSON.parse(localStorage.getItem(storage + key)!)).toMatchObject({
    jobDescription: '终稿',
  })
})

it('编辑经历时阻止空白保存，恢复原文后可重新修改，写入失败保留草稿重试', async () => {
  show()
  fireEvent.click(button('编辑经历'))

  const draft = () => screen.getByRole('textbox', { name: '改写内容' })

  expect(draft()).toHaveValue('<p>负责前端研发</p>')
  fireEvent.change(draft(), { target: { value: '<p>  </p>' } })
  expect(button('保存到简历')).toBeDisabled()
  expect(screen.getByText('请填写经历并删掉待补充标记。')).toBeInTheDocument()
  fireEvent.click(button('还原'))
  expect(draft()).toHaveValue('<p>负责前端研发</p>')

  const after = '<p>开发前端工作台</p>'

  fireEvent.change(draft(), { target: { value: after } })

  api.sync
    .mockRejectedValueOnce(new Error('保存失败'))
    .mockResolvedValueOnce({})

  fireEvent.click(button('保存到简历'))
  await screen.findByRole('alert')
  expect(draft()).toHaveValue(after)
  fireEvent.click(button('保存到简历'))
  await waitFor(() => expect(button('编辑经历')).toBeEnabled())
  expect(api.sync).toHaveBeenCalledTimes(2)

  expect(api.sync).toHaveBeenLastCalledWith(
    'resume',
    expect.objectContaining({ keys: ['work_experience'] }),
    expect.any(Function),
  )

  expect(api.sync.mock.calls[1][1].pending(resume)).toEqual([
    expect.objectContaining({
      before: '<p>负责前端研发</p>',
      after,
      expectedEntryId: resume.work_experience.items[0].entryId,
    }),
  ])

  expect(
    Object.values(useAtsStore.getState().writingDrafts).filter(Boolean),
  ).toHaveLength(0)
})

it('比对只保留含关键词和分析的栏目，关键词去重后按命中数排序', () => {
  const matches = normalizeJobDescriptionComparisonResult({
    summary: '匹配情况',
    extractedKeywords: ['React', 'CSS'],
    sectionMatches: [
      {
        sectionKey: 'project_experience',
        analysis: ' 项目 ',
        matchedKeywords: ['CSS', 'css'],
      },
      {
        sectionKey: 'work_experience',
        analysis: '工作',
        matchedKeywords: ['React', 'CSS'],
      },
      {
        sectionKey: 'edu_background',
        analysis: ' ',
        matchedKeywords: ['React'],
      },
      { sectionKey: 'hobbies', analysis: '无', matchedKeywords: [] },
    ],
  }).sectionMatches

  expect(matches.map((item) => item.sectionKey)).toEqual([
    'work_experience',
    'project_experience',
  ])

  expect(matches[1]).toMatchObject({
    analysis: '项目',
    matchedKeywords: ['CSS'],
  })
})
