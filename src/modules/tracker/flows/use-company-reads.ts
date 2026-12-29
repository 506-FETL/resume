import { useStore } from 'zustand'
import { useEffect } from 'react'
import {
  facts,
  members,
  requestFacts,
  requestMembers,
} from '@/store/tracker/company-reads'

export function useCompanyFacts(id: string, enabled: boolean) {
  const resource = useStore(facts, (state) => state.get(id))

  useEffect(() => {
    if (enabled && !resource) requestFacts(id)
  }, [enabled, id, resource])

  return resource
}

export function useCompanyMembers(id: string, enabled: boolean) {
  const resource = useStore(members, (state) => state.get(id))

  useEffect(() => {
    if (enabled && !resource) requestMembers(id)
  }, [enabled, id, resource])

  return resource
}
