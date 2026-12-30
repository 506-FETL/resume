import type { AddJobFormData } from './types'
import { useState } from 'react'
import useTrackerStore from '../../../store'
import { INITIAL_FORM_DATA } from './types'

export function useAddDraft(inline: boolean) {
  const [firstJob, setFirstJob] = useState(INITIAL_FORM_DATA)
  const draft = useTrackerStore((state) => state.addDraft)
  const addInitialStatus = useTrackerStore((state) => state.addInitialStatus)

  const source = useTrackerStore((state) =>
    state.referralSourceId
      ? state.jobs.find((job) => job.id === state.referralSourceId)
      : undefined,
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

    const { addDraft, setAddDraft } = useTrackerStore.getState()

    setAddDraft(update(addDraft ?? formData))
  }

  function clearDraft() {
    const store = useTrackerStore.getState()

    if (inline) setFirstJob(INITIAL_FORM_DATA)
    else {
      if (store.addDraft !== draft) return false

      store.setAddDraft(null)
    }

    store.closeAddDrawer()

    return true
  }

  return { formData, setFormData, addInitialStatus, clearDraft }
}
