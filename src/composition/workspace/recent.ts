import { getDashboardCloudResumes as readCards } from '@/modules/workspace/adapters/dashboard-cards'

export function getDashboardCloudResumes(owner: string) {
  const includePreview = window.matchMedia('(min-width: 768px)').matches

  return readCards(owner, includePreview)
}
