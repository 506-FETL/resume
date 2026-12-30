// @vitest-environment jsdom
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
import JobDescriptionTool from '..'
import useUserStore from '@/modules/identity/store'
import { normalizeJobDescriptionComparisonResult } from '../utils'
import useSessions, {
  initialSession,
  flushJobDescriptionSessions,
} from '../store'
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

vi.mock('@/modules/model/store/ai-quota', () => ({
  default: (select: (value: object) => unknown) => select({}),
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

vi.mock('../variant-dialog', () => ({
  default: ({
    initialJd,
    onOpenResume,
  }: {
    initialJd: string
    onOpenResume: (id: string) => void
  }) => <button onClick={() => onOpenResume('copy')}>{initialJd}</button>,
}))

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

  if (initialJobDescription) window.history.replaceState({}, '', '/?jobId=job')

  return render(
    <MemoryRouter>
      <JobDescriptionTool
        {...context}
        initialJobDescription={initialJobDescription}
      />
      <Location />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  flushJobDescriptionSessions()
  useSessions.setState({ sessions: {} })
  useAtsStore.getState().resetToolContext()

  useAtsStore.setState({
    writingDrafts: {},
    selectedResumeId: null,
    selectedResumeType: null,
  })

  window.history.replaceState({}, '', '/')
  localStorage.clear()
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('读取岗位期间允许输入，迟到的描述不会覆盖草稿，离开时立即落盘', async () => {
  let finish!: (value: string) => void

  const { unmount } = show(
    new Promise((done) => {
      finish = done
    }),
  )

  expect(textbox()).toHaveAttribute('aria-busy', 'true')
  expect(screen.getByText('甲 · 研发')).toBeInTheDocument()
  fireEvent.change(textbox(), { target: { value: '手动内容' } })
  await act(async () => finish('远程描述'))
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
  api.read.mockResolvedValueOnce('  ' + jd + ' ')
  show(Promise.reject(new Error('读取超时')))
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))

  const generate = await screen.findByRole('button', { name: '生成岗位版简历' })

  expect(api.read).toHaveBeenCalledWith(expect.objectContaining({ id: 'job' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(generate).toHaveAccessibleDescription(/生成副本 2 点/)
  fireEvent.click(generate)
  fireEvent.click(await screen.findByRole('button', { name: jd }))
  expect(api.open).toHaveBeenCalledWith('copy', 'default')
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

it('保留旧版本的比对进度，刷新后将中断的请求标为可重试', () => {
  localStorage.setItem(
    'optimize-job-description-tool-storage',
    JSON.stringify({
      state: {
        sessions: {
          'online:resume': {
            analyzing: true,
            analysisOpen: true,
            jobDescription: '前端',
            analysisState: { logs: { send: '已发送' } },
          },
        },
      },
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

it('损坏的持久化记录可重新编辑，连续修改只保存最新草稿', () => {
  vi.useFakeTimers()
  localStorage.setItem(storage + key, '{')

  const { load, update } = useSessions.getState()

  load(key)
  expect(useSessions.getState().sessions[key]).toEqual(initialSession)
  update(key, { jobDescription: '初稿' }, 'draft')
  vi.advanceTimersByTime(200)
  update(key, { jobDescription: '终稿' }, 'draft')
  vi.advanceTimersByTime(200)
  expect(localStorage.getItem(storage + key)).toBe('{')
  vi.advanceTimersByTime(50)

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
    expect.any(Function),
    'resume',
    expect.objectContaining({ keys: ['work_experience'] }),
    expect.any(Function),
  )

  expect(api.sync.mock.calls[1][2].pending(resume)).toEqual([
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

it('账号切换中止原账号未完成的比对，保留其他账号的进度', () => {
  const original = useUserStore.getState().currentUser
  const { update } = useSessions.getState()

  update(key, { analyzing: true, analysisOpen: true })
  update('second:online:resume', { analyzing: true })
  useUserStore.setState({ currentUser: null })

  const { sessions } = useSessions.getState()

  expect(sessions[key]).toMatchObject({
    analyzing: false,
    analysisOpen: false,
    analysisError: '上次比对已中断，请重试。',
  })

  expect(sessions['second:online:resume'].analyzing).toBe(true)
  useUserStore.setState({ currentUser: original })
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
