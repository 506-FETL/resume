import { createCitationLinks } from '@/modules/assistant/contracts/citation'

export const assistantCitations = () =>
  createCitationLinks(window.location.href)
