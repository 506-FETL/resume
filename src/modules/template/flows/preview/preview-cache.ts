import { backgroundFailure } from '@/lib/diagnostics'
import { loadComponent } from '@/lib/loading/load-component'
import useUserStore from '@/modules/identity/store'
import { createResumePreviewStore } from './preview-cache-state'
import { readResumePreviewSource } from './preview-source'

export { createResumePreviewStore } from './preview-cache-state'

const loadSnapshot = loadComponent(
  () => import('./prepare-snapshot'),
  'prepareSnapshot',
  'prepare-snapshot',
)

const loadRenderer = loadComponent(
  () => import('./components/resume-focus-preview/generate-preview'),
  'generateResumePreview',
  'generate-preview',
)

export const useResumePreviewStore = createResumePreviewStore(
  (request, signal) => {
    let sourceReady = readResumePreviewSource(request, signal)
    let bytes = 0

    // 模板以简历正文中的版本为准，读取定义时不必等待排版引擎下载。
    const snapshotReady = Promise.all([sourceReady, loadSnapshot()]).then(
      ([source, { default: prepareSnapshot }]) =>
        prepareSnapshot(source, signal),
    )

    return {
      get bytes() {
        return bytes
      },
      warmFont(fontSignal) {
        Promise.all([
          sourceReady,
          import('@/modules/template/ui/preview/preview-font').then(
            ({ warmPreviewFont }) => warmPreviewFont,
          ),
        ])
          .then(([row, warmPreviewFont]) => warmPreviewFont(row, fontSignal))
          .catch(backgroundFailure.render)
      },
      ready: Promise.all([snapshotReady, loadRenderer()]).then(
        ([snapshot, { default: generateResumePreview }]) => {
          signal.throwIfAborted()

          // 只保留规范化后的快照，放大时无需再读一遍原始记录。
          sourceReady = Promise.resolve({ ...snapshot })
          bytes = JSON.stringify(snapshot).length * 2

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
      ),
    }
  },
  useUserStore.getState().currentUser?.id ?? null,
)

useUserStore.subscribe((state) => {
  useResumePreviewStore.getState().resetAccount(state.currentUser?.id ?? null)
})
