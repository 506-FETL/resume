import { useEffect } from 'react'
import { selectTemplateGallery } from '@/routes/resume/template'
import Gallery from './components/gallery'
import PreviewDialog from './components/preview-dialog'

export default function Template() {
  useEffect(() => {
    selectTemplateGallery(true)
  }, [])

  return (
    <>
      <Gallery />
      <PreviewDialog />
    </>
  )
}
