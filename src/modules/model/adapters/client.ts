import { createModelClient as bindClient } from '@/modules/model/adapters/call'
import supabase from '@/lib/transport/supabase/client'

type ModelConsumer = Omit<Parameters<typeof bindClient>[0], 'session'>

export function createModelClient(consumer: ModelConsumer) {
  return bindClient({
    ...consumer,
    async session() {
      return (await supabase.auth.getSession()).data.session
    },
  })
}

export { getAiQuota } from '@/modules/model/adapters/quota'
