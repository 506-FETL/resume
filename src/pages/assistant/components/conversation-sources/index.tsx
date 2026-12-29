import type {
  ExperienceSourceReference,
  ExperienceSourceRelation,
} from '@/modules/experience/contracts/types'
import { Archive, ChevronDown, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { ExperienceSourcePicker } from '@/modules/experience/flows/library'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  getExperienceRelations,
  setExperienceRelations,
} from '@/modules/experience/adapters/remote/api'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { getErrorMessage } from '@/utils/error'
import useUserStore from '@/store/user'
import { useSourceScope } from '../../hooks/composer/use-source-scope'
import { loadLibraryScope } from '../../store/source-scope'
import useAssistantStore from '../../store'

function useLinkedSources(
  open: boolean,
  { conversationId, resumeId, scopeKey }: ReturnType<typeof useSourceScope>,
) {
  const [attempt, setAttempt] = useState(0)

  const [view, setView] = useState<{
    key: string
    links?: {
      conversation: ExperienceSourceRelation[]
      resume: ExperienceSourceRelation[]
    }
    error?: string
  }>()

  // 发送可检索的目录和用户明确添加的关联有不同的范围和版本。
  useEffect(() => {
    if (!open) {
      setView(undefined)

      return
    }

    const controller = new AbortController()
    const { signal } = controller

    setView({ key: scopeKey })

    Promise.all([
      conversationId
        ? getExperienceRelations({
            target: 'conversation',
            targetId: conversationId,
            signal,
          })
        : [],
      resumeId && !isOfflineResumeId(resumeId)
        ? getExperienceRelations({
            target: 'resume',
            targetId: resumeId,
            signal,
          })
        : [],
    ]).then(
      ([conversation, resume]) => {
        if (!signal.aborted)
          setView({ key: scopeKey, links: { conversation, resume } })
      },
      (cause) => {
        if (!signal.aborted)
          setView({ key: scopeKey, error: getErrorMessage(cause) })
      },
    )

    return () => controller.abort()
  }, [open, conversationId, resumeId, scopeKey, attempt])

  return {
    links: view?.key === scopeKey ? view.links : undefined,
    error: view?.key === scopeKey ? view.error : undefined,
    retry: () => setAttempt((count) => count + 1),
  }
}

