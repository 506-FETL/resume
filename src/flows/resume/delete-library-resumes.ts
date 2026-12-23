import { toast } from 'sonner'
import library from '@/store/resume-library'
import current from '@/store/resume/current'

export async function deleteLibraryResumes(
  ids: string[],
  showProgress = false,
) {
  const { libraryGeneration, deleteResumes } = library.getState()
  const notice = showProgress ? toast.loading('正在删除简历…') : undefined

  try {
    const { removed, failed } = await deleteResumes(ids)
    const active = current.getState()

    if (
      library.getState().libraryGeneration === libraryGeneration &&
      active.resumeId &&
      removed.includes(active.resumeId)
    )
      active.clearCurrentResume()

    return failed
  } finally {
    if (notice !== undefined) toast.dismiss(notice)
  }
}
