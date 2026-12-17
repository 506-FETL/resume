import type { TemplateSwitchPreviewState } from '@/pages/resume/editor/components/template-switch-preview'
import { Check, FileText, Scan, ZoomIn } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useEditorSnapshot } from '../../../../hooks/use-editor-snapshot'
import { useShallow } from 'zustand/react/shallow'
import { useTemplateCatalogEntry } from '@/pages/resume/editor/hooks/use-template-catalog-entry'
import { useTemplateSwitchStore } from '@/pages/resume/editor/template-switch/store'
import {
  createTemplateSwitchContentKey,
  sameTemplateBinding,
  templateSwitchReferenceDate,
} from '@/pages/resume/editor/template-switch/utils'
import TemplateSwitchGallery from '@/pages/resume/editor/components/template-switch-gallery'
import TemplateSwitchPreview from '@/pages/resume/editor/components/template-switch-preview'

export default function TemplateSwitchDialogBody() {
  const snapshot = useEditorSnapshot()!

  const state = useTemplateSwitchStore(
    useShallow(
      ({
        selectedBinding,
        conflictBinding,
        applyTemplate,
        closeDialog,
        open,
      }) => ({
        selectedBinding,
        conflictBinding,
        applyTemplate,
        closeDialog,
        open,
      }),
    ),
  )

  const binding = state.selectedBinding ?? snapshot.templateBinding
  const current = useTemplateCatalogEntry(snapshot.templateBinding?.templateId)
  const selected = useTemplateCatalogEntry(binding?.templateId)

  const viewportRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(false)

  useLayoutEffect(() => {
    viewportRef.current?.scrollTo(0, 0)
  }, [binding?.templateId, binding?.templateVersion, zoom])

  const [prepared, setPrepared] = useState<TemplateSwitchPreviewState | null>(
    null,
  )

  const referenceDate = templateSwitchReferenceDate()

  const contentKey = binding
    ? createTemplateSwitchContentKey(snapshot, binding, referenceDate)
    : ''

  const ready =
    prepared?.contentKey === contentKey &&
    prepared.document.status === 'ready' &&
    !!prepared.document.signature

  const previewError =
    prepared?.contentKey === contentKey && prepared.document.status === 'error'

  const same = sameTemplateBinding(binding, snapshot.templateBinding)

  const pageCount = ready
    ? prepared.document.signature?.pages.length
    : undefined

  const name = selected.item?.name ?? '所选模板'

  const currentName = current.item?.name ?? '当前模板'

  const apply = () => {
    if (!ready || !binding) return
    if (!state.applyTemplate({ binding, contentKey })) {
      toast.error('暂未更换模板，请等待最新预览就绪后重试')

      return
    }

    const record = useTemplateSwitchStore.getState().undoRecord

    toast.success(`已更换为${name}`, {
      description: '简历内容与外观设置已保留',
      actionButtonStyle: {
        backgroundColor: 'var(--destructive)',
        color: 'var(--background)',
      },
      action: record
        ? {
            label: '撤销',
            onClick: () => {
              if (
                useTemplateSwitchStore
                  .getState()
                  .undoTemplate(record.operationId)
              )
                toast.success('已撤销模板更换')
              else toast.info('简历状态已变化，无法撤销这次更换')
            },
          }
        : undefined,
    })
  }

  return (
    <>
      {state.conflictBinding && (
        <p
          role='status'
          className='shrink-0 border-b bg-muted/40 px-5 py-2 text-xs'
        >
          当前模板已更换为
          {currentName}
          ，已保留你的预览选择。
        </p>
      )}
      <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto_auto] min-[560px]:grid-cols-[minmax(256px,46%)_minmax(0,1fr)] min-[560px]:grid-rows-[minmax(0,1fr)_auto]'>
        <aside
          id='template-switch-gallery-panel'
          aria-label='可用简历模板'
          className='row-start-2 flex min-h-0 min-w-0 flex-col border-t min-[560px]:row-span-2 min-[560px]:row-start-1 min-[560px]:border-t-0 min-[560px]:border-r'
        >
          <TemplateSwitchGallery />
        </aside>
        <section
          id='template-switch-preview-panel'
          aria-label='当前简历真实内容预览'
          className='row-start-1 flex min-h-0 min-w-0 flex-col bg-muted/70 min-[560px]:col-start-2'
        >
          <div className='flex h-11 shrink-0 items-center gap-2 px-3 text-sm md:h-16 md:px-5 [@media(max-height:500px)]:h-12'>
            <FileText
              aria-hidden
              className='size-4 shrink-0 text-muted-foreground max-[370px]:hidden'
            />
            <span className='truncate font-medium'>{name}</span>
            <span
              role='status'
              className='shrink-0 border-l border-foreground/15 pl-2 text-xs text-muted-foreground tabular-nums'
            >
              {ready
                ? `共 ${pageCount} 页`
                : previewError
                  ? '预览暂不可用'
                  : '正在排版…'}
            </span>
            <Button
              type='button'
              size='sm'
              variant='ghost'
              className='ml-auto shrink-0 gap-1 px-2 text-xs hover:bg-background'
              disabled={!ready}
              onClick={() => setZoom(!zoom)}
            >
              {zoom ? (
                <>
                  <Scan />
                  适应整页
                </>
              ) : (
                <>
                  <ZoomIn />
                  放大预览
                </>
              )}
            </Button>
          </div>
          <div
            ref={viewportRef}
            data-testid='template-preview-viewport'
            className='min-h-0 flex-1 overflow-auto overscroll-contain px-3 pt-1 pb-3 [container-type:size] md:px-5 md:pb-5'
          >
            <div
              className={cn(
                'mx-auto w-full',
                zoom
                  ? 'max-w-[794px] min-w-[620px]'
                  : 'max-w-[calc(70.7cqh_-_2px)]',
              )}
            >
              {binding && (
                <TemplateSwitchPreview
                  snapshot={snapshot}
                  binding={binding}
                  contentKey={contentKey}
                  referenceDate={referenceDate}
                  onStateChange={setPrepared}
                />
              )}
            </div>
          </div>
        </section>
        <footer className='flex items-center justify-end gap-2 border-t bg-background px-3 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] min-[560px]:col-start-2 md:px-5 md:py-4'>
          <Button
            className='h-10 px-6 max-[560px]:flex-1'
            variant='outline'
            onClick={state.closeDialog}
          >
            取消
          </Button>
          <Button
            className='h-10 min-w-32 max-[560px]:flex-[2]'
            disabled={!state.open || !ready || same}
            onClick={apply}
          >
            {!same && <Check className='size-4' />}
            {same
              ? '当前正在使用'
              : state.conflictBinding
                ? '仍应用所选模板'
                : '应用模板'}
          </Button>
        </footer>
      </div>
    </>
  )
}
