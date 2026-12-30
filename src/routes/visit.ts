import { getExperienceTarget } from './experience/target'
import { backgroundFailure } from '@/lib/diagnostics'
import { setEditorOpening } from './resume/editor/opening'
import { changelogPage } from './updates/changelog'
import { prepareHistoryTarget } from './resume/history'
import { workspaceHomePage, resumeLibraryPage } from './page-loaders'
import { preloadResumeLibrary } from './resume/library'
import { prepareOptimizeReport } from './optimization/prepare'
import { paths, type WorkspaceRoute } from './policy'
import { prepareShareView } from './share/view'
import { preloadTemplateGallery } from './resume/template'
import { preloadTracker } from './tracker/prepare'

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

export function selectWorkspaceVisit(
  route: WorkspaceRoute,
  owner?: string | null,
) {
  const { path, authCallback, jobId } = route

  if (path !== paths.editor) setEditorOpening(null)
  if (authCallback) return
  if (path === paths.template) {
    import('@/pages/template').catch(backgroundFailure.script)
    preloadTemplateGallery().catch(backgroundFailure.request)
  }

  if (route.prepareLibrary && owner !== undefined) preloadResumeLibrary(owner)
  if (path === paths.home && owner !== undefined)
    import('@/pages/index/store')
      .then((m) => m.preloadDashboard(owner))
      .catch(backgroundFailure.request)
  if (!owner) return

  if (path === paths.history)
    import('@/pages/history').catch(backgroundFailure.script)
  if (path === paths.optimize)
    import('@/pages/optimize').catch(backgroundFailure.script)

  if (path === paths.history && !jobId) {
    import('@/modules/resume/store/current')
      .then(({ default: store }) =>
        prepareHistoryTarget(owner, store.getState().resumeId),
      )
      .catch(backgroundFailure.request)
  } else if (path === paths.optimize && !jobId) {
    prepareOptimizeReport(owner)
  } else if (path === paths.experience) {
    const target = getExperienceTarget(
      window.location.search,
      window.history.state?.usr,
    )

    import('@/pages/experience/startup')
      .then((m) => m.preloadExperience(owner, target))
      .catch(backgroundFailure.request)
  } else if (path === paths.tracker) {
    import('@/pages/tracker').catch(backgroundFailure.script)
    preloadTracker(owner).catch(backgroundFailure.request)
  } else if (route.prepareShare) {
    import('@/pages/share').catch(backgroundFailure.script)

    import('@/modules/share/store')
      .then(({ default: store, preloadManagement }) =>
        preloadManagement(store.getState()),
      )
      .catch(backgroundFailure.request)
  } else if (path === paths.assistant) {
    import('@/pages/assistant').catch(backgroundFailure.script)

    import('@/pages/assistant/hooks/conversation/conversation-reads')
      .then((m) => m.preloadAssistantHistory())
      .catch(backgroundFailure.request)
  }
}
