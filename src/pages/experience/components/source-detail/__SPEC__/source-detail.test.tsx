// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import QueryProvider from '@/lib/data/query-provider'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import { useExperiencePageStore as page } from '../../../store'
import { pageKey } from '@/modules/experience/store/pages'
import ReadingView from '../../reading-view'
import SourceDetail from '..'
import { CopySourceButton } from '../copy-source-button'

const api = vi.hoisted(() => ({
  read: vi.fn(),
  remove: vi.fn(),
  rename: vi.fn(),
  original: vi.fn(),
  prepare: vi.fn(),
  text: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('sonner', () => ({ toast: api.toast }))

vi.mock('@/modules/experience/store', async (original) => ({
  ...(await original<typeof import('@/modules/experience/store')>()),
  removeExperience: api.remove,
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  readExperienceSourceText: api.text,
  readExperienceSource: api.read,
  renameExperienceSource: api.rename,
  downloadExperienceSource: api.original,
}))

vi.mock('@/modules/experience/flows/original-preview/prepare', () => ({
  prepareOriginalViewer: api.prepare,
  needsPagePreview: () => false,
}))

vi.mock('@/modules/experience/flows/original-preview', () => ({
  default: ({ version }: { version: { id: string } }) => (
    <div>原件{version.id}</div>
  ),
}))

vi.mock('@/modules/experience/flows/library/source-reader', () => ({
  ExperienceSourceReader: ({
    blockId,
    versionId,
  }: {
    blockId?: string
    versionId: string
  }) => (
    <div>
      正文{versionId}
      {blockId}
    </div>
  ),
}))

vi.mock('@/modules/experience/flows/library/file-citation-view', () => ({
  default: ({ page, sheet }: { page?: number; sheet?: string }) => (
    <div>引用{page ?? sheet}</div>
  ),
}))

vi.mock('@/modules/experience/flows/upload/deferred-dialog', () => ({
  DeferredExperienceUploadDialog: Object.assign(
    ({
      open,
      onComplete,
    }: {
      open: boolean
      onComplete: (refs: unknown[]) => void
    }) =>
      open ? (
        <button
          onClick={() => onComplete([{ sourceId: 'source', versionId: 'new' }])}
        >
          完成上传
        </button>
      ) : null,
    { preload: vi.fn() },
  ),
}))

function detail(id = 'v1', fileName: string | null = '报告.pdf') {
  return {
    source: {
      id: 'source',
      name: '项目记录',
      kind: 'pdf',
      status: 'ready',
      currentVersionId: id,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-02',
    },
    version: { id, fileName, fileSize: 1024, textLength: 10, blockCount: 1 },
    blocks: [],
  }
}

const reader = (versionId = 'v1', blockId?: string) => (
  <SourceDetail sourceId='source' versionId={versionId} blockId={blockId} />
)

function Address() {
  const location = useLocation()

  return <output>{location.pathname + location.search}</output>
}

function mount(search = '', blockId?: string) {
  return render(
    <MemoryRouter initialEntries={['/experience' + search]}>
      <Address />
      {reader('v1', blockId)}
    </MemoryRouter>,
    { wrapper: QueryProvider, reactStrictMode: true },
  )
}

const button = (name: string) => screen.getByRole('button', { name })

async function menu(name: string) {
  fireEvent.keyDown(
    await screen.findByRole('button', { name: '更多资料操作' }),
    { key: 'Enter' },
  )

  fireEvent.click(await screen.findByRole('menuitem', { name }))
}

beforeEach(() => {
  vi.resetAllMocks()
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  api.read.mockResolvedValue(detail())
  api.original.mockResolvedValue(new Blob(['file']))
  page.getState().select('source', 'v1')
})

afterEach(() => {
  client.clear()
  page.setState(page.getInitialState(), true)
  user.getState().setCurrentUser(null)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('预取和详情读取复用版本查询，后台更新后标题同步变化', async () => {
  const { sourceReadQuery } = await import('@/modules/experience/store/reads')
  const query = sourceReadQuery('owner', 'source', 'v1')

  await client.prefetchQuery(query)
  mount()
  await screen.findByRole('heading', { name: '项目记录' })
  expect(api.read).toHaveBeenCalledOnce()

  act(() => {
    client.setQueryData(
      query.queryKey,
      (previous) =>
        previous && {
          ...previous,
          source: { ...previous.source, name: '档案新名称' },
        },
    )
  })

  expect(
    await screen.findByRole('heading', { name: '档案新名称' }),
  ).toBeInTheDocument()
})

it('资料读取失败后强制重试，原件与提取文字可往返切换', async () => {
  api.read.mockRejectedValueOnce(new Error('读取失败'))
  mount()
  fireEvent.click(await screen.findByRole('button', { name: '重新读取' }))
  expect(await screen.findByText('原件v1')).toBeInTheDocument()
  expect(api.read).toHaveBeenCalledTimes(2)

  expect(api.read).toHaveBeenLastCalledWith(
    expect.objectContaining({ sourceId: 'source', versionId: 'v1', offset: 0 }),
  )

  expect(api.original).toHaveBeenCalledWith({
    sourceId: 'source',
    versionId: 'v1',
  })

  fireEvent.click(button('提取文字'))
  expect(screen.getByText('正文v1')).toBeInTheDocument()
  fireEvent.click(button('查看原件'))
  expect(screen.getByText('原件v1')).toBeInTheDocument()
})

it.each([
  ['page=4', '引用4'],
  ['sheet=Sheet2', '引用Sheet2'],
])('版本对应时定位 %s，避免读取整份原件', async (query, expected) => {
  mount('?sourceId=source&versionId=v1&' + query)
  expect(await screen.findByText(expected)).toBeInTheDocument()
  expect(api.original).not.toHaveBeenCalled()
})

it('引用段落优先展示对应文字，忽略其他版本页码', async () => {
  mount('?sourceId=source&versionId=v2&page=3', '段落')
  expect(await screen.findByText('正文v1段落')).toBeInTheDocument()
  fireEvent.click(button('查看原件'))
  expect(screen.getByText('原件v1')).toBeInTheDocument()
  fireEvent.click(button('查看引用'))
  expect(screen.getByText('正文v1段落')).toBeInTheDocument()
})

it('复制全文重用已读文字，剪贴板失败可重试，切换资料时取消在途读取', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error('拒绝写入'))

  vi.stubGlobal('navigator', { clipboard: { writeText } })
  api.text.mockResolvedValueOnce({ text: '整份内容' })

  const { rerender } = render(
    <CopySourceButton sourceId='source' versionId='v1' />,
  )

  const copy = () =>
    fireEvent.click(screen.getByRole('button', { name: '复制全文' }))

  await act(async () => {
    copy()
  })

  expect(api.toast.error).toHaveBeenCalledOnce()

  await act(async () => {
    copy()
  })

  expect(writeText).toHaveBeenCalledWith('整份内容')
  expect(api.text).toHaveBeenCalledOnce()
  expect(api.toast.success).toHaveBeenCalledWith('已复制全部文字')
  rerender(<CopySourceButton sourceId='source' versionId='v2' />)

  let finish!: (data: { text: string }) => void

  api.text.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done
      }),
  )

  copy()
  expect(screen.getByRole('button', { name: '复制全文' })).toBeDisabled()
  rerender(<CopySourceButton sourceId='other' versionId='v1' />)
  expect(api.text.mock.calls[1][0].signal.aborted).toBe(true)
  await act(async () => finish({ text: '迟到内容' }))
  expect(writeText).toHaveBeenCalledTimes(2)
})

