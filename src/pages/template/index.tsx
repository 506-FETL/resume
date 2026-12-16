import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { selectTemplateGallery } from '@/routes/template'
import Gallery from './components/gallery'
import PreviewDialog from './components/preview-dialog'

export default function Template() {
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    selectTemplateGallery(true)
  }, [])

  useEffect(() => {
    if (params.size) setParams({}, { replace: true })
  }, [params, setParams])

  return (
    <>
      <Gallery />
      <PreviewDialog />
    </>
  )
}
