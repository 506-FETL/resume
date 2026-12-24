import {
  dashboardFields,
  dashboardPreviewFields,
  dashboardOrder,
} from '@/modules/workspace/contracts/dashboard-query'

export function matchesCards(query: URLSearchParams, owner: string) {
  return !(
    query.get('user_id') !== 'eq.' + owner ||
    query.size !== 4 ||
    (query.get('select') !== dashboardFields &&
      query.get('select') !== dashboardPreviewFields) ||
    query.get('order') !== dashboardOrder ||
    query.get('limit') !== '2'
  )
}
