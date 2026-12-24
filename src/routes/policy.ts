import { WORKSPACE_PATH } from '../lib/workspace-path.ts'

export const paths = {
  home: WORKSPACE_PATH,
  library: '/resume',
  editor: '/resume/editor',
  experience: '/experience',
  assistant: '/assistant',
  share: '/share',
  template: '/template',
  history: '/history',
  optimize: '/optimize',
  tracker: '/tracker',
} as const

const sessionPages = new Set<string>([
  paths.home,
  paths.library,
  paths.experience,
  paths.assistant,
  paths.share,
  paths.template,
  paths.history,
  paths.optimize,
  paths.tracker,
])

const earlyPages = new Set<string>([
  paths.tracker,
  paths.template,
  paths.optimize,
  paths.history,
])

const jobPages = new Set<string>([
  paths.library,
  paths.editor,
  paths.optimize,
  paths.history,
  paths.share,
])

export function normalizePath(pathname: string) {
  return pathname.replace(/\/+$/, '') || '/'
}

export function describeRoute(
  pathname: string,
  search: string,
  authCallback: boolean,
) {
  const path = normalizePath(pathname)
  const params = new URLSearchParams(search)
  const jobId = params.get('jobId') || null
  const jobGate = params.has('jobId') && jobPages.has(path)

  return {
    path,
    authCallback,
    isPublicHome: pathname === '/' && !authCallback,
    isShareView: pathname.startsWith(paths.share + '/view/'),
    startSession: !authCallback && sessionPages.has(path),
    earlyWorkspace: earlyPages.has(path),
    jobId,
    jobGate,
    prepareLibrary: path === paths.library && !authCallback && !jobId,
    prepareShare: path === paths.share && !authCallback && !jobGate,
  }
}

export type WorkspaceRoute = ReturnType<typeof describeRoute>

export function isResumeLibrary(pathname: string) {
  return normalizePath(pathname) === paths.library
}