it('菜单重命名校验空白、保留错误输入，重试成功后显示实际返回的名称', async () => {
  const updated = { ...detail().source, name: '新名称' }

  api.rename
    .mockRejectedValueOnce(new Error('冲突'))
    .mockResolvedValueOnce(updated)

  mount()
  await menu('重命名')

  const field = await screen.findByLabelText('资料名称')

  fireEvent.change(field, { target: { value: '   ' } })
  expect(button('保存名称')).toBeDisabled()
  fireEvent.change(field, { target: { value: ' 新名称 ' } })
  fireEvent.click(button('保存名称'))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(field).toHaveValue(' 新名称 ')
  fireEvent.click(button('保存名称'))

  expect(
    await screen.findByRole('heading', { name: '新名称' }),
  ).toBeInTheDocument()

  expect(api.rename).toHaveBeenCalledTimes(2)

  expect(api.rename).toHaveBeenLastCalledWith(
    'source',
    '新名称',
    '项目记录',
    undefined,
  )
})

it('他处改名时提示错误并保留输入，不自动重发', async () => {
  api.rename
    .mockRejectedValueOnce(
      new ExperienceSourceError(
        '资料名称已更改',
        'source_name_conflict',
        'rejected',
      ),
    )
    .mockResolvedValueOnce({ ...detail().source, name: '本地修改' })

  mount()
  await menu('重命名')

  const field = await screen.findByLabelText('资料名称')

  fireEvent.change(field, { target: { value: '本地修改' } })
  fireEvent.click(button('保存名称'))
  await screen.findByText('资料名称已更改')
  expect(field).toHaveValue('本地修改')

  expect(api.rename).toHaveBeenCalledExactlyOnceWith(
    'source',
    '本地修改',
    '项目记录',
    undefined,
  )
})

