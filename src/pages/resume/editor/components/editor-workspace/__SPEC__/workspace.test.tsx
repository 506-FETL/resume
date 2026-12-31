// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { registerRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { usePreparationUiStore as prep } from '../../../preparation-store'
import { useResumeCheckStore as checks } from '../../../store/checks'
import { useResumeReviewStore as review } from '../../../review-store'
import { useEditorWorkspace } from '../use-editor-workspace'
import { useWorkspaceDocument } from '../use-workspace-document'
import { usePrepareWorkingCommentWrite } from '../../../hooks/use-comment-review-mode/prepare-write'

const ui = vi.hoisted(() => ({
  mobile: false,
  print: vi.fn(),
  setPrint: vi.fn(),
  setSourceRef: vi.fn(),
  setDocumentState: vi.fn(),
  scroll: vi.fn(),
  cancel: vi.fn(),
  focus: vi.fn(),
  working: true,
  select: vi.fn(),
  nav: vi.fn(),
  role: 'host',
  commentAccess: { token: 'access' },
}))

const form = vi.hoisted(() => ({
  basics: { name: '候选人' },
  documentDisplayName: '展示名' as string | null,
  documentUpdatedAt: '2026-12-02T00:00:00Z' as string | null,
  mode: 'online',
  currentResumeId: 'r',
  pendingChanges: false,
  syncError: null,
  isSyncing: false,
  manualSync: vi.fn(),
  activeTabId: 'basics',
  updateActiveTabId: vi.fn(),
  setSectionOpen: vi.fn(),
  getPersistedSnapshot: vi.fn(),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (select: (s: typeof form) => unknown) => select(form),
    { getState: () => form },
  ),
}))

vi.mock('@/modules/collaboration/store/session', () => ({
  useCollaborationStore: Object.assign(
    (select: (s: typeof ui) => unknown) => select(ui),
    { getState: () => ui },
  ),
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: (select: (s: object) => unknown) => select({ resumeId: 'r' }),
}))

vi.mock('@/modules/resume/store/export', () => ({
  default: (select: (s: object) => unknown) =>
    select({ ...ui, setHandlePrint: ui.setPrint }),
}))

vi.mock('@/modules/template/ui/pagination/use-resume-print', () => ({
  useResumePrint: () => ui.print,
}))

vi.mock('@/modules/share/flows/publication/source', () => ({
  buildResumeShareSnapshotSource: (body: object, name: string) => ({
    body,
    name,
  }),
}))

vi.mock('@/components/ui/sidebar', () => ({
  useSidebar: () => ({ open: true, setOpen: ui.nav }),
}))

