import brandIcon from '/favicon.svg?inline'
import {
  ChevronRight,
  FilePlus2,
  FileText,
  LayoutTemplate,
  Upload,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageTitle } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
} from '@/components/ui/empty'
import { StorageNote } from '@/modules/resume/flows/creation/components/storage-note'
import type { OpenCreation } from '@/modules/resume/flows/creation/types'

export default function GettingStarted({
  isAuthenticated,
  onCreate,
}: {
  isAuthenticated: boolean
  onCreate?: OpenCreation
}) {
  return (
    <Empty className='gap-6 px-0 py-[clamp(0.5rem,8dvh,5rem)]'>
      <EmptyHeader className='gap-3'>
        <EmptyMedia>
          <img src={brandIcon} alt='' className='size-16' />
        </EmptyMedia>
        <PageTitle>写第一份简历</PageTitle>
      </EmptyHeader>
      <EmptyContent className='max-w-xs gap-2'>
        <Button
          size='lg'
          className='h-11 w-full'
          data-create-entry='import'
          onClick={(event) => onCreate?.(event, 'import')}
        >
          <Upload aria-hidden /> 导入旧简历
        </Button>
        <p className='mb-3 text-xs leading-5 text-muted-foreground'>
          支持 PDF、DOCX，也可以粘贴文字。
        </p>
        <div className='w-full divide-y border-y'>
          {[
            { title: '从示例开始', icon: FileText, entry: 'profile' as const },
            { title: '新建空白简历', icon: FilePlus2, entry: 'blank' as const },
          ].map(({ title, icon: Icon, entry }) => (
            <Button
              key={entry}
              variant='ghost'
              className='h-12 w-full justify-start gap-3'
              data-create-entry={entry}
              onClick={(event) => onCreate?.(event, entry)}
            >
              <Icon aria-hidden className='text-muted-foreground' />
              {title}
              <ChevronRight
                aria-hidden
                className='ml-auto text-muted-foreground'
              />
            </Button>
          ))}
          <Button
            asChild
            variant='ghost'
            className='h-12 w-full justify-start gap-3 text-muted-foreground'
          >
            <Link to='/template'>
              <LayoutTemplate aria-hidden />
              浏览模板
              <ChevronRight aria-hidden className='ml-auto' />
            </Link>
          </Button>
        </div>
      </EmptyContent>
      <StorageNote online={isAuthenticated} />
    </Empty>
  )
}
