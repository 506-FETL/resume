import { useJobContextStore } from '@/store/tracker/job-context'
import type {
  CreateShareOptions,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'
import { CreateForm } from '@/flows/share/components/create-form'
import { ChevronsUpDown, Plus } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useId, useLayoutEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import ResumeCommand from '../resume-option-command'
import type { ShareResumeOption } from '@/modules/resume/contracts/catalog-options'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { DURATION, EASE } from '@/lib/motion'
import useShareStore, { readShareGeneration } from '@/flows/share/store'
import { captureSubmission } from '@/flows/share/publication/guard'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import ShareDrawer from '@/flows/share/components/share-drawer'

interface CreateDialogProps {
  open: boolean
  returnFocusTo?: HTMLElement | null
  onOpenChange: (open: boolean) => void
}

export default function CreateDialog({
  open,
  returnFocusTo,
  onOpenChange,
}: CreateDialogProps) {
  const jobContext = useJobContextStore((state) => state.context)
  const reduceMotion = useReducedMotion()

  const createRelease = useShareStore((state) => state.createRelease)
  const [resume, setResume] = useState<ShareResumeOption | null>(null)
  const resumeId = resume?.resume_id ?? ''
  const [resumeOpen, setResumeOpen] = useState(false)
  const formId = useId()
  const [submitting, setSubmitting] = useState(false)

  useLayoutEffect(() => {
    if (!open) return

    setResume(
      jobContext?.resumeId
        ? {
            resume_id: jobContext.resumeId,
            display_name: jobContext.resumeName || '未命名简历',
          }
        : null,
    )

    setResumeOpen(false)
  }, [open, jobContext])

  const handleCreate = async (
    selection: ShareVersionSelection,
    options: CreateShareOptions,
  ) => {
    if (!resumeId) return false

    const { generation, assertCurrent } = captureSubmission()

    try {
      const { getResumeSnapshotById, resolveResumeShareRelease } =
        await import('@/flows/share/publication/source')

      assertCurrent()

      const release =
        options.purpose === 'application' && selection.kind === 'current'
          ? 'saved-current'
          : await resolveResumeShareRelease({
              resumeId,
              displayName: resume?.display_name ?? null,
              selection,
              assertCurrent,
              getCurrentSource: getResumeSnapshotById,
            })

      assertCurrent()

      await createRelease(resumeId, release, {
        ...options,
        jobId: jobContext?.resumeId === resumeId ? jobContext.id : undefined,
      })

      assertCurrent()
      toast.success('分享链接已生成')
      onOpenChange(false)

      return true
    } catch (error) {
      if (generation !== readShareGeneration()) return false
      if (error instanceof IncompleteShareCreation) throw error

      toast.error(error instanceof Error ? error.message : '创建失败，请重试')

      return false
    }
  }

  return (
    <ShareDrawer
      open={open}
      busy={submitting}
      onOpenChange={onOpenChange}
      returnFocusTo={returnFocusTo}
      title='新建分享'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            取消
          </Button>
          <Button
            type='submit'
            form={formId}
            disabled={!resumeId || submitting}
          >
            {submitting ? (
              <Spinner data-icon='inline-start' />
            ) : (
              <Plus data-icon='inline-start' />
            )}
            {submitting ? '正在创建…' : '创建分享'}
          </Button>
        </>
      }
    >
      <CreateForm
        open={open}
        formId={formId}
        resumeId={resumeId}
        submitting={submitting}
        onSubmittingChange={setSubmitting}
        onCreate={handleCreate}
        resumeField={
          <Field className='min-w-0 gap-2'>
            <FieldLabel htmlFor='new-share-resume'>选择简历</FieldLabel>
            <Popover
              modal
              open={open && resumeOpen}
              onOpenChange={setResumeOpen}
            >
              <PopoverTrigger asChild>
                <Button
                  id='new-share-resume'
                  type='button'
                  variant='outline'
                  role='combobox'
                  aria-expanded={resumeOpen}
                  disabled={submitting}
                  className='w-full min-w-0 justify-between font-normal'
                >
                  <span className='truncate'>
                    {resume?.display_name ?? '搜索云端简历'}
                  </span>
                  <ChevronsUpDown
                    data-icon='inline-end'
                    className='opacity-50'
                  />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                inert={!open || !resumeOpen}
                className='w-(--radix-popover-trigger-width) p-0 data-[state=closed]:pointer-events-none'
                align='start'
                style={{
                  animationDuration: `${(reduceMotion ? 0 : resumeOpen ? DURATION.base : DURATION.fast) * 1000}ms`,
                  animationTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
                }}
              >
                <ResumeCommand
                  open={open && resumeOpen}
                  creating
                  selected={resumeId ? [resumeId] : []}
                  onSelect={(option) => {
                    setResume(option)
                    setResumeOpen(false)
                  }}
                />
              </PopoverContent>
            </Popover>
          </Field>
        }
      />
    </ShareDrawer>
  )
}
