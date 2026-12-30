// @vitest-environment jsdom
import { StrictMode, useState, type ComponentProps } from 'react'
import { Link, MemoryRouter, useLocation } from 'react-router-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CreationJob } from '@/modules/resume/creation/components/job-step'
import { JobContextGate } from '@/app/job-context'
import { JdVariantDialog } from '@/modules/optimization/flows/components/jd-variant/components/generator-dialog'
import variants from '@/modules/optimization/store'
import * as offlineReads from '@/modules/resume/adapters/indexeddb/queries'
import current from '@/modules/resume/store/current'
import type { GenerationScope } from '@/modules/optimization/contracts/variant'
import user, { type SupabaseUser } from '@/modules/identity/store'
import library from '@/modules/resume/library/store'
import share from '@/modules/share/store'
import quick, { getQuickResumeId } from '@/modules/share/store/quick-dialog'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { useJobPreparation } from '../../hooks/use-job-preparation'
import type {
  LibraryShareDialog,
  LibraryVariantDialog,
} from '../library-dialogs/dialogs'
import { LibraryActions } from '../library-dialogs/actions'
import VariantDialog from '../library-dialogs/variant-dialog'

const api = vi.hoisted(() => ({
  readJob: vi.fn(),
  bind: vi.fn(),
  generate: vi.fn(),
  markFailed: vi.fn(),
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  readJobContext: api.readJob,
  bindJobResume: api.bind,
}))

vi.mock('@/modules/optimization/application/generate-variant', () => ({
  runGeneration: api.generate,
}))

vi.mock('@/modules/optimization/adapters/lineage-service', () => ({
  markDraftFailed: api.markFailed,
}))

vi.mock('@/modules/model/flows/structured', () => ({}))
vi.mock('@/app/route-skeleton', () => ({ RouteSkeleton: () => null }))

vi.mock('../library-dialogs/dialogs', () => ({
  LibraryShareDialog: ({
    open,
    onClose,
  }: ComponentProps<typeof LibraryShareDialog>) =>
    open && <button onClick={onClose}>关闭分享</button>,
  LibraryTasksDialog: () => null,
  LibrarySyncDialog: () => null,
  LibraryVariantDialog: ({
    children,
    open,
  }: ComponentProps<typeof LibraryVariantDialog>) =>
    open && children(VariantDialog, null),
}))

const source = {
  resume_id: 'local-source',
  display_name: '本机原稿',
  type: 'default' as const,
  created_at: '2026-12-01',
  isOffline: true,
}

const job = {
  id: 'job',
  userId: 'A',
  company: '示例',
  position: '开发',
  jdText: '负责前端架构设计、移动端页面性能优化、业务组件开发与工程化建设。',
  resumeId: 'cloud',
  resumeName: '云端原稿',
  resumeType: 'default',
}

function login(id: string | null) {
  user.getState().setCurrentUser(id ? ({ id } as SupabaseUser) : null)

  library.setState({
    libraryOptions: [
      source,
      {
        ...source,
        isOffline: false,
        resume_id: 'cloud',
        display_name: job.resumeName,
      },
    ],
  })
}

function Body({ original }: { original: string }) {
  const [selecting, setSelecting] = useState(false)
  const { jobContext } = useJobPreparation(false)
  const owner = user((s) => s.currentUser?.id)
  const location = useLocation()

  return (
    <>
      <output>{location.search}</output>
      <div data-testid='path'>{location.pathname + location.search}</div>
      <Link to={original}>再次进入</Link>
      <button onClick={() => setSelecting(true)}>按岗位改写</button>
      {selecting && <CreationJob onClose={() => setSelecting(false)} />}
      <LibraryActions
        key={owner}
        creationOpener={null}
        resultsRef={{ current: null }}
        resumes={[]}
        jobContext={jobContext}
      />
    </>
  )
}

function mount(action?: string) {
  const path =
    action === undefined
      ? '/resume'
      : '/resume?jobId=job' + (action ? '&action=' + action : '')

  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        {action === undefined ? (
          <Body original={path} />
        ) : (
          <JobContextGate>
            <Body original={path} />
          </JobContextGate>
        )}
      </MemoryRouter>
    </StrictMode>,
  )
}

const click = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }))

async function choose(name: RegExp) {
  await click('按岗位改写')
  await click(name)
}

