import { loadComponent } from '@/lib/loading/load-component'
import useUserStore from '@/modules/identity/store'
import { createResumePreviewStore } from './preview-cache-state'
import { readResumePreviewSource } from './preview-source'

export { createResumePreviewStore } from './preview-cache-state'

const loadSnapshot = loadComponent(
  () => import('./prepare-snapshot'),
  'prepareSnapshot',
)

const loadRenderer = loadComponent(
  () => import('./components/resume-focus-preview/generate-preview'),
  'generateResumePreview',
)

export const useResumePreviewStore = createResumePreviewStore(
  async (request, signal) => {
    const sourceReady = readResumePreviewSource(request, signal)

    // 模板以简历正文中的版本为准，读取定义时不必等待排版引擎下载。
    const snapshotReady = Promise.all([sourceReady, loadSnapshot()]).then(
      ([source, { default: prepareSnapshot }]) =>
        prepareSnapshot(source, signal),
    )

    const [snapshot, { default: generateResumePreview }] = await Promise.all([
      snapshotReady,
      loadRenderer(),
    ])

    return (thumbnail, renderSignal, retry) =>
      generateResumePreview(
        snapshot,
        request.resumeId,
        renderSignal,
        retry,
        thumbnail,
        request.referenceDate,
      )
  },
  useUserStore.getState().currentUser?.id ?? null,
)

useUserStore.subscribe((state) => {
  useResumePreviewStore.getState().resetAccount(state.currentUser?.id ?? null)
})
