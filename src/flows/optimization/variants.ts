import { createVariantStore } from '@/store/jd-variant'
import useUserStore from '@/store/user'

export { makeIdleTask } from '@/store/jd-variant/types'

const useJdVariantStore = createVariantStore({
  owner: () => useUserStore.getState().currentUser?.id ?? null,
  subscribeOwner: (listener) =>
    useUserStore.subscribe((state) => listener(state.currentUser?.id ?? null)),
  loadModel: () => import('@/flows/model/structured'),
})

export default useJdVariantStore
