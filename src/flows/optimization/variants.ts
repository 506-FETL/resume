import { createVariantStore } from '@/store/jd-variant'
import useUserStore from '@/store/user'
import {
  markDraftFailed,
  discardDraft,
} from '@/composition/optimization/variant-actions'

export { makeIdleTask } from '@/store/jd-variant/types'

const useJdVariantStore = createVariantStore({
  owner: () => useUserStore.getState().currentUser?.id ?? null,
  subscribeOwner: (listener) =>
    useUserStore.subscribe((state) => listener(state.currentUser?.id ?? null)),
  async generate(args, scope) {
    const [{ runGeneration }, model] = await Promise.all([
      import('@/composition/optimization/generate-variant'),
      import('@/flows/model/structured'),
    ])

    return runGeneration(args, scope, model)
  },
  markDraftFailed,
  discardDraft,
})

export default useJdVariantStore
