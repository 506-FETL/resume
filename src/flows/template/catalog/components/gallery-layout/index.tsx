import type { ReactNode, Ref } from 'react'
import { motion } from 'motion/react'
import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import './gallery.css'

interface Props {
  filters: ReactNode
  feedback?: ReactNode
  children: ReactNode
  preview: ReactNode
  previewRef?: Ref<HTMLDivElement>
}

export default function GalleryLayout({
  filters,
  feedback,
  children,
  preview,
  previewRef,
}: Props) {
  return (
    <PageLayout workspace className='template-layout'>
      <div className='template-split'>
        <div className='template-directory'>
          <header className='template-heading'>
            <PageTitle tabIndex={-1}>简历模板</PageTitle>
            {filters}
          </header>
          {feedback}
          <motion.section
            layoutScroll
            aria-label='模板列表'
            className='template-scroll'
          >
            {children}
          </motion.section>
        </div>
        {preview && (
          <div ref={previewRef} className='template-proof'>
            {preview}
          </div>
        )}
      </div>
    </PageLayout>
  )
}
