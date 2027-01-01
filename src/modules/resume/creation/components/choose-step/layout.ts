import { cn } from '@/lib/utils'

export function choiceGrid(hasResumes: boolean) {
  return cn(
    'grid gap-2.5 pt-1 sm:gap-3',
    hasResumes ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
  )
}
