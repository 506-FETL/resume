import type { ReactNode } from 'react'
import { Plus, Upload } from 'lucide-react'
import { PageTitle } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import { WorkspaceIntro } from '@/components/workspace-intro'
import { StorageNote } from '@/features/resume-creation/components/storage-note'
import type { OpenCreation } from '@/features/resume-creation/types'
import { resumeIllustration } from './illustration'

export function LibraryHeading({ children }: { children?: ReactNode }) {
  return (
    <header className='flex flex-wrap items-center gap-x-1.5 gap-y-2 max-[360px]:gap-x-0.5 sm:gap-x-2'>
      <PageTitle className='mr-auto max-[360px]:text-[22px]'>
        我的简历
      </PageTitle>
      {children}
    </header>
  )
}

export function LibraryStart({
  isAuthenticated,
  onCreate,
}: {
  isAuthenticated: boolean
  onCreate?: OpenCreation
}) {
  return (
    <WorkspaceIntro
      illustration={resumeIllustration}
      title={
        <h2 className='text-xl font-semibold tracking-tight sm:text-2xl'>
          开始写第一份简历
        </h2>
      }
    >
      <div className='flex flex-wrap items-center justify-center gap-2 @xl:justify-start'>
        <Button size='lg' data-create-entry='choose' onClick={onCreate}>
          <Plus aria-hidden />
          创建简历
        </Button>
        <Button
          size='lg'
          variant='outline'
          data-create-entry='import'
          onClick={(event) => onCreate?.(event, 'import')}
        >
          <Upload aria-hidden />
          导入旧简历
        </Button>
      </div>
      {!isAuthenticated && (
        <div className='mx-auto mt-2 w-fit @xl:mx-0'>
          <StorageNote online={false} />
        </div>
      )}
    </WorkspaceIntro>
  )
}