export default function ConversationSources({
  inline = false,
}: {
  inline?: boolean
}) {
  const librarySources = useAssistantStore(
    (state) => state.composerLibrarySources,
  )

  const ownerId = useUserStore((state) => state.currentUser?.id)
  const scope = useSourceScope()
  const [open, setOpen] = useState(false)
  const { links, error, retry } = useLinkedSources(open && !!ownerId, scope)
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const reduced = useReducedMotion()

  const remove = async (
    target: 'conversation' | 'resume',
    source: ExperienceSourceReference,
  ) => {
    const targetId =
      target === 'conversation' ? scope.conversationId : scope.resumeId

    if (!targetId || saving) return

    const generation = useExperienceSourcesStore.getState().generation

    const current = () =>
      useExperienceSourcesStore.getState().generation === generation

    setSaving(`${target}:${source.sourceId}`)

    try {
      await setExperienceRelations({
        target,
        targetId,
        changes: [
          {
            sourceId: source.sourceId,
            expectedVersionId: source.versionId,
            versionId: null,
          },
        ],
      })
    } catch (cause) {
      if (current())
        toast.error('移除失败', { description: getErrorMessage(cause) })
    } finally {
      if (current())
        useAssistantStore.setState((state) => ({
          sourceScopeRevision: state.sourceScopeRevision + 1,
        }))

      setSaving(null)
    }
  }

  const body = (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-xs text-muted-foreground'>
          选用的资料会在下一次发送时生效。
        </p>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          onClick={() => {
            setOpen(false)
            setPicking(true)
          }}
        >
          <Plus />
          添加
        </Button>
      </div>
      {!links && !error && (
        <div role='status' aria-label='正在读取资料关联' className='space-y-2'>
          <Skeleton className='h-5 w-4/5' />
          <Skeleton className='h-5 w-3/5' />
        </div>
      )}
      {(error || scope.error) && (
        <div role='alert' className='space-y-2'>
          <p className='text-sm text-destructive'>{error ?? scope.error}</p>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={error ? retry : scope.retry}
          >
            重新加载
          </Button>
        </div>
      )}
      {links && (
        <div className='max-h-48 space-y-3 overflow-y-auto'>
          {(['conversation', 'resume'] as const).map(
            (target) =>
              links[target].length > 0 && (
                <div key={target} className='space-y-1'>
                  <p className='text-xs text-muted-foreground'>
                    {target === 'conversation' ? '本对话选用' : '来自关联简历'}
                  </p>
                  {links[target].map((source) => (
                    <div
                      key={source.sourceId}
                      className='flex min-w-0 items-center gap-1'
                    >
                      <Button
                        type='button'
                        variant='ghost'
                        size='sm'
                        className='min-w-0 flex-1 justify-start'
                        onClick={() => {
                          setOpen(false)

                          useAssistantStore
                            .getState()
                            .openSourceViewer(source, anchorRef.current)
                        }}
                      >
                        <span className='truncate'>{source.name}</span>
                      </Button>
                      <Button
                        type='button'
                        size='icon-xs'
                        variant='ghost'
                        disabled={Boolean(saving)}
                        aria-label={`${target === 'conversation' ? '从本对话移除' : '取消简历关联'}${source.name}`}
                        onClick={() => remove(target, source)}
                      >
                        {saving === `${target}:${source.sourceId}` ? (
                          <Spinner />
                        ) : (
                          <X />
                        )}
                      </Button>
                    </div>
                  ))}
                </div>
              ),
          )}
          {!links.conversation.length && !links.resume.length && (
            <p className='py-2 text-sm text-muted-foreground'>
              还没有关联资料。
            </p>
          )}
        </div>
      )}
      {links && links.resume.length > 0 && (
        <p className='text-xs text-muted-foreground'>
          取消简历关联也会影响使用该简历的其他对话。
        </p>
      )}
      <div className='space-y-2'>
        <Button
          type='button'
          size='sm'
          variant={librarySources ? 'secondary' : 'outline'}
          disabled={Boolean(saving)}
          className='h-auto min-h-8 max-w-full whitespace-normal text-left'
          onClick={async () => {
            if (librarySources) {
              useAssistantStore.setState({ composerLibrarySources: null })

              return
            }

            setSaving('library')

            try {
              const sources = await loadLibraryScope()

              if (useUserStore.getState().currentUser?.id === ownerId)
                useAssistantStore.setState({ composerLibrarySources: sources })
            } catch (cause) {
              toast.error('资料库范围读取失败', {
                description: getErrorMessage(cause),
              })
            } finally {
              setSaving(null)
            }
          }}
        >
          {saving === 'library' && <Spinner />}
          {librarySources
            ? `本轮已选全部资料 · ${librarySources.length}，点击取消`
            : '本轮查找全部职业档案'}
        </Button>
        {librarySources && (
          <p className='text-xs text-muted-foreground'>
            仅用于下一条消息，不改变本对话已选资料。
          </p>
        )}
      </div>
    </div>
  )

  const label = `本对话资料 · ${scope.sources ? scope.sources.length : scope.error ? '读取失败' : '读取中'}`

  return (
    <>
      {inline ? (
        <Collapsible
          open={open}
          onOpenChange={setOpen}
          className='mb-2 min-w-0'
        >
          <CollapsibleTrigger asChild>
            <Button
              type='button'
              ref={anchorRef}
              variant='ghost'
              size='sm'
              className='max-w-full gap-1 px-0 text-xs text-muted-foreground'
            >
              <Archive className='size-3.5' />
              {label}
              <ChevronDown className='size-3.5' />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent
            className='overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down'
            style={reduced ? { animationDuration: '0s' } : undefined}
          >
            <div className='pb-2'>{body}</div>
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type='button'
              ref={anchorRef}
              variant='ghost'
              size='icon-sm'
              aria-label='本对话使用的职业档案'
            >
              <Archive />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align='end'
            className='w-[min(24rem,calc(100vw-2rem))]'
            style={reduced ? { animationDuration: '0s' } : undefined}
            onCloseAutoFocus={(event) => {
              if (useAssistantStore.getState().sourceViewer?.open)
                event.preventDefault()
            }}
          >
            {body}
          </PopoverContent>
        </Popover>
      )}
      <ExperienceSourcePicker
        open={picking}
        onOpenChange={setPicking}
        anchorRef={anchorRef}
        onSelect={(references: ExperienceSourceReference[]) => {
          useAssistantStore.getState().addComposerReferences(
            references.map((source) => ({
              type: 'reference',
              kind: 'experience',
              id: source.sourceId,
              versionId: source.versionId,
              label: source.name,
            })),
          )

          setPicking(false)

          requestAnimationFrame(() =>
            document
              .querySelector<HTMLTextAreaElement>('[data-composer] textarea')
              ?.focus({ preventScroll: true }),
          )
        }}
      />
    </>
  )
}