beforeEach(() => {
  vi.resetAllMocks()
  login('A')
  share.setState({ loadDialogShares: async () => {} })

  api.readJob.mockImplementation(async () => {
    if (user.getState().currentUser?.id !== job.userId)
      throw new Error('岗位不存在')

    return { ...job }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  current.getState().clearCurrentResume()
  user.getState().setCurrentUser(null)

  for (const id of Object.keys(variants.getState().tasks))
    variants.getState().clearTask(id)
  library.setState(library.getInitialState())
  quick.getState().closeDialog()
  share.setState(share.getInitialState())
})

async function closeAction(action: string) {
  if (action === 'share') await click('关闭分享')
  if (action === 'customize') {
    await screen.findByRole('textbox')
    act(() => library.getState().openDeriveFor(null))
  }
}

test.each(['', 'customize', 'share'])(
  '从岗位入口 %s 关窗后再从创建选同一稿，保留新打开的窗口和岗位原文',
  async (action) => {
    mount(action)
    await closeAction(action)
    await choose(/云端原稿/)

    await waitFor(() =>
      expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
        /^\?jobId=job$/,
      ),
    )

    expect(library.getState().derivePendingFor).toBe('cloud')
    expect(screen.getByRole('textbox')).toHaveValue(job.jdText)
  },
)

test.each(['customize', 'share'])(
  '已关闭的 %s 在岗位入口重新挂载后不重放，主动访问同一链接可以重开',
  async (action) => {
    mount(action)
    await closeAction(action)

    expect(screen.getByTestId('path')).toHaveTextContent(
      /^\/resume\?jobId=job$/,
    )

    act(() => login('B'))
    await screen.findByText('岗位不存在')
    act(() => login('A'))

    const link = await screen.findByRole('link', {
      name: '再次进入',
      hidden: true,
    })

    expect(library.getState().derivePendingFor).toBeNull()
    expect(getQuickResumeId()).toBeNull()
    fireEvent.click(link)
    await closeAction(action)
  },
)

const firstText =
  '甲账户单独填写的职位要求，负责前端基础架构演进、交互组件开发和性能优化。'

test.each(['未提交', '解析中', '失败', '已完成'])(
  '本机原稿%s时切号，创建选稿不能复用前一账户的任务或输入',
  async (mode) => {
    if (mode === '解析中')
      api.generate.mockImplementationOnce(() => new Promise(() => {}))
    else if (mode === '已完成')
      api.generate.mockResolvedValueOnce({
        draft: { draftId: 'local-result' },
        metadata: { keywords: [], changes: [], matchRate: 1 },
      })
    else api.generate.mockRejectedValueOnce(new Error('解析失败'))

    mount()
    await choose(/本机原稿/)

    fireEvent.change(await screen.findByRole('textbox'), {
      target: { value: firstText },
    })

    if (mode !== '未提交') {
      await click('生成岗位版本')
      await waitFor(() => expect(api.generate).toHaveBeenCalledOnce())

      if (mode === '失败') await screen.findByRole('button', { name: '重试' })
      if (mode === '已完成')
        await screen.findByRole('button', { name: '打开新简历' })
    }

    act(() => {
      login(null)
      login('B')
    })

    await choose(/本机原稿/)
    expect(variants.getState().tasks).toEqual({})
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(screen.getByRole('button', { name: '生成岗位版本' })).toBeDisabled()

    expect(
      screen.queryByRole('button', { name: /重试|重新生成|丢弃|打开新简历/ }),
    ).toBeNull()

    expect(api.bind).not.toHaveBeenCalled()
    expect(api.generate).toHaveBeenCalledTimes(mode === '未提交' ? 0 : 1)
    api.generate.mockRejectedValueOnce(new Error('模拟解析失败'))

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: job.jdText },
    })

    await click('生成岗位版本')

    await waitFor(() =>
      expect(api.generate).toHaveBeenLastCalledWith(
        { parentResumeId: source.resume_id, jdText: job.jdText },
        expect.objectContaining({ ownerId: 'B' }),
        expect.anything(),
      ),
    )
  },
)

test('主动重试恢复用户实际提交的描述，从创建选稿发起新定制时不沿用终态', async () => {
  api.generate.mockRejectedValue(new Error('解析失败'))
  mount()
  await choose(/本机原稿/)

  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: firstText },
  })

  await click('生成岗位版本')
  await click('重试')
  await waitFor(() => expect(api.generate).toHaveBeenCalledTimes(2))
  expect(api.generate.mock.calls[1][0].jdText).toBe(firstText)
  act(() => library.getState().openDeriveFor(null))
  await choose(/本机原稿/)
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(api.generate).toHaveBeenCalledTimes(2)
})

test('创建选稿只交接给本次导航，原岗位随后变化就关闭定制', async () => {
  mount('customize')
  await closeAction('customize')
  await choose(/云端原稿/)
  expect(screen.getByRole('textbox')).toHaveValue(job.jdText)

  await act(async () => {
    useJobContextStore
      .getState()
      .setContext({ ...job, resumeType: 'default', jdText: '岗位内容变更' })
  })

  expect(library.getState().derivePendingFor).toBeNull()
})

test('同一批渲染中换号再回来，重开同一原稿不复用未提交的职位描述', async () => {
  mount()
  await choose(/本机原稿/)

  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: firstText },
  })

  act(() => {
    login('B')
    login('A')
    library.getState().openDeriveFor(source.resume_id)
  })

  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(api.generate).not.toHaveBeenCalled()
})

test('从创建入口再次选中同一原稿时，正在生成的任务继续运行', async () => {
  api.generate.mockImplementationOnce(() => new Promise(() => {}))
  mount()
  await choose(/本机原稿/)

  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: firstText },
  })

  await click('生成岗位版本')
  await click('后台生成')
  await choose(/本机原稿/)
  expect(screen.getByRole('button', { name: '取消生成' })).toBeEnabled()
  expect(api.generate).toHaveBeenCalledOnce()
  expect(api.generate.mock.calls[0][1].signal.aborted).toBe(false)
})

