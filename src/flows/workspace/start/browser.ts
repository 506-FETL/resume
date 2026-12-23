import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import useUserStore from '@/store/user'
import { createOpeningTransport } from './transport'

export function createWorkspaceFetch(direct: typeof fetch, base: string) {
  return createOpeningTransport(
    {
      readAccount: useUserStore.getState,
      subscribeResumeReadChanges,
    },
    direct,
    base,
  )
}
