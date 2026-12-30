// @vitest-environment jsdom
import { save } from './draft-storage'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import CreateResume from '..'
import DeferredCreation from '../components/deferred-creation'
import { useCreationDraftStore as drafts } from '../draft-store'

const {
  session,
  service,
  catalog,
  readCreationResult,
  organize,
  setCurrentResume,
} = vi.hoisted(() => {
  const library = {
    libraryAccountId: 'user',
    libraryOptions: [
      {
        resume_id: 'r',
        display_name: '开发简历',
        templateBinding: { templateId: 'one' },
        created_at: '2026-01-01',
      },
    ],
    templateNames: { one: { status: 'ready', name: '简约' } },
    loadLibraryOptions: vi.fn(),
    addResume: vi.fn(),
    openDeriveFor: vi.fn(),
    loadTemplateName: vi.fn(),
  }

  const session = { currentUser: { id: 'user' } }

  const jobs = {
    context: {
      id: 'job',
      userId: 'user',
      resumeId: null,
      jdText: '前端开发',
    },
    setContext: vi.fn(),
  }

  return {
    session,
    service: {
      bindJobResume: vi.fn(async () => ({ id: 'job' })),
      readJobContext: vi.fn(),
      submit: vi.fn(),
      useJobContextStore: Object.assign(
        (read: (s: object) => unknown) => read(jobs),
        { getState: () => jobs },
      ),
      recordExample: vi.fn().mockResolvedValue(undefined),
      useResumeListStore: Object.assign(
        (read: (s: object) => unknown) => read(library),
        { getState: () => library },
      ),
    },
    catalog: {
      listTemplatePage: vi.fn(async () => ({
        items: [
          {
            templateId: 'one',
            name: '简约',
            currentVersion: 1,
            previews: [],
            defaultExample: { exampleId: 'basic', version: 1 },
          },
        ],
        nextOffset: null,
      })),
    },
    readCreationResult: vi.fn(),
    setCurrentResume: vi.fn(),
    organize: vi.fn(),
  }
})

vi.mock('../store', () => ({
  useResumeCreationStore: { getState: () => ({ submit: service.submit }) },
}))

vi.mock('../template/browser-persistence', () => ({
  readCreationResult,
}))

vi.mock('@/modules/optimization/adapters/evidence-service', () => ({
  recordPreparationEvidence: service.recordExample,
  collectSectionEvidence: () => [],
}))

vi.mock('@/modules/tracker/store/job-context', () => service)
vi.mock('@/modules/tracker/flows/job-context', () => service)

vi.mock('@/modules/resume/library/store', () => ({
  default: service.useResumeListStore,
}))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign((read: (s: object) => unknown) => read(session), {
    getState: () => session,
  }),
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: () => ({ setCurrentResume }) },
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: catalog,
}))

