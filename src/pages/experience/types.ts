export type ExperienceFilter = 'all' | 'files' | 'paste'

export type ExperienceView = 'grid' | 'list'

export interface ExperienceSourceTarget {
  id: string
  name: string
  currentVersionId: string | null
}
