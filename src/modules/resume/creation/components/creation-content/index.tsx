import { backgroundFailure } from '@/lib/diagnostics'
import { createDeferredComponent } from '@/components/deferred-content'
import CatalogSkeleton from '@/modules/template/flows/catalog/components/catalog-skeleton'
import { CreationChoicesSkeleton } from '../choose-step/skeleton'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import useResumeListStore from '@/modules/resume/library/store'
import useUserStore from '@/modules/identity/store'
import { ArrowLeft } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { CreationChoices } from '../choose-step'
import { CreationRecovery } from '../recovery'
import { CreationFooter } from '../creation-footer'
import { CreationStepPanel } from '../creation-step-panel'
import ImportSource from '../import-source'
import { CreationJob } from '../job-step'
import { CreationProfile } from '../profile-step'
import { useCreationFlow } from '@/modules/resume/creation/hooks/use-creation-flow'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import type {
  CreationStep,
  CreationEntry,
  OnResumeCreated,
} from '@/modules/resume/creation/types'

const ImportPreview = createDeferredComponent(
  () => import('../import-preview'),
  '导入结果',
)

const TemplatePicker = createDeferredComponent(
  () => import('../template-picker'),
  '模板列表',
  <CatalogSkeleton className='h-full content-start overflow-hidden p-1' />,
  { wrapFallback: false },
)

interface CreationContentProps {
  entry: CreationEntry
  hasResumes: boolean
  isOpen: boolean
  setIsOpen: (open: boolean) => void
  online?: boolean
  onCreated?: OnResumeCreated
  creating: boolean
  setCreating: Dispatch<SetStateAction<boolean>>
  panelHostRef: RefObject<HTMLDivElement | null>
  cancelReadRef: RefObject<(() => void) | null>
  measureRef: (element: HTMLDivElement | null) => void
  refreshBounds: () => void
}

