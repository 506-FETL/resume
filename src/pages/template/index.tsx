import { useEffect } from 'react'
import { normalizePath, paths } from '@/routes/policy'
import { useTemplatePageStore } from './store'
import Gallery from './components/gallery'
import PreviewDialog from './components/preview-dialog'

export default function Template() {
  useEffect(() => {
    return () => {
      if (normalizePath(window.location.pathname) === paths.template) return

      useTemplatePageStore.setState({
        previewOpen: false,
        previewTarget: null,
        previewStep: 'preview',
        previewTrigger: null,
        selectedTemplateId: null,
      })
    }
  }, [])

  return (
    <>
      <Gallery />
      <PreviewDialog />
    </>
  )
}
