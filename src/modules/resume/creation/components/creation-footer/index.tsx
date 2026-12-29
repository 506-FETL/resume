import { creationDestination } from '@/modules/resume/creation/contracts/creation'
import { Button } from '@/components/ui/button'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { RefObject } from 'react'
import type { useCreationFlow } from '@/modules/resume/creation/hooks/use-creation-flow'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import type { CreationStep } from '@/modules/resume/creation/types'
import { importReady } from '@/modules/resume/creation/utils'

export function CreationFooter({
  step,
  go,
  headingRef,
  flow,
  detailsFormId,
  detailsFormReady,
  isOnline,
}: {
  step: CreationStep
  go: (next: CreationStep) => void
  headingRef: RefObject<HTMLHeadingElement | null>
  flow: ReturnType<typeof useCreationFlow>
  detailsFormId: string
  detailsFormReady: boolean
  isOnline: boolean
}) {
  const draft = useCreationDraftStore((state) => state.draft)
  const busy = flow.creating || flow.reading
  const templateWorkspace = step === 'template' || step === 'details'

  const storageMode = creationDestination({
    operation: draft.creation,
    preferred: draft.creationMode,
    cloudAvailable: isOnline,
  })

  if (step === 'choose' || step === 'import' || step === 'job') return null

  return (
    <div className='flex shrink-0 items-center justify-between gap-2 border-t pt-3'>
      <Button
        size='sm'
        variant='ghost'
        disabled={busy}
        onClick={() =>
          go(
            draft.creation
              ? 'choose'
              : step === 'details'
                ? 'template'
                : step === 'template'
                  ? draft.contentSource === 'template' ||
                    draft.contentSource === 'blank'
                    ? 'choose'
                    : draft.contentSource === 'profile'
                      ? 'profile'
                      : 'review'
                  : step === 'review'
                    ? 'import'
                    : 'choose',
          )
        }
      >
        <ArrowLeft className='size-4' />
        返回
      </Button>
      <div className='flex min-w-0 flex-1 items-center justify-end gap-3'>
        {templateWorkspace && (
          <div className='flex min-w-0 flex-col items-end gap-1 text-xs text-muted-foreground'>
            <span className='max-w-full truncate'>
              {draft.selectedTemplate?.name ?? draft.creation?.selection?.name}
            </span>
            <span className='whitespace-nowrap'>
              {storageMode === 'cloud' ? '保存到云端' : '保存到本地'}
            </span>
          </div>
        )}
        {step === 'review' && (
          <Button
            disabled={busy || !importReady(draft)}
            onClick={() => go('template')}
          >
            选择模板
            <ArrowRight className='size-4' />
          </Button>
        )}
        {step === 'profile' && (
          <Button
            disabled={busy || Boolean(draft.creation)}
            onClick={() => {
              headingRef.current?.focus()
              flow.clearError()
              flow.prepareProfile()
            }}
          >
            选择模板
            <ArrowRight className='size-4' />
          </Button>
        )}
        {step === 'template' && (
          <Button
            disabled={busy || !draft.selectedTemplate}
            onClick={() => go('details')}
          >
            下一步
            <ArrowRight className='size-4' />
          </Button>
        )}
        {step === 'details' && (
          <Button
            type='submit'
            form={detailsFormId}
            disabled={
              busy ||
              !detailsFormReady ||
              (!draft.selectedTemplate && !draft.creation)
            }
          >
            {flow.creating
              ? '正在创建…'
              : draft.creation
                ? '继续核实'
                : '创建简历'}
          </Button>
        )}
      </div>
    </div>
  )
}