export default function CreationContent({
  isOpen,
  entry,
  hasResumes,
  setIsOpen,
  online,
  onCreated,
  creating,
  setCreating,
  panelHostRef,
  cancelReadRef,
  measureRef,
  refreshBounds,
}: CreationContentProps) {
  const user = useUserStore((state) => state.currentUser)
  const isOnline = Boolean(user) && (online ?? true)
  const detailsFormId = useId()
  const [detailsForm, setDetailsForm] = useState<HTMLFormElement | null>(null)
  const step = useCreationDraftStore((state) => state.step)
  const setStep = useCreationDraftStore((state) => state.setStep)
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const draft = useCreationDraftStore((state) => state.draft)
  const loadedScope = useCreationDraftStore((state) => state.scope)
  const ready = useCreationDraftStore((state) => state.ready)
  const loadError = useCreationDraftStore((state) => state.loadError)
  const saveError = useCreationDraftStore((state) => state.saveError)

  const flow = useCreationFlow({
    open: isOpen,
    entry,
    online: isOnline,
    onCreated,
    onClose: () => setIsOpen(false),
    creating,
    setCreating,
  })

  const loadOptions = useResumeListStore((state) => state.loadLibraryOptions)

  const auxiliaryRevision = useResumeListStore(
    (state) => state.libraryAuxiliaryRevision,
  )

  useEffect(() => {
    if (isOpen && step === 'job') loadOptions()
  }, [isOpen, step, user?.id, loadOptions, auxiliaryRevision])

  useLayoutEffect(() => {
    cancelReadRef.current = flow.cancelRead

    return () => {
      cancelReadRef.current = null
    }
  }, [cancelReadRef, flow.cancelRead])

  const title =
    step === 'review'
      ? '导入结果'
      : step === 'template'
        ? '选择模板'
        : step === 'details'
          ? '简历信息'
          : step === 'import'
            ? '导入旧简历'
            : step === 'profile'
              ? '选择示例'
              : step === 'job'
                ? '选择要改写的简历'
                : '创建简历'

  const draftReady = ready && loadedScope === flow.scope
  const draftLoadError = loadedScope === flow.scope ? loadError : null
  const busy = flow.creating || flow.reading
  const templateWorkspace = step === 'template' || step === 'details'

  function go(next: CreationStep) {
    panelHostRef.current?.focus()
    flow.clearError()
    setStep(next)
  }

  return (
    <AnimatePresence initial={false} mode='wait'>
      <CreationStepPanel
        key={
          draftReady
            ? templateWorkspace
              ? 'template-workspace'
              : step
            : draftLoadError
              ? 'load-error'
              : 'loading'
        }
        loading={!draftReady && !draftLoadError}
        measureRef={measureRef}
        refreshBounds={refreshBounds}
        className={cn(
          'relative flex max-h-[90dvh] w-[min(600px,calc(100vw-2rem))] flex-col gap-4 p-5',
          draftReady &&
            (step === 'review' || templateWorkspace) &&
            'h-[min(88dvh,48rem)] w-[min(960px,calc(100vw-2rem))]',
        )}
      >
        <div className='flex shrink-0 items-center gap-2 pr-8'>
          {draftReady && (step === 'import' || step === 'job') && (
            <Button
              type='button'
              size='icon-sm'
              variant='ghost'
              className='-my-1 -ml-1.5'
              aria-label='返回'
              disabled={busy}
              onClick={() => go('choose')}
            >
              <ArrowLeft aria-hidden />
            </Button>
          )}
          <h2
            ref={(node) => {
              headingRef.current = node

              if (node && isOpen) {
                const focused = document.activeElement

                if (
                  focused === panelHostRef.current ||
                  !node.closest('[role=dialog]')?.contains(focused)
                )
                  node.focus()
              }
            }}
            tabIndex={-1}
            className='font-heading text-lg leading-none font-medium outline-none'
          >
            {title}
          </h2>
          <p className='sr-only'>
            {step === 'review'
              ? '查看简历，选择模板或按需修改。'
              : step === 'template'
                ? '选择简历排版。'
                : step === 'details'
                  ? '填写简历名称和描述后创建，两项都可以留空。'
                  : '选择创建简历的方式。'}
          </p>
        </div>
        {draftLoadError ? (
          <div role='alert' className='text-sm text-destructive'>
            {draftLoadError}
            <Button variant='link' size='sm' onClick={flow.loadDraft}>
              重新读取草稿
            </Button>
          </div>
        ) : !draftReady ? (
          <CreationChoicesSkeleton hasResumes={hasResumes} />
        ) : (
          <>
            <div
              data-creation-scroll
              className={cn(
                'relative min-h-0 flex-1 overscroll-y-contain',
                templateWorkspace
                  ? 'overflow-visible'
                  : step === 'import'
                    ? 'flex flex-col'
                    : 'overflow-y-auto p-1 -m-1',
              )}
            >
              {step === 'choose' && (
                <CreationChoices
                  go={go}
                  headingRef={headingRef}
                  hasResumes={hasResumes}
                  onBlank={() => {
                    panelHostRef.current?.focus()
                    flow.clearError()
                    flow.prepareProfile('blank')
                  }}
                />
              )}
              {step === 'profile' && <CreationProfile />}
              {step === 'import' && (
                <ImportSource
                  online={isOnline}
                  onImport={flow.importSource}
                  onCancel={flow.cancelRead}
                  stage={flow.importStage}
                />
              )}
              {step === 'review' && <ImportPreview />}
              {templateWorkspace && (
                <TemplatePicker
                  formId={detailsFormId}
                  formRef={setDetailsForm}
                  busy={busy}
                  onCreate={() => flow.create()}
                />
              )}
              {step === 'job' && (
                <CreationJob onClose={() => setIsOpen(false)} />
              )}
            </div>
            {(flow.error || saveError) && (
              <div role='alert' className='shrink-0 text-sm text-destructive'>
                {flow.error || saveError}
                {flow.recovery && (
                  <Button variant='link' size='sm' asChild>
                    <Link
                      to={flow.recovery.path}
                      onClick={() => setIsOpen(false)}
                    >
                      {flow.recovery.label}
                    </Link>
                  </Button>
                )}
                {saveError && (
                  <Button
                    variant='link'
                    size='sm'
                    onClick={() =>
                      useCreationDraftStore
                        .getState()
                        .persist()
                        .catch(backgroundFailure.save)
                    }
                  >
                    重试保存草稿
                  </Button>
                )}
              </div>
            )}
            {draft.creation && !flow.creating && (
              <CreationRecovery
                key={draft.creation.operationId}
                progress={draft.creation.progress}
                showStatus={!flow.error && !saveError}
                onEnd={() => flow.endOperation(draft.creation!.operationId)}
              />
            )}
            <CreationFooter
              step={step}
              go={go}
              headingRef={headingRef}
              flow={flow}
              detailsFormId={detailsFormId}
              detailsFormReady={Boolean(detailsForm)}
              isOnline={isOnline}
            />
          </>
        )}
      </CreationStepPanel>
    </AnimatePresence>
  )
}
