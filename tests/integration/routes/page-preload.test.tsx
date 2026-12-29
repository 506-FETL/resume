// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import ChangelogPageEntry from '@/pages/changelog'
import ResumeLibraryEntry from '@/pages/resume'
import WorkspacePageEntry from '@/pages/index'
import { describeRoute } from '@/routes/policy'
import { preloadPage } from '@/routes/visit'

vi.mock('@/app/route-skeleton', () => ({
  RouteSkeleton: () => '加载中',
}))

vi.mock('@/modules/identity/store', () => ({ default: () => true }))

vi.mock('@/pages/changelog/components/changelog-page', () => ({
  default: () => '更新日志正文',
}))

vi.mock('@/pages/index/components/workspace-page', () => ({
  default: () => '工作台正文',
}))

vi.mock('@/pages/resume/components/library-page', () => ({
  default: () => '简历列表',
}))

test.each([
  { path: '/resume', Entry: ResumeLibraryEntry, content: '简历列表' },
  { path: '/changelog', Entry: ChangelogPageEntry, content: '更新日志正文' },
  { path: '/workspace', Entry: WorkspacePageEntry, content: '工作台正文' },
])(
  '$path 分包未到时显示骨架，预取成功后首次渲染直接显示正文',
  async ({ path, Entry, content }) => {
    // 只检查首轮输出，避免挂载后的 effect 掩盖多渲染一次骨架的问题。
    const firstRender = () =>
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[path]}>
          <Entry />
        </MemoryRouter>,
      )

    expect(firstRender()).toBe('加载中')
    preloadPage(describeRoute(path, '', false))
    await vi.dynamicImportSettled()
    expect(firstRender()).toBe(content)
  },
)