vi.mock('@/modules/experience/flows/organize', () => ({
  organizeResumeText: organize,
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const { submit } = service
const library = service.useResumeListStore.getState()

beforeEach(async () => {
  vi.clearAllMocks()

  submit.mockImplementation(async (operation) => ({
    status: 'created',
    prepared: { snapshot: operation.content },
    result: {
      resumeId: operation.operationId,
      mode: 'cloud',
      displayName: operation.displayName,
      type: 'default',
    },
  }))

  await drafts.getState().load('account:user')
  await drafts.getState().discard()

  Object.assign(Element.prototype, {
    getAnimations: () => [],
    scrollTo: vi.fn(),
  })

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      readonly onChange: IntersectionObserverCallback
      constructor(onChange: IntersectionObserverCallback) {
        this.onChange = onChange
      }
      observe(target: Element) {
        this.onChange(
          [{ target, isIntersecting: true } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        )
      }
      disconnect() {}
      unobserve() {}
    },
  )
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
  Reflect.deleteProperty(Element.prototype, 'scrollTo')
  vi.unstubAllGlobals()
})

function Location() {
  const loc = useLocation()

  return <output>{loc.pathname + loc.search}</output>
}

async function click(name: string | RegExp) {
  const button = await screen.findByRole('button', { name }, { timeout: 3000 })

  fireEvent.click(button)

  return button
}

function mount() {
  const created = vi.fn()

  render(
    <MemoryRouter initialEntries={['/resume?jobId=job']}>
      <CreateResume hasResumes onCreated={created} />
      <Location />
    </MemoryRouter>,
  )

  return created
}

test('从示例创建云端简历，准备失败后可重试，成功后再绑定岗位、清理草稿并进入编辑器', async () => {
  const created = mount()

  await click('创建简历')
  await click(/从示例开始/)
  await click('有工作经验')
  expect(drafts.getState().draft.profile).toBe('experienced')
  await click('选择模板')
  await click('选择简约')
  await click('下一步')

  fireEvent.change(await screen.findByLabelText('简历名称'), {
    target: { value: '  前端开发  ' },
  })

  await waitFor(() => expect(drafts.getState().saving).toBe(false))
  save.mockRejectedValueOnce(new Error('写入准备记录失败'))
  await click('创建简历')
  await screen.findByText('草稿保存失败，请重试')
  expect(submit).not.toHaveBeenCalled()
  expect(drafts.getState().draft.creation).toBeUndefined()
  await click('创建简历')
  await screen.findByText('/resume/editor?jobId=job&prepare=1')

  const id = submit.mock.calls[0][0].operationId

  expect(submit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      displayName: '前端开发',
      mode: 'cloud',
      template: { templateId: 'one', templateVersion: 1 },
    }),
    undefined,
    expect.any(Function),
  )

  expect(service.recordExample).toHaveBeenCalledWith(
    id,
    'user',
    expect.any(Array),
    expect.any(String),
  )

  expect(service.bindJobResume).toHaveBeenCalledWith(
    'job',
    id,
    expect.any(Function),
    null,
  )

  expect(service.useJobContextStore.getState().setContext).toHaveBeenCalledWith(
    { id: 'job' },
  )

  expect(created).toHaveBeenCalledWith(id, 'online')
  expect(setCurrentResume).toHaveBeenCalledWith(id, 'default')
  expect(drafts.getState().draft.content).toBeNull()
})

test('创建只预存一次提交信息，示例记录仍在保存时可以进入编辑器', async () => {
  const created = mount()

  service.recordExample.mockReturnValueOnce(new Promise(() => {}))
  await click('创建简历')
  await click(/从示例开始/)
  await click('有工作经验')
  await click('选择模板')
  await click('选择简约')
  await click('下一步')
  save.mockClear()
  await click('创建简历')
  await screen.findByText('/resume/editor?jobId=job&prepare=1')
  expect(created).toHaveBeenCalledOnce()

  expect(
    save.mock.calls.map(
      ([, draft]) =>
        (draft as { creation?: { progress: { phase: string } } } | null)
          ?.creation?.progress?.phase,
    ),
  ).toEqual(['submitted', 'binding', 'cleanup', undefined])
})

test('岗位绑定回执丢失后只核实原简历和岗位，不重复创建、绑定或写入示例依据', async () => {
  const created = mount()

  service.bindJobResume.mockRejectedValueOnce(new Error('响应丢失'))
  await click('创建简历')
  await click(/从示例开始/)
  await click('有工作经验')
  await click('选择模板')
  await click('选择简约')
  await click('下一步')
  await click('创建简历')
  await screen.findByText(/岗位关联尚未确认/)

  const id = submit.mock.calls[0][0].operationId

  expect(created).not.toHaveBeenCalled()

  expect(drafts.getState().draft.creation).toMatchObject({
    operationId: id,
    jobId: 'job',
    expectedResumeId: null,
    progress: { phase: 'binding', ownerId: 'user', resumeId: id },
  })

  readCreationResult.mockResolvedValueOnce({
    resumeId: id,
    mode: 'cloud',
    type: 'default',
  })

  service.readJobContext.mockResolvedValueOnce({ id: 'job', resumeId: id })
  await click('继续核实')
  await screen.findByText('/resume/editor?jobId=job&prepare=1')

  expect(readCreationResult).toHaveBeenCalledExactlyOnceWith({
    operationId: id,
    resumeId: id,
    ownerId: 'user',
    mode: 'cloud',
  })

  expect(service.readJobContext).toHaveBeenCalledExactlyOnceWith(
    'job',
    undefined,
    false,
  )

  expect(submit).toHaveBeenCalledOnce()
  expect(service.bindJobResume).toHaveBeenCalledOnce()
  expect(service.recordExample).toHaveBeenCalledOnce()
  expect(created).toHaveBeenCalledExactlyOnceWith(id, 'online')
  expect(drafts.getState().draft.creation).toBeUndefined()
})

