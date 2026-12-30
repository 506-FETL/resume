import { useMemo, useEffect } from 'react'
import type { CompanyChoice } from './use-brand-options'

export function useDuplicates(
  companies: CompanyChoice[],
  shown: CompanyChoice[],
  nextName: string | null,
  open: boolean,
  loadHints: (ids: string[]) => void,
) {
  const duplicates = useMemo(() => {
    const names = new Set<string>()
    const repeated = new Set<string>()

    for (const company of companies) {
      if (names.has(company.name)) repeated.add(company.name)

      names.add(company.name)
    }

    if (nextName && names.has(nextName)) repeated.add(nextName)

    return repeated
  }, [companies, nextName])

  const sameNames = useMemo(
    () =>
      shown
        .filter((company) => duplicates.has(company.name))
        .map((company) => company.id),
    [shown, duplicates],
  )

  useEffect(() => {
    if (open) loadHints(sameNames)
  }, [open, sameNames, loadHints])

  return duplicates
}