it('确认删除后清除当前版本和地址定位，失败时保留详情供重试', async () => {
  api.remove
    .mockRejectedValueOnce(new Error('失败'))
    .mockResolvedValueOnce(undefined)

  mount('?sourceId=source&versionId=v1')
  await menu('删除资料')

  const dialog = await screen.findByRole('alertdialog')

  expect(api.remove).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: '删除资料' }))

  const retry = await within(dialog).findByRole('button', { name: '重试删除' })

  expect(page.getState()).toMatchObject({ sourceId: 'source', versionId: 'v1' })
  expect(api.remove).toHaveBeenCalledOnce()
  await waitFor(() => expect(retry).toBeEnabled())
  fireEvent.click(retry)
  expect(await screen.findByText('/experience')).toBeInTheDocument()

  expect(page.getState()).toMatchObject({
    sourceId: null,
    versionId: undefined,
    detailOpen: false,
  })

  expect(api.remove).toHaveBeenCalledTimes(2)

  expect(api.remove.mock.calls).toEqual([
    ['source', 'v1'],
    ['source', 'v1'],
  ])

  expect(api.toast.success).toHaveBeenCalledWith('资料已删除')
})

it.each([true, false])(
  '上传完成仅在原资料仍处于打开状态时更新，切换资料=%s',
  async (switchSource) => {
    mount()
    await menu('上传新版本')

    const complete = await screen.findByRole('button', { name: '完成上传' })

    if (switchSource) page.getState().select('other', 'other-version')

    fireEvent.click(complete)

    expect(page.getState().versionId).toBe(
      switchSource ? 'other-version' : 'new',
    )
  },
)

it('下载使用选定版本原文件名，延后释放临时地址', async () => {
  mount()

  const download = await screen.findByRole('button', { name: '下载原件' })
  const revoke = vi.fn()

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:download'
      static revokeObjectURL = revoke
    },
  )

  const anchor = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {})

  vi.useFakeTimers()

  await act(async () => {
    fireEvent.click(download)
  })

  expect(anchor.mock.instances[0]).toMatchObject({
    download: '报告.pdf',
    href: 'blob:download',
  })

  expect(revoke).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  expect(revoke).toHaveBeenCalledWith('blob:download')
})

it('打开资料按编号读取当前版本，不把过期搜索结果当作指定版本，也不为阅读页重拉列表', async () => {
  const key = pageKey('owner', '搜索', 0)
  const old = { ...detail('v0').source, name: '旧标题' }

  client.setQueryData(key, { items: [old], total: 1, hasMore: false })
  await client.invalidateQueries({ queryKey: key })
  page.getState().setQuery('搜索')
  page.getState().select('source')

  render(
    <MemoryRouter>
      <ReadingView backRef={{ current: null }} />
    </MemoryRouter>,
    { wrapper: QueryProvider },
  )

  await screen.findByText('原件v1')

  expect(api.read).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      sourceId: 'source',
      versionId: undefined,
    }),
  )

  expect(client.getQueryState(key)?.isInvalidated).toBe(true)
})
