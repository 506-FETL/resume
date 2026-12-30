import { cachedResume } from '@/modules/resume/library/store/library/queries'
import { GitBranch } from 'lucide-react'
import { type RefObject, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { VariantLineageTreeDialog } from '@/modules/optimization/flows/components/jd-variant/components/lineage-dialog'
import { VariantLineagePath } from '@/modules/optimization/flows/components/jd-variant/components/lineage-tree'
import { useVariantLineage } from '@/modules/optimization/flows/components/jd-variant/hooks/use-lineage'
import AnimatedContent from '@/components/motion/animated-content'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { PopoverContent } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import useResumeListStore from '@/modules/resume/library/store'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useResumeStore from '@/modules/resume/store/form'

export function VariantLineagePopover({
  triggerRef,
  popoverOpen,
  setPopoverOpen,
}: {
  triggerRef: RefObject<HTMLButtonElement | null>
  popoverOpen: boolean
  setPopoverOpen: (value: boolean) => void
}) {
  const resumeId = useCurrentResumeStore((state) => state.resumeId)

  const parentId = useResumeStore((state) =>
    state.currentResumeId === resumeId ? state.documentParentResumeId : null,
  )

  const [treeOpen, setTreeOpen] = useState(false)
  const navigate = useNavigate()

  const setCurrentResume = useCurrentResumeStore(
    (state) => state.setCurrentResume,
  )

  const lineageId = parentId ? resumeId : null

  const { tree, loading, error, refresh } = useVariantLineage(
    lineageId,
    popoverOpen || treeOpen,
  )

  const handleOpen = (id: string) => {
    const target = cachedResume(
      useResumeListStore.getState().libraryAccountId,
      id,
    )

    setCurrentResume(id, target?.type ?? 'default')
    navigate('/resume/editor')
  }

  return (
    <>
      <PopoverContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()

          if (!treeOpen) triggerRef.current?.focus()
        }}
        align='end'
        className='flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4'
      >
        <h3 className='text-sm font-semibold'>派生关系</h3>
        <AnimatedContent
          animationKey={error ? 'error' : loading ? 'loading' : 'ready'}
        >
          {error ? (
            <Alert variant='destructive'>
              <AlertDescription>{error}</AlertDescription>
              <Button
                size='sm'
                variant='outline'
                className='mt-2'
                onClick={() => {
                  triggerRef.current?.focus({ preventScroll: true })
                  refresh()
                }}
              >
                重试
              </Button>
            </Alert>
          ) : loading ? (
            <ContentSkeleton
              label='正在加载派生关系'
              className='p-0'
              rows={2}
            />
          ) : (
            <VariantLineagePath tree={tree} currentResumeId={resumeId ?? ''} />
          )}
        </AnimatedContent>
        <Separator />
        <Button
          size='sm'
          variant='outline'
          className='w-full'
          onClick={() => {
            setPopoverOpen(false)
            setTreeOpen(true)
          }}
        >
          <GitBranch data-icon='inline-start' />
          查看完整派生关系
        </Button>
      </PopoverContent>

      <VariantLineageTreeDialog
        open={treeOpen}
        onOpenChange={setTreeOpen}
        rootResumeId={lineageId}
        currentResumeId={resumeId ?? ''}
        onOpen={handleOpen}
      />
    </>
  )
}
