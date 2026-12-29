import type { SourceOperation } from '../types'
import { useLayoutEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import {
  ResponsiveDialog,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
} from '@/components/ui/responsive-dialog'
import {
  ExperienceSourceError,
  type ExperienceSource,
} from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'

export function RenameSourceDialog({
  sourceId,
  sourceName,
  open,
  onOpenChange,
  operation,
  onRenamed,
}: {
  sourceId: string
  sourceName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  operation: SourceOperation
  onRenamed: (source: ExperienceSource) => void
}) {
  const [draft, setDraft] = useState<{
    sourceId: string
    original: string
    name: string
    conflictingName?: string
  }>()

  const { busy, error, perform } = operation
  const name = draft?.name ?? sourceName

  useLayoutEffect(() => {
    if (!open) setDraft(undefined)
    else
      setDraft((previous) =>
        previous?.sourceId === sourceId
          ? previous
          : { sourceId, original: sourceName, name: sourceName },
      )
  }, [open, sourceId, sourceName])

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next)
      }}
    >
      <ResponsiveDialogHeader className='px-6 pt-6'>
        <ResponsiveDialogTitle>重命名资料</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>
          更改资料库名称，保留原文与历史版本。
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <div className='space-y-3 px-6 py-4'>
        <Input
          aria-label='资料名称'
          value={name}
          maxLength={160}
          disabled={busy}
          onChange={(event) => {
            if (draft) setDraft({ ...draft, name: event.target.value })
          }}
        />
        {draft?.conflictingName && (
          <p className='wrap-anywhere text-sm'>
            资料现名为「{draft.conflictingName}」。
          </p>
        )}
        {error && (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        )}
      </div>
      <ResponsiveDialogFooter>
        <Button
          variant='outline'
          disabled={busy}
          onClick={() => onOpenChange(false)}
        >
          取消
        </Button>
        <Button
          disabled={busy || !draft || !name.trim()}
          onClick={() => {
            if (!draft) return

            perform(async () => {
              const generation = useExperienceSourcesStore.getState().generation
              const controller = new AbortController()

              const unsubscribe = useExperienceSourcesStore.subscribe(
                (state) => {
                  if (state.generation !== generation) controller.abort()
                },
              )

              try {
                const updatedSource = await useExperienceSourcesStore
                  .getState()
                  .rename(
                    sourceId,
                    name.trim().slice(0, 160),
                    draft.conflictingName ?? draft.original,
                    controller.signal,
                  )

                if (controller.signal.aborted) return

                onRenamed(updatedSource)
                onOpenChange(false)
              } catch (cause) {
                if (controller.signal.aborted) return

                if (
                  cause instanceof ExperienceSourceError &&
                  cause.code === 'source_name_conflict'
                )
                  setDraft((active) =>
                    active === draft
                      ? { ...draft, conflictingName: cause.currentName }
                      : active,
                  )

                throw cause
              } finally {
                unsubscribe()
              }
            })
          }}
        >
          {busy && <Spinner />}
          {draft?.conflictingName ? '确认改名' : '保存名称'}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  )
}
