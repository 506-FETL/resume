import { useEffect, useRef, useState } from 'react'
import { useIsPresent } from 'motion/react'
import {
  Download,
  Link2,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DeferredExperienceUploadDialog as ExperienceUploadDialog } from '@/modules/experience/flows/upload/deferred-dialog'
import { deferDialog } from '@/components/deferred-dialog'
import { experienceError } from '@/modules/experience/flows/library/utils'
import type {
  ExperienceSourceReadResult,
  ExperienceSourceReference,
  ExperienceSource,
} from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { useExperiencePageStore } from '../../../store'
import { RenameSourceDialog } from '../rename-dialog'
import { DeleteSourceDialog } from '../delete-dialog'
import { CopySourceButton } from '../copy-source-button'

const RelationsDialog = deferDialog(
  () => import('@/modules/experience/flows/relations'),
  '关联到简历',
  'ExperienceResumeRelations',
)

export function SourceActions({
  sourceId,
  source,
  detail,
  versionReady,
  reference,
  onRenamed,
}: {
  sourceId: string
  source: ExperienceSource
  detail: ExperienceSourceReadResult
  versionReady: boolean
  reference: ExperienceSourceReference
  onRenamed: (source: ExperienceSource) => void
}) {
  const [renameOpen, setRenameOpen] = useState(false)

  const [deletion, setDeletion] = useState<{
    id: string
    revision: string
  } | null>(null)

  const deleteOpen = deletion?.id === sourceId
  const [updateOpen, setUpdateOpen] = useState(false)
  const [relationOpen, setRelationOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const lifecycleRef = useRef({ mounted: false, selectionGeneration: 0 })
  const uploadSelectionRef = useRef<number | null>(null)
  const pendingDialogRef = useRef<(() => void) | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const present = useIsPresent()

  useEffect(() => {
    const lifecycle = lifecycleRef.current

    lifecycle.mounted = true

    const unsubscribe = useExperiencePageStore.subscribe((state, previous) => {
      if (
        state.sourceId !== previous.sourceId ||
        state.versionId !== previous.versionId ||
        state.blockId !== previous.blockId ||
        state.navigationGeneration !== previous.navigationGeneration
      )
        lifecycle.selectionGeneration++
    })

    return () => {
      lifecycle.mounted = false
      unsubscribe()
    }
  }, [])

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError(null)

    try {
      await action()
    } catch (cause) {
      setError(experienceError(cause))
    } finally {
      setBusy(false)
    }
  }

  function requestDialog(action: () => void) {
    pendingDialogRef.current = action
  }

  async function download() {
    const generation = useExperienceSourcesStore.getState().generation

    const blob = await useExperienceSourcesStore
      .getState()
      .original(sourceId, detail.version.id)

    if (generation !== useExperienceSourcesStore.getState().generation) return

    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')

    anchor.href = url
    anchor.download = detail.version.fileName ?? source.name
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <div className='flex shrink-0 items-center gap-0.5 @min-[620px]/workspace:gap-2'>
        {versionReady &&
          (detail.version.fileName || detail.version.blockCount > 0) && (
            <Button
              title='用于 AI 助手'
              className='@max-[620px]/workspace:size-9'
              disabled={source.status !== 'ready'}
              onClick={() => {
                navigate('/assistant', {
                  state: { experienceReferences: [reference] },
                })
              }}
            >
              <Sparkles />
              <span className='@max-[620px]/workspace:sr-only'>
                用于 AI 助手
              </span>
            </Button>
          )}
        {versionReady && detail.version.fileName && (
          <Button
            variant='outline'
            title='下载原件'
            className='@max-[620px]/workspace:size-9 @max-[620px]/workspace:border-transparent @max-[620px]/workspace:shadow-none'
            disabled={busy}
            onClick={() => perform(download)}
          >
            {busy && !renameOpen && !deleteOpen ? <Spinner /> : <Download />}
            <span className='@max-[620px]/workspace:sr-only'>下载原件</span>
          </Button>
        )}
        {versionReady && !detail.version.fileName && (
          <CopySourceButton sourceId={sourceId} versionId={detail.version.id} />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={menuRef}
              size='icon'
              variant='ghost'
              aria-label='更多资料操作'
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align='end'
            className='min-w-40'
            onCloseAutoFocus={(event) => {
              if (!pendingDialogRef.current) return

              event.preventDefault()
              menuRef.current?.focus()

              const action = pendingDialogRef.current

              pendingDialogRef.current = null
              requestAnimationFrame(action)
            }}
          >
            <DropdownMenuItem
              disabled={!versionReady}
              onSelect={() =>
                requestDialog(() => {
                  setError(null)
                  setRenameOpen(true)
                })
              }
            >
              <Pencil />
              重命名
            </DropdownMenuItem>
            <DropdownMenuItem
              onPointerEnter={ExperienceUploadDialog.preload}
              onFocus={ExperienceUploadDialog.preload}
              onSelect={() =>
                requestDialog(() => {
                  uploadSelectionRef.current =
                    lifecycleRef.current.selectionGeneration

                  setUpdateOpen(true)
                })
              }
            >
              <Upload />
              上传新版本
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!versionReady}
              onSelect={() => requestDialog(() => setRelationOpen(true))}
            >
              <Link2 />
              关联简历
            </DropdownMenuItem>
            <DropdownMenuItem
              variant='destructive'
              onSelect={() =>
                requestDialog(() => {
                  setError(null)
                  setDeletion({ id: sourceId, revision: source.updatedAt })
                })
              }
            >
              <Trash2 />
              删除资料
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {error && !renameOpen && !deleteOpen && (
        <p
          role='alert'
          className='absolute top-full z-10 max-w-full rounded-md border bg-popover p-2 text-sm text-destructive'
        >
          {error}
        </p>
      )}{' '}
      <ExperienceUploadDialog
        open={updateOpen}
        onOpenChange={setUpdateOpen}
        sourceId={sourceId}
        sourceName={source.name}
        sourceRevision={source.updatedAt}
        onComplete={(references) => {
          const reference = references.find(
            (item) => item.sourceId === sourceId,
          )

          const selection = useExperiencePageStore.getState()
          const lifecycle = lifecycleRef.current

          if (
            !reference ||
            !lifecycle.mounted ||
            !present ||
            location.pathname !== '/experience'
          )
            return
          if (
            !selection.detailOpen ||
            selection.sourceId !== sourceId ||
            uploadSelectionRef.current !== lifecycle.selectionGeneration
          )
            return

          toast.success('新版本已保存')
          useExperiencePageStore.setState({ versionId: reference.versionId })
        }}
      />
      <RelationsDialog
        open={relationOpen}
        onClose={() => setRelationOpen(false)}
      >
        {(Content, trigger) => (
          <Content
            open={relationOpen}
            onOpenChange={setRelationOpen}
            reference={reference}
            returnFocusTo={trigger}
          />
        )}
      </RelationsDialog>
      <RenameSourceDialog
        sourceId={sourceId}
        sourceName={source.name}
        open={renameOpen}
        onOpenChange={setRenameOpen}
        onRenamed={onRenamed}
        operation={{ busy, error, perform }}
      />
      <DeleteSourceDialog
        sourceId={sourceId}
        open={deleteOpen}
        revision={deletion?.revision ?? ''}
        onOpenChange={(open) => {
          if (!open) setDeletion(null)
        }}
        operation={{ busy, error, perform }}
      />
    </>
  )
}
