// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  db,
  id,
  setupDB,
  first,
  version,
  record,
  range,
  oldSnapshot,
} from './records'
import useHistoryStore from '../store'
import { resetHistoryOptions } from '../store/options'
import History from '../index'
import useCurrentResumeStore from '@/store/resume/current'

const runtime = vi.hoisted(() => ({
  reduce: true,
  preload: vi.fn(),
  loadName: vi.fn(),
}))

vi.mock('@/routes/resume/history', () => ({
  prepareHistoryTarget: (
    _owner: string,
    _job: string | null,
    target: string | null,
  ) => {
    if (target) return useHistoryStore.getState().init(target)
  },
}))

vi.mock('@/store/resume/current', async () => {
  const { create } = await import('zustand')

  return {
    default: create<{
      resumeId: string | null
      setCurrentResume: (id: string) => void
    }>((set) => ({
      resumeId: null,
      setCurrentResume: (id) => set({ resumeId: id }),
    })),
  }
})

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => runtime.reduce,
}))

vi.mock('@/modules/tracker/flows/components/job-context/bar', () => ({
  JobContextBar: () => null,
}))

vi.mock('@/store/resume/slices/document/template', () => ({
  preloadTemplate: runtime.preload,
}))

vi.mock('@/store/resume-library', () => ({
  default: (read: (s: object) => unknown) =>
    read({
      templateNames: { default: { status: 'ready', name: '简约' } },
      loadTemplateName: runtime.loadName,
    }),
}))

vi.mock(
  '@/modules/template/flows/components/resume/scaled-readonly-preview',
  () => ({
    default: ({ appearance }: { appearance: { basics: { name: string } } }) => (
      <p>{appearance.basics.name}</p>
    ),
  }),
)

const state = useHistoryStore.getState
const scroll = vi.fn()