test('换号后从创建选本地完成稿，空白输入且不读取持久化的原岗位描述', async () => {
  login('B')

  const read = vi
    .spyOn(offlineReads, 'readOfflineResumeJobDescription')
    .mockResolvedValue({
      linked_jd_text: firstText,
      updated_at: 'r2',
    })

  library.setState({
    libraryOptions: [
      {
        ...source,
        derived_status: 'ready',
        parent_resume_id: 'local-root',
        linked_jd_excerpt: '原岗位',
      },
    ],
  })

  mount()
  await choose(/本机原稿/)
  expect(await screen.findByRole('textbox')).toHaveValue('')
  expect(read).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: '生成岗位版本' })).toBeDisabled()
})

test('带岗位选本地稿可以生成，打开本地结果不触发绑定或跳回原准备稿', async () => {
  api.generate.mockResolvedValueOnce({
    draft: { draftId: 'local-result' },
    metadata: { keywords: [], changes: [], matchRate: 1 },
  })

  mount('')
  await choose(/本机原稿/)
  expect(await screen.findByRole('textbox')).toHaveValue(job.jdText)
  await click('生成岗位版本')
  await screen.findByText('岗位版本已保存')
  expect(screen.queryByRole('button', { name: '用于此岗位并打开' })).toBeNull()
  expect(screen.getByText(/同步到云端/)).toBeVisible()
  await click('打开新简历')
  expect(api.bind).not.toHaveBeenCalled()
  expect(current.getState().resumeId).toBe('local-result')
  expect(screen.getByTestId('path')).toHaveTextContent(/^\/resume\/editor$/)
})

test.each(['失败', '取消'])(
  '重试甲改成乙的原文，另存后%s再试仍保留分支来源和同次回执',
  async (mode) => {
    const original = { draftId: 'failed-a', revision: 'r1' }

    const fork = {
      draftId: 'new-fork',
      revision: 'r2',
      parentResumeId: 'cloud',
      status: 'generating' as const,
    }

    api.markFailed.mockResolvedValueOnce('r3')

    api.generate
      .mockImplementationOnce(async (_, scope: GenerationScope) => {
        scope.report({ stage: 'draft', draft: fork })

        if (mode === '取消') {
          await new Promise((resolve) =>
            scope.signal.addEventListener('abort', resolve, { once: true }),
          )
        }

        throw new Error('改写失败')
      })
      .mockRejectedValue(new Error('模拟请求失败'))

    render(
      <JdVariantDialog
        open
        onOpenChange={vi.fn()}
        onOpenResume={vi.fn()}
        parentResumeId='cloud'
        recentJds={[]}
        initialJd={firstText}
        retryDraft={original}
      />,
    )

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: job.jdText },
    })

    await click('生成岗位版本')

    if (mode === '取消') await click('取消生成')

    await waitFor(() => expect(api.markFailed).toHaveBeenCalledOnce())

    const args = {
      parentResumeId: 'cloud',
      jdText: job.jdText,
      forkedFrom: original,
    }

    expect(api.generate.mock.calls[0][0]).toEqual(args)
    await click(mode === '取消' ? '重新生成' : '重试')
    await waitFor(() => expect(api.generate).toHaveBeenCalledTimes(2))

    const second = api.generate.mock.calls[1][0]

    expect(second).toEqual({
      ...args,
      retryDraft: {
        draftId: 'new-fork',
        revision: 'r3',
        attemptId: expect.any(String),
      },
    })

    await click('重试')
    await waitFor(() => expect(api.generate).toHaveBeenCalledTimes(3))
    expect(api.generate.mock.calls[2][0]).toEqual(second)
  },
)

test.each([
  { draftId: 'local-result', jobId: job.id, local: true },
  { draftId: 'cloud-result', jobId: undefined, local: false },
])(
  '岗位任务按实际副本 $draftId 决定提示与打开方式',
  async ({ draftId, jobId, local }) => {
    const openResume = vi.fn()

    api.generate.mockResolvedValueOnce({
      draft: {
        draftId,
        parentResumeId: 'original',
        revision: 'v2',
        status: 'ready',
      },
      metadata: { keywords: [], changes: [], matchRate: 1 },
    })

    render(
      <JdVariantDialog
        open
        onOpenChange={vi.fn()}
        onOpenResume={openResume}
        parentResumeId='original'
        jobId={jobId}
        taskJobId={job.id}
        initialJd={job.jdText}
        recentJds={[]}
      />,
    )

    await click('生成岗位版本')
    await screen.findByText('岗位版本已保存')

    expect(
      screen.getByText(local ? /同步到云端/ : '新简历已保存，可继续编辑'),
    ).toBeVisible()

    expect(
      screen.queryByRole('button', { name: '用于此岗位并打开' }),
    ).toBeNull()

    await click('打开新简历')
    expect(openResume).toHaveBeenCalledWith(draftId)
    expect(api.bind).not.toHaveBeenCalled()
  },
)
