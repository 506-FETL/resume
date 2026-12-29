import { createSourcesStore } from '@/store/experience-sources'
import useUserStore from '@/store/user'

export {
  getCachedSourcePage,
  clearExperiencePreload,
  type SourceMetadataState,
} from '@/store/experience-sources'

const sources = createSourcesStore(
  useUserStore.getState().currentUser?.id ?? null,
)

const dispose = useUserStore.subscribe((state) =>
  sources.changeOwner(state.currentUser?.id ?? null),
)

if (import.meta.hot) import.meta.hot.dispose(dispose)

export const {
  useExperienceSourcesStore,
  preloadExperienceList,
  preloadExperienceRead,
} = sources
