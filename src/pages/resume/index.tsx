import { lazy, useState } from 'react'
import { resumeLibraryPage } from '@/routes/library'

const DeferredPage = lazy(resumeLibraryPage.load)

export default function ResumeLibraryEntry() {
  const [Page] = useState(() => resumeLibraryPage.ready ?? DeferredPage)

  return <Page />
}
