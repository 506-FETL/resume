// @vitest-environment jsdom
import { StrictMode, type ComponentProps } from 'react'
import type {
  LibraryTasksDialog,
  LibraryVariantDialog,
} from '../library-dialogs/dialogs'
import { makeIdleTask } from '@/modules/optimization/store'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Link } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import library from '@/modules/resume/library/store'
import share from '@/modules/share/store'
import quick, { getQuickResumeId } from '@/modules/share/store/quick-dialog'
import { LibraryActions } from '../library-dialogs/actions'
import VariantDialog from '../library-dialogs/variant-dialog'
import type { JdVariantDialogProps } from '@/modules/optimization/flows/components/jd-variant/components/generator-dialog'

vi.mock(
  '@/modules/optimization/flows/components/jd-variant/components/generator-dialog',
  () => ({
    JdVariantDialog: ({
      initialJd,
      jobId,
      retryDraft,
    }: JdVariantDialogProps) => (
      <span data-retry={JSON.stringify(retryDraft)}>
        {initialJd}，{jobId ?? '不关联'}
      </span>
    ),
  }),
)

vi.mock('../library-dialogs/dialogs', () => ({
  LibraryShareDialog: () => null,
  LibraryTasksDialog: ({
    children,
    open,
  }: ComponentProps<typeof LibraryTasksDialog>) =>
    open &&
    children(
      ({ onShowProgress, onRetryDraft }) => (
        <>
          <button
            onClick={() =>
              onShowProgress({
                ...makeIdleTask('r'),
                phase: 'parsing',
                job: { id: 'other', jdText: '其他原文' },
              })
            }
          >
            进度
          </button>
          <button onClick={() => onRetryDraft('r', 'failed-cloud')}>
            重试草稿
          </button>
        </>
      ),
      null,
    ),
  LibrarySyncDialog: () => null,
  LibraryVariantDialog: ({
    children,
    open,
  }: ComponentProps<typeof LibraryVariantDialog>) =>
    open && children(VariantDialog, null),
}))

const job = {
  id: 'first',
  userId: 'owner',
  company: '公司',
  position: '岗位',
  resumeId: 'r',
  resumeName: '原稿',
  resumeType: null,
  jdText: '原文',
}

const view = (current = job) => (
  <StrictMode>
    <MemoryRouter initialEntries={['/resume']}>
      <Link to='/tracker'>返回岗位</Link>
      <LibraryActions
        creationOpener={null}
        resultsRef={{ current: null }}
        resumes={[]}
        jobContext={current}
      />
    </MemoryRouter>
  </StrictMode>
)

afterEach(() => {
  library.setState(library.getInitialState())
  quick.getState().closeDialog()
  share.setState(share.getInitialState())
})

test.each(['换岗', '退场', '离页'])(
  '分享和定制分包等待期间%s，旧操作不在下一次访问补开',
  async (action) => {
    const { rerender, unmount } = render(view())

    act(() => {
      library.getState().openDeriveFor('r')
      quick.getState().openDialog('r', null)
      share.getState().openSettingsDialog('existing')
    })

    await act(async () => {
      if (action === '换岗') rerender(view({ ...job, id: 'second' }))
      else if (action === '退场') fireEvent.click(screen.getByText('返回岗位'))
      else unmount()
    })

    expect(library.getState().derivePendingFor).toBeNull()
    expect(getQuickResumeId()).toBeNull()
    expect(share.getState().settingsDialogOpen).toBe(false)
  },
)

test('创建入口带来的定制意图可在首次挂载时接续，旧页不能关闭其他页面新开的分享', async () => {
  library.getState().openDeriveFor('r')

  const { unmount } = render(view())

  await act(async () => {})
  expect(library.getState().derivePendingFor).toBe('r')
  act(() => quick.getState().openDialog('r', null))

  await act(async () => {
    unmount()
    quick.getState().openDialog('r', null)
  })

  expect(getQuickResumeId()).toBe('r')
})

test('在其他岗位查看后台进度不会绑定，再换岗位定制时按该岗位的 JD 打开', async () => {
  const { rerender } = render(view())

  act(() => library.getState().setDerivedJobsOpen(true))
  fireEvent.click(screen.getByText('进度'))
  expect(screen.getByText('其他原文，不关联')).toBeVisible()

  await act(async () =>
    rerender(view({ ...job, id: 'second', jdText: '新原文' })),
  )

  act(() => library.getState().openDeriveFor('r'))
  expect(screen.getByText('新原文，second')).toBeVisible()
})

const readJd = vi.hoisted(() => vi.fn())

vi.mock('@/modules/resume/adapters/supabase/cloud-reads', () => ({
  readCloudResumeJobDescription: readJd,
}))

test('从当前岗位重试旧草稿，按失败稿读取完整描述，不绑定当前岗位', async () => {
  readJd.mockResolvedValue({ linked_jd_text: '甲原文全文', updated_at: 'r2' })
  render(view())
  act(() => library.getState().setDerivedJobsOpen(true))
  fireEvent.click(screen.getByText('重试草稿'))
  expect(await screen.findByText('甲原文全文，不关联')).toBeVisible()

  expect(screen.getByText('甲原文全文，不关联')).toHaveAttribute(
    'data-retry',
    JSON.stringify({ draftId: 'failed-cloud', revision: 'r2' }),
  )

  expect(readJd).toHaveBeenCalledWith('failed-cloud')
  expect(library.getState().derivePendingFor).toBe('r')
})

test('旧页卸载后原稿立即重开，旧清理不能关闭同一份稿的新窗口', async () => {
  const { unmount } = render(view())

  act(() => library.getState().openDeriveFor('r'))

  await act(async () => {
    unmount()
    library.getState().openDeriveFor('r')
  })

  expect(library.getState().derivePendingFor).toBe('r')
})
