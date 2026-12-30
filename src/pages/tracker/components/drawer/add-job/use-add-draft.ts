import type { AddJobFormData } from './types'
import { useState } from 'react'
import { getAddDraft } from '@/store/tracker/add-draft'
import useTrackerStore from '../../../store'
import { INITIAL_FORM_DATA } from './types'

export function useAddDraft(inline: boolean) {
  const [firstJob, setFirstJob] = useState(INITIAL_FORM_DATA)
  const draft = useTrackerStore(getAddDraft)
  const sourceId = useTrackerStore((state) => state.referralSourceId)
  const addInitialStatus = useTrackerStore((state) => state.addInitialStatus)

  const source = useTrackerStore((state) =>
    sourceId ? state.jobs.find((job) => job.id === sourceId) : undefined,
  )

  const formData = inline
    ? firstJob
    : (draft ?? {
        ...INITIAL_FORM_DATA,
        status: addInitialStatus,
        ...(source && {
          company: source.company,
          companyConfirmed: true,
          company_logo: source.company_logo ?? '',
          tracker_company_id: source.tracker_company_id,
          referred_from_job_id: source.id,
        }),
      })

  function setFormData(update: (current: AddJobFormData) => AddJobFormData) {
    if (inline) {
      setFirstJob(update)

      return
    }

    const store = useTrackerStore.getState()

    store.setAddDraft(
      update(getAddDraft(store, sourceId) ?? formData),
      sourceId,
    )
  }

  function clearDraft() {
    const store = useTrackerStore.getState()

    if (inline) setFirstJob(INITIAL_FORM_DATA)
    else {
      if (getAddDraft(store, sourceId) !== draft) return false

      store.setAddDraft(null, sourceId)

      if (store.referralSourceId !== sourceId) return false
    }

    store.closeAddDrawer()

    return true
  }

  return { formData, setFormData, addInitialStatus, clearDraft }
}
