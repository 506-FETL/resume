import { readRecentCards } from '@/composition/library/recent-cards'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import useUserStore from '@/store/user'
import { createOpeningTransport } from './transport'

export function createWorkspaceFetch(
  direct: typeof fetch,
  base: string,
  proxyValidSession: boolean,
) {
  return createOpeningTransport(
    {
      readAccount: useUserStore.getState,
      subscribeResumeReadChanges,
      readRecentCards,
    },
    direct,
    base,
    proxyValidSession,
  )
}