beforeEach(async () => {
  db.timeline.mockReset()
  range.mockReset()
  setupDB()
  runtime.reduce = true
  await state().init(null)
  resetHistoryOptions()
  useCurrentResumeStore.setState({ resumeId: id })

  Object.assign(Element.prototype, {
    getAnimations: () => [],
    scrollTo: scroll,
    scrollBy: scroll,
  })

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      fn: IntersectionObserverCallback
      constructor(fn: IntersectionObserverCallback) {
        this.fn = fn
      }
      observe(target: Element) {
        this.fn(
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
  vi.unstubAllGlobals()

  for (const method of ['getAnimations', 'scrollTo', 'scrollBy'])
    Reflect.deleteProperty(Element.prototype, method)
})

function mount() {
  return render(
    <MemoryRouter initialEntries={['/history']}>
      <History />
    </MemoryRouter>,
  )
}

function finishExit() {
  for (const node of document.querySelectorAll('[data-state="closed"]')) {
    const event = new Event('animationend', { bubbles: true })

    Object.assign(event, { animationName: 'history-dialog-presence' })
    fireEvent(node, event)
  }
}

async function click(name: string | RegExp, role = 'button') {
  const node = await screen.findByRole(role, { name }, { timeout: 2200 })

  fireEvent.click(node)

  return node
}

async function menu(name: string) {
  const target = await screen.findByRole('button', { name })

  fireEvent.keyDown(target, { key: 'Enter' })
}

async function fill(label: string, value: string) {
  const field = await screen.findByLabelText(label)

  fireEvent.change(field, { target: { value } })

  return field
}

async function show() {
  mount()
  await vi.dynamicImportSettled()
  await screen.findByText('当前姓名', {}, { timeout: 1500 })
}

test('目标缺失时按需读取简历选项，失败重试后只预取一条，展开继续加载，切换后加载版本', async () => {
  useCurrentResumeStore.setState({ resumeId: null })

  range
    .mockResolvedValueOnce({ error: new Error('选项服务失败') })
    .mockResolvedValueOnce({ data: [record] })
    .mockResolvedValueOnce({ data: [] })

  mount()
  await screen.findByText('选项服务失败')
  await click('重新加载')
  await screen.findByText('请选择一份简历')
  expect(range).toHaveBeenLastCalledWith(0, 0)
  await menu('选择简历')
  await click(/开发简历/, 'menuitemradio')
  await waitFor(() => expect(state().currentResume?.resumeId).toBe(id))
  // 选中后才加载工作区和预览，先等动态导入完成，再检查实际显示的正文。
  await vi.dynamicImportSettled()
  await screen.findByText('当前姓名')
  expect(range).toHaveBeenLastCalledWith(1, 10)
  expect(state().resumeId).toBe(id)
  expect(runtime.loadName).toHaveBeenCalledWith('default')
  expect(db.timeline).toHaveBeenCalledOnce()
})

test('保存前可增删标签，提交失败不清空输入，重试后按写回版本号和正文哈希显示同步状态', async () => {
  await show()
  await click('保存当前版本')
  await fill('版本名称', '  春招  ')
  await fill('重点标记', '第一轮')
  await fill('版本说明', '补充实践')

  const tags = await fill('标签', ' 前端 ')

  fireEvent.keyDown(tags, { key: 'Enter' })
  await fill('标签', '实习')
  await click('添加标签')
  await click('移除标签 前端')
  db.create.mockRejectedValueOnce(new Error('写入失败'))
  await click('保存为新版本')
  await waitFor(() => expect(db.toast.error).toHaveBeenCalledWith('写入失败'))
  expect(screen.getByLabelText('版本名称')).toHaveValue('  春招  ')
  await click('保存为新版本')
  await screen.findByText('已保存至 V4')

  expect(db.create).toHaveBeenLastCalledWith(
    expect.objectContaining({
      version_name: '春招',
      description: '补充实践',
      milestone_name: '第一轮',
      tags: ['实习'],
      base_updated_at: record.updated_at,
    }),
    expect.any(Function),
  )

  expect(state().versionTotal).toBe(4)
  expect(state().saveDialogOpen).toBe(false)
})

test('时间线键盘移动、翻页、搜索无结果后重置，快照读取失败就地重试', async () => {
  await show()
  db.snapshot.mockRejectedValueOnce(new Error('正文超时'))

  const third = await click(/草稿3/)

  await screen.findByText('正文超时')
  await click('重试')
  await screen.findByText('历史姓名')
  expect(db.snapshot).toHaveBeenCalledTimes(2)
  fireEvent.keyDown(third, { key: 'ArrowRight' })

  const second = screen.getByRole('button', { name: /草稿2/ })

  expect(second).toHaveFocus()
  expect(second).toHaveAttribute('aria-pressed', 'true')
  await click('上一项')
  expect(third).toHaveAttribute('aria-pressed', 'true')
  await click('下一页')
  await screen.findByRole('button', { name: /草稿1/ })
  await click('上一页')
  await screen.findByRole('button', { name: /草稿3/ })
  db.timeline.mockResolvedValueOnce({ ...first, total: 0, items: [] })
  await click('搜索版本')
  await fill('搜索版本名、说明或标签', '不存在')
  await waitFor(() => expect(state().matchingVersions).toBe(0))
  await click('清空搜索')
  expect(state().matchingVersions).toBe(3)
  fireEvent.keyDown(document, { key: 'Escape' })
  await menu('筛选与排序')
  await click('仅看重点版本', 'menuitemcheckbox')
  expect(state().versionFilter.milestoneOnly).toBe(true)
  expect(scroll).toHaveBeenCalledWith({ left: 0 })
})

test('编辑下的取消需先确认未保存修改，保留草稿后可选择岗位、更新版本说明并保存', async () => {
  await show()
  await click(/草稿2/)
  await click('编辑信息')
  await fill('版本名称', '实习版')
  await fill('重点标记', '发布')
  await fill('版本说明', '补充项目')
  await click('取消')
  await click('继续编辑')
  finishExit()
  expect(screen.getByLabelText('版本名称')).toHaveValue('实习版')

  range.mockResolvedValueOnce({
    data: [{ id: 'company', company: '本地企业', position: '开发' }],
  })

  await menu('关联岗位')
  await click(/本地企业/, 'menuitemradio')

  const editDialog = screen.getByRole('dialog', { name: /编辑版本信息/ })

  await click('保存修改')

  // 存储调用开始时弹窗尚未关闭，等回执生效后再模拟退出动画结束。
  await waitFor(() =>
    expect(editDialog).not.toHaveAttribute('data-state', 'open'),
  )

  expect(db.update).toHaveBeenCalledOnce()
  finishExit()
  await screen.findByRole('heading', { name: '实习版' })

  expect(db.update).toHaveBeenCalledWith(
    id,
    expect.objectContaining({
      id: 2,
      updated_at: version(2).updated_at,
      version_name: '草稿2',
    }),
    expect.objectContaining({
      company_id: 'company',
      milestone_name: '发布',
      description: '补充项目',
    }),
  )

  await click('编辑信息')
  await fill('版本名称', '不保存')
  await click('取消')
  await click('放弃修改')
  expect(db.update).toHaveBeenCalledOnce()
})

test('对比当前内容与历史版本可交换方向，重新选择相同正文显示无变化，关闭后保留选中版本', async () => {
  db.timeline.mockResolvedValueOnce({ ...first, total: 2 })
  await show()
  await click(/草稿3/)
  await click('与当前版本对比')

  const panel = await screen.findByRole('dialog', { name: /版本对比/ })
  const base = within(panel).getByRole('button', { name: '对比基准版本' })
  const target = within(panel).getByRole('button', { name: '对比目标版本' })
  const old = base.textContent
  const next = target.textContent

  expect(old).not.toBe(next)
  await click('交换对比方向')
  expect(base).toHaveTextContent(next!)
  expect(target).toHaveTextContent(old!)

  await menu(
    base.textContent?.includes('当前') ? '对比基准版本' : '对比目标版本',
  )

  await click(/第 2 版/, 'menuitemradio')
  await screen.findByText('两版简历的正文内容相同')
  await click('关闭版本对比')
  finishExit()

  expect(await screen.findByRole('button', { name: /草稿3/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test.each(['with_backup', 'without_backup'])(
  '恢复 %s 时直接覆盖需二次确认，提交策略和目标版本一致',
  async (strategy) => {
    await show()

    const backup = strategy === 'with_backup'

    db.restore.mockImplementationOnce(async (input) => ({
      status: 'committed',
      current: record,
      restored: { ...version(backup ? 5 : 4), snapshot: oldSnapshot },
      backup: backup
        ? { ...version(4), snapshot: input.currentSnapshot }
        : null,
      contentHash: 'hash-2',
    }))

    await click(/草稿2/)
    await click('恢复此版本')

    if (strategy === 'without_backup') {
      await click('直接恢复')
      expect(db.restore).not.toHaveBeenCalled()
      await click('仍要直接恢复')
    } else await click('备份并恢复')

    await waitFor(() =>
      expect(db.restore).toHaveBeenCalledWith(
        expect.objectContaining({
          strategy,
          targetVersion: expect.objectContaining({ id: 2 }),
        }),
        expect.anything(),
      ),
    )

    await waitFor(() =>
      expect(db.toast.success).toHaveBeenCalledWith('已恢复至所选版本'),
    )

    expect(state().currentResume?.snapshot.basics.name).toBe('历史姓名')
    expect(state().versionTotal).toBe(backup ? 5 : 4)

    expect(db.acknowledge).toHaveBeenCalledWith('owner', id, [
      db.restore.mock.calls[0][0].operationId,
    ])
  },
)

test('从版本菜单删除需要确认，成功后选中当前内容，返回的时间线不再包含该版本', async () => {
  const target = {
    ownerId: 'owner',
    resumeId: id,
    resumeName: record.display_name,
    versionId: 2,
    versionNo: 2,
    name: version(2).version_name,
    revision: version(2).updated_at,
    events: [],
  }

  db.prepareDelete.mockResolvedValueOnce(target)
  await show()
  await click(/草稿2/)
  await menu('更多版本操作')
  await click('删除版本', 'menuitem')

  expect(db.prepareDelete).toHaveBeenCalledWith(
    2,
    expect.objectContaining({ id: 2, updated_at: target.revision }),
  )

  expect(db.remove).not.toHaveBeenCalled()

  db.timeline.mockResolvedValueOnce({
    ...first,
    items: [version(3), version(1)],
    total: 2,
  })

  await click('确认删除')
  await waitFor(() => expect(db.remove).toHaveBeenCalledWith(target))
  await screen.findByText('当前姓名')
  expect(state().timelineVersions.map((item) => item.id)).toEqual([3, 1])
})

test('页面显示服务故障后可重试读取时间线和当前正文', async () => {
  await show()
  act(() => useHistoryStore.setState({ error: '服务故障' }))
  await screen.findByText('服务故障')
  await click('重试')
  await screen.findByText('当前姓名')
  expect(db.timeline).toHaveBeenCalledTimes(2)
})