test('粘贴后本地保存失败会拦截离开，重试成功后解除拦截，关闭会终止仅本机识别并回焦', async () => {
  mount()

  const trigger = await click('创建简历')

  await click(/导入旧简历/)
  await click('粘贴文字')
  save.mockRejectedValueOnce(new Error('已满'))

  fireEvent.change(screen.getByLabelText('简历内容'), {
    target: { value: '本地文本' },
  })

  await screen.findByText(/草稿尚未保存到本地/)

  const leave = () =>
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

  expect(leave()).toBe(false)
  await click('重试保存草稿')
  await waitFor(() => expect(drafts.getState().saveError).toBeNull())
  expect(leave()).toBe(true)

  let reject!: (reason: Error) => void

  const pending = new Promise((_, rejectPromise) => {
    reject = rejectPromise
  })

  organize.mockReturnValueOnce(pending)
  await click('导入')

  const options = organize.mock.calls[0][1]

  expect(options).toMatchObject({ allowOnline: false, ownerId: 'user' })
  expect(options.signal.aborted).toBe(false)
  await click('关闭创建简历')
  expect(options.signal.aborted).toBe(true)
  await act(async () => reject(new Error('晚到异常')))
  await waitFor(() => expect(trigger).toHaveFocus())
  await click('创建简历')
  await click('继续导入')
  expect(screen.getByLabelText('简历内容')).toHaveValue('本地文本')
  expect(screen.queryByText('晚到异常')).toBeNull()
})

test('按岗位改写可返回，重新进入时读取选项并将正确的简历交给改写入口', async () => {
  mount()
  await click('创建简历')
  await click(/按岗位改写/)
  await click('返回')
  await click(/按岗位改写/)

  let opener: Element | null = null

  library.openDeriveFor.mockImplementationOnce(() => {
    opener = document.activeElement
  })

  const source = await click(/开发简历.*简约/)

  expect(opener).toBe(source)
  expect(library.loadLibraryOptions).toHaveBeenCalledTimes(2)
  expect(library.loadTemplateName).toHaveBeenCalledWith('one')
  expect(library.openDeriveFor).toHaveBeenCalledWith('r')
  await screen.findByText('/resume?jobId=job')
})

test('外部入口打开空白简历，关闭后回焦外部按钮', async () => {
  const focus = document.createElement('button')

  document.body.appendChild(focus)

  const change = vi.fn()

  function dialog(open: boolean) {
    return (
      <MemoryRouter>
        <DeferredCreation
          entry='choose'
          open={open}
          onOpenChange={change}
          returnFocusRef={{ current: focus }}
        />
      </MemoryRouter>
    )
  }

  try {
    const { rerender } = render(dialog(false))

    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(dialog(true))
    await click(/新建空白简历/)
    await screen.findByText('保存到云端')
    expect(drafts.getState().draft.contentSource).toBe('blank')
    await click('关闭创建简历')
    expect(change).toHaveBeenCalledWith(false)
    rerender(dialog(false))
    await waitFor(() => expect(focus).toHaveFocus())
  } finally {
    focus.remove()
  }
})
