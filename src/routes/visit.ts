import { setEditorOpening } from './editor/opening'
import { selectAssistantPage } from './assistant'
import { changelogPage } from './changelog'
import { selectExperienceArchive } from './experience'
import { selectHistoryPage } from './history'
import { selectWorkspaceData, workspaceHomePage } from './home'
import { resumeLibraryPage, selectResumeLibrary } from './library'
import { selectOptimizePage } from './optimize'
import { paths, type WorkspaceRoute } from './policy'
import { selectShareManagement } from './share'
import { prepareShareView } from './share-view'
import { selectTemplateGallery } from './template'
import { selectTrackerPage } from './tracker'

export function preloadPage(route: WorkspaceRoute) {
  const { path, isShareView } = route

  if (path === paths.home) {
    return workspaceHomePage.load().catch(() => {})
  } else if (path === paths.library) {
    return resumeLibraryPage.load().catch(() => {})
  } else if (path === '/login') {
    import('@/pages/login').catch(() => {})
  } else if (path === '/sign-up') {
    import('@/pages/sign-up').catch(() => {})
  } else if (path === '/changelog') {
    changelogPage.load().catch(() => {})
  } else if (path === paths.editor) {
    import('@/pages/resume/editor').catch(() => {})
  } else if (isShareView) {
    prepareShareView(route)
    import('@/pages/share/view/[token]').catch(() => {})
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

  if (!template || !authCallback) selectTemplateGallery(template)
  if (!history || !authCallback)
    selectHistoryPage(history, history ? jobId : null)
  if (!optimize || !authCallback)
    selectOptimizePage(optimize, optimize ? jobId : null)

  selectTrackerPage(path === paths.tracker)
  selectShareManagement(route.prepareShare)
  selectAssistantPage(path === paths.assistant)
}
