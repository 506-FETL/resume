import { loadComponent } from '@/lib/load-component'
import useUserStore from '@/store/user'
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
  async (request, signal, retry) => {
    const sourceReady = readResumePreviewSource(request, signal)

    Promise.all([sourceReady, import('./preview-font')])
      .then(([row, { warmPreviewFont }]) => warmPreviewFont(row, signal))
      .catch(() => {})

    // 模板以简历正文中的版本为准，读取定义时不必等待排版引擎下载。
    const snapshotReady = Promise.all([sourceReady, loadSnapshot()]).then(
      ([source, { default: prepareSnapshot }]) =>
        prepareSnapshot(source, signal),
    )

    const [snapshot, { default: generateResumePreview }] = await Promise.all([
      snapshotReady,
      loadRenderer(),
    ])

    signal.throwIfAborted()

    return () =>
      generateResumePreview(snapshot, request.resumeId, signal, retry)
  },
  useUserStore.getState().currentUser?.id ?? null,
)

useUserStore.subscribe((state) => {
  useResumePreviewStore.getState().resetAccount(state.currentUser?.id ?? null)
})