vi.mock('@/hooks/viewport/use-mobile', () => ({ useIsMobile: () => ui.mobile }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('../../../hooks/paper/use-paper-editing', () => ({
  usePaperEditing: () => null,
}))

vi.mock('../../../hooks/paper/use-scroll-to-section', () => ({
  useScrollToSection: () => ui.scroll,
}))

vi.mock('../../../utils/check-focus', () => ({ focusCheckField: ui.focus }))

vi.mock('../../../hooks/use-comment-review-mode', () => ({
  usePrepareWorkingCommentWrite: () => vi.fn(),
  useCommentReviewMode: () => ({
    isWorking: ui.working,
    selectSource: ui.select,
  }),
}))

function mount(route = '/', loading = false) {
  return renderHook(
    (busy: boolean) => ({
      ...useEditorWorkspace(busy),
      search: useLocation().search,
    }),
    {
      initialProps: loading,
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
      ),
    },
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  client.clear()
  prep.setState(prep.getInitialState())
  checks.setState(checks.getInitialState())
  Object.assign(ui, { mobile: false, working: true, role: 'host' })

  Object.assign(form, {
    documentDisplayName: '展示名',
    documentUpdatedAt: '2026-12-02T00:00:00Z',
    mode: 'online',
    currentResumeId: 'r',
    pendingChanges: false,
    syncError: null,
    isSyncing: false,
  })

  ui.focus.mockReturnValue(ui.cancel)
})

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

test('加载完再处理编辑入口，保留无关查询参数，折叠面板后焦点回到入口', () => {
  const { result, rerender } = mount('/?action=experience&from=home', true)

  expect(form.updateActiveTabId).not.toHaveBeenCalled()
  rerender(false)
  expect(result.current.search).toBe('?from=home')
  expect(form.setSectionOpen).toHaveBeenCalledWith('work_experience', true)
  expect(result.current.panelOpen).toBe(true)

  const trigger = document.createElement('button')
  const panel = document.createElement('div')
  const close = document.createElement('button')

  close.setAttribute('aria-label', '收起编辑栏')
  panel.append(close)
  document.body.append(trigger, panel)
  result.current.editTriggerElementRef.current = trigger
  result.current.editPanelElementRef.current = panel
  close.focus()
  act(() => result.current.closeEditPanel())
  expect(document.activeElement).toBe(trigger)
  result.current.focusEditPanelRef.current = true
  act(() => result.current.setPanelOpen(true))
  expect(document.activeElement).toBe(close)
  act(() => result.current.handleActivateWithScroll('hobbies'))
  expect(ui.scroll).toHaveBeenLastCalledWith('hobbies')
})

test('回看分享版本后返回工作稿，恢复章节、面板和滚动位置', () => {
  vi.useFakeTimers()

  const { result, rerender } = mount()
  const scroller = document.createElement('div')

  scroller.scrollTop = 176
  scroller.scrollTo = vi.fn()
  result.current.previewScrollRef.current = scroller
  act(() => result.current.setPanelOpen(true))
  act(() => result.current.handleCommentSourceChange('history:2'))
  expect(ui.select).toHaveBeenCalledWith('history:2')
  expect(result.current.panelOpen).toBe(true)
  ui.working = false
  rerender(false)
  expect(result.current.panelOpen).toBe(false)
  expect(review.getState().active).toBe(true)
  act(() => result.current.handleCommentSourceChange('working'))
  ui.working = true
  rerender(false)
  expect(form.updateActiveTabId).toHaveBeenCalledWith('basics')
  expect(result.current.panelOpen).toBe(true)
  vi.advanceTimersByTime(50)
  expect(scroller.scrollTo).toHaveBeenCalledWith({ top: 176 })
})

test('移动编辑和评论互斥，检查请求只在加载完成后打开一次抽屉', () => {
  ui.mobile = true
  ui.role = 'guest'

  const { result, rerender } = mount('/', true)

  expect(result.current.useSidebarMode).toBe(false)
  expect(result.current.collaboratorMode).toBe(true)
  act(() => result.current.setCommentsOpen(true))
  act(() => checks.getState().requestChecks())
  expect(result.current.open).toBe(false)
  rerender(false)
  expect(result.current.commentsOpen).toBe(false)
  expect(result.current.open).toBe(true)
  act(() => result.current.handleMobileEditOpenChange(false))
  expect(result.current.open).toBe(false)
  act(() => result.current.setCommentsOpen(true))
  act(() => result.current.handleMobileEditOpenChange(true))
  expect(result.current.commentsOpen).toBe(false)
})

test('只定位当前文档的指定经历，切离编辑页签取消待处理的定位', async () => {
  const { result } = mount()
  const section = 'work_experience'

  const target = {
    section,
    path: '/items/@e/company',
    quote: '公司',
    entryId: 'e',
  } as const

  act(() => prep.getState().requestEdit('other', section, target))
  expect(ui.focus).not.toHaveBeenCalled()
  act(() => prep.getState().requestEdit('r', section, target))
  expect(prep.getState().entries[section]).toBe('e')
  expect(ui.scroll).toHaveBeenCalledWith(section, 'e')
  expect(ui.focus).toHaveBeenCalledWith(target, true)
  act(() => checks.getState().setTab('layout'))
  expect(ui.cancel).toHaveBeenCalledOnce()

  expect(result.current.collaboratorCommentContext).toEqual({
    kind: 'collaborator',
    token: 'access',
  })
})

function pendingMirror() {
  return registerRichTextSession({
    resumeId: 'r',
    flush: () => {
      form.pendingChanges = true
    },
    end: vi.fn(),
    disconnect: vi.fn(),
  })
}

test('协作正文未保存时不在旧内容上提交评论', async ({ onTestFinished }) => {
  onTestFinished(pendingMirror())

  const { result } = renderHook(() => usePrepareWorkingCommentWrite('r'))

  await expect(result.current()).rejects.toThrow('尚未保存')
  expect(form.manualSync).toHaveBeenCalledOnce()
})

test('共享前先提交协作富文本，按持久化后的内容生成快照，卸载时解除打印绑定', async ({
  onTestFinished,
}) => {
  const { result, unmount } = mount()

  expect(ui.setPrint).toHaveBeenCalledWith(ui.print)
  expect(ui.setSourceRef).toHaveBeenCalledWith(result.current.sourceRef)
  expect(ui.setDocumentState).toHaveBeenCalledWith(result.current.documentState)
  onTestFinished(pendingMirror())

  form.manualSync.mockImplementation(async () => {
    form.pendingChanges = false
    form.getPersistedSnapshot.mockReturnValue({ revision: 2 })
  })

  await expect(result.current.getShareSnapshot()).resolves.toEqual({
    body: { revision: 2 },
    name: '展示名',
  })

  expect(form.manualSync).toHaveBeenCalledOnce()
  unmount()
  expect(ui.setPrint).toHaveBeenLastCalledWith(null)
})

test('本地、同步失败或保存期间已切换的简历均不能分享', async () => {
  const { result } = mount()

  form.mode = 'offline'
  await expect(result.current.getShareSnapshot()).rejects.toThrow('已切换')
  form.mode = 'online'
  form.pendingChanges = true
  await expect(result.current.getShareSnapshot()).rejects.toThrow('尚未保存')
  Object.assign(form, { syncError: '同步失败' })
  await expect(result.current.getShareSnapshot()).rejects.toThrow('同步失败')

  form.manualSync.mockImplementation(() => {
    form.currentResumeId = 'next'
  })

  await expect(result.current.getShareSnapshot()).rejects.toThrow('已切换')
  expect(form.getPersistedSnapshot).not.toHaveBeenCalled()
})

test('外部改名后从分页卡片打开，文档和新分享均不沿用旧缓存名', async () => {
  const { result, rerender } = renderHook(useWorkspaceDocument)

  const name = async (expected: string) => {
    expect(result.current.currentDisplayName).toBe(expected)

    await expect(result.current.getShareSnapshot()).resolves.toMatchObject({
      name: expected,
    })
  }

  await name('展示名')
  form.documentDisplayName = '文档新名'
  form.documentUpdatedAt = null
  rerender()
  await name('文档新名')
  form.documentUpdatedAt = '2026-12-03T00:00:00Z'

  client.setQueryData(['resume-library', 'pages', null, 'all', ''], {
    pages: [
      {
        items: [
          {
            resume_id: 'r',
            display_name: '后续改名',
            updated_at: '2026-12-04T00:00:00Z',
          },
        ],
      },
    ],
    pageParams: [0],
  })

  rerender()
  await name('后续改名')
  form.documentDisplayName = null
  form.documentUpdatedAt = '2026-12-05T00:00:00Z'
  rerender()
  await name('未命名简历')
  form.currentResumeId = 'other'
  form.documentDisplayName = '其他文档'
  rerender()
  expect(result.current.currentDisplayName).toBe('后续改名')
})
