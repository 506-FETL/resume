import { LibraryTools } from '@/modules/experience/flows/library/library-controls'
import { useExperiencePageStore } from '../../store'

export default function LibraryToolbar({
  resultsId,
  canSelect,
}: {
  resultsId: string
  canSelect: boolean
}) {
  const query = useExperiencePageStore((state) => state.query)
  const filter = useExperiencePageStore((state) => state.filter)
  const view = useExperiencePageStore((state) => state.view)
  const deleting = useExperiencePageStore((state) => state.deleting)
  const selectionMode = useExperiencePageStore((state) => state.selectionMode)

  const { setQuery, setFilter, setView, setSelectionMode } =
    useExperiencePageStore.getState()

  return (
    <LibraryTools
      resultsId={resultsId}
      filter={filter}
      query={query}
      view={view}
      selecting={selectionMode}
      disabled={deleting}
      canSelect={canSelect}
      onFilter={setFilter}
      onQuery={setQuery}
      onView={setView}
      onSelect={setSelectionMode}
    />
  )
}
