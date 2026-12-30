import { backgroundFailure } from '@/lib/diagnostics'
import { normalizePath, paths } from '../policy'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'

export function isHistoryPage(pathname: string) {
  return normalizePath(pathname) === paths.history
}

export function prepareHistoryTarget(owner: string, id: string | null) {
  if (!isCloudResumeId(id)) {
    import('@/pages/history/store/options')
      .then((m) => m.preloadResumeOptions(owner))
      .catch(backgroundFailure.request)

    return
  }

  import('@/pages/history/components/workspace').catch(backgroundFailure.script)

  import('@/pages/history/store/queries')
    .then((m) => m.preloadHistory(owner, id))
    .catch(backgroundFailure.request)
}
