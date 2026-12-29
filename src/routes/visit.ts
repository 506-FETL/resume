import { backgroundFailure } from '@/lib/diagnostics'
import { setEditorOpening } from './resume/editor/opening'
import { selectAssistantPage } from './assistant/prepare'
import { changelogPage } from './updates/changelog'
import { selectExperienceArchive } from './experience/prepare'
import { selectHistoryPage } from './resume/history'
import { workspaceHomePage, resumeLibraryPage } from './page-loaders'
import { selectWorkspaceData } from './workspace/home'
import { selectResumeLibrary } from './resume/library'
import { selectOptimizePage } from './optimization/prepare'
import { paths, type WorkspaceRoute } from './policy'
import { selectShareManagement } from './share/manage'
import { prepareShareView } from './share/view'
import { selectTemplateGallery } from './resume/template'
import { selectTrackerPage } from './tracker/prepare'

export function preloadPage(route: WorkspaceRoute) {
  const { path, isShareView } = route

  if (path === paths.home) {
    return workspaceHomePage.load().catch(backgroundFailure.script)
  } else if (path === paths.library) {
    return resumeLibraryPage.load().catch(backgroundFailure.script)
  } else if (path === '/login') {
    import('@/pages/login').catch(backgroundFailure.script)
  } else if (path === '/sign-up') {
    import('@/pages/sign-up').catch(backgroundFailure.script)
  } else if (path === '/changelog') {
    changelogPage.load().catch(backgroundFailure.script)
  } else if (path === paths.editor) {
    import('@/pages/resume/editor').catch(backgroundFailure.script)
  } else if (isShareView) {
    prepareShareView(route)
    import('@/pages/share/view/[token]').catch(backgroundFailure.script)
  }
}

// 直达和站内跳转都通知离开的页面释放订阅。各页面负责复用当前访问。
export function selectWorkspaceVisit(route: WorkspaceRoute, key: string) {
  const { path, authCallback, jobId } = route
  const home = path === paths.home
  const template = path === paths.template
  const history = path === paths.history
  const optimize = path === paths.optimize

  if (path !== paths.editor) setEditorOpening(null)
  if (!home || !authCallback) selectWorkspaceData(home)

  selectResumeLibrary(route.prepareLibrary)

  selectExperienceArchive(
    path === paths.experience && !authCallback ? key : undefined,
  )

  if (!template || !authCallback)
    selectTemplateGallery(template, () => import('@/pages/template/index'))
  if (!history || !authCallback)
    selectHistoryPage(
      history,
      history ? jobId : null,
      () => import('@/pages/history/index'),
    )
  if (!optimize || !authCallback)
    selectOptimizePage(
      optimize,
      optimize ? jobId : null,
      () => import('@/pages/optimize/index'),
    )

  selectTrackerPage(path === paths.tracker)
  selectShareManagement(route.prepareShare)
  selectAssistantPage(path === paths.assistant)
}
