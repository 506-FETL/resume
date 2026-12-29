import { FileText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ResponsiveDialog,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
} from '@/components/ui/responsive-dialog'
import {
  getExperienceRelations,
  setExperienceRelations,
} from '@/modules/experience/adapters/remote/api'
import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import { useResumeOptions } from './use-resume-options'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { experienceError } from '../library/utils'

export function ExperienceResumeRelations({
  open,
  returnFocusTo,
  onOpenChange,
  reference,
}: {
  open: boolean
  returnFocusTo?: HTMLElement | null
  onOpenChange: (open: boolean) => void
  reference: ExperienceSourceReference
}) {
  const [targetId, setTargetId] = useState('')

  const [references, setReferences] = useState<
    ExperienceSourceReference[] | null
  >(null)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const ownerId = useExperienceSourcesStore((state) => state.ownerId)

  const {
    options,
    hasMore,
    loading,
    error: optionsError,
    loadMore,
    retry,
  } = useResumeOptions(open, ownerId)

  const requestRef = useRef<AbortController | null>(null)

  const linked = references?.find(
    (item) => item.sourceId === reference.sourceId,
  )

  useEffect(() => {
    if (!open || !targetId || !ownerId) return

    const request = new AbortController()

    requestRef.current = request
    setReferences(null)
    setError(null)
    setSaving(false)

    getExperienceRelations({
      target: 'resume',
      targetId,
      signal: request.signal,
    })
      .then((next) => {
        if (!request.signal.aborted) setReferences(next)
      })
      .catch((cause) => {
        if (!request.signal.aborted) setError(experienceError(cause))
      })

    return () => {
      request.abort()
    }
  }, [targetId, open, attempt, ownerId])

  async function toggleRelation() {
    const signal = requestRef.current?.signal

    if (!references || saving || !signal || signal.aborted) return

    setSaving(true)
    setError(null)

    try {
      const next = await setExperienceRelations({
        target: 'resume',
        targetId,
        changes: [
          {
            sourceId: reference.sourceId,
            expectedVersionId: linked?.versionId ?? null,
            versionId: linked ? null : reference.versionId,
          },
        ],
        signal,
      })

      if (!signal.aborted) setReferences(next)
    } catch (cause) {
      if (!signal.aborted) setError(experienceError(cause))
    } finally {
      if (!signal.aborted) setSaving(false)
    }
  }

  return (
    <ResponsiveDialog
      returnFocusTo={returnFocusTo}
      open={open}
      onOpenChange={onOpenChange}
    >
      <ResponsiveDialogHeader className='px-6 pt-6'>
        <ResponsiveDialogTitle>关联到简历</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>
          从这份简历开启的新对话可使用这些资料。其他协作者不会获得你的私密资料。
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <div className='space-y-3 px-6 py-4'>
        <Select
          value={targetId}
          onValueChange={(id) => {
            setReferences(null)
            setTargetId(id)
          }}
          disabled={!options.length || saving}
        >
          <SelectTrigger
            leadingIcon={<FileText />}
            className='w-full'
            aria-label='选择关联简历'
            aria-busy={loading && !options.length}
          >
            {loading && !options.length ? (
              <Skeleton className='h-4 w-28' />
            ) : (
              <SelectValue placeholder='选择一份云端简历' />
            )}
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.resume_id} value={option.resume_id}>
                {option.display_name || '未命名简历'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {optionsError ? (
          <div role='alert' className='flex items-center gap-2 text-sm'>
            {optionsError}
            <Button variant='outline' size='sm' onClick={retry}>
              重试读取简历
            </Button>
          </div>
        ) : (
          hasMore && (
            <Button
              variant='outline'
              size='sm'
              disabled={loading || saving}
              onClick={loadMore}
            >
              {loading ? '正在读取简历' : '加载更多简历'}
            </Button>
          )
        )}
        {!loading && !options.length && !optionsError && (
          <p className='text-sm text-muted-foreground'>
            还没有云端简历，请先在「我的简历」中创建。
          </p>
        )}
        {targetId && !references && !error && (
          <LoadingRegion
            label='正在读取关联状态'
            className='flex h-5 items-center'
          >
            <Skeleton className='h-3 w-48 max-w-full' />
          </LoadingRegion>
        )}
        {references && (
          <p className='text-sm text-muted-foreground'>
            {linked
              ? '这份资料已关联到所选简历。'
              : '这份资料尚未关联到所选简历。'}
          </p>
        )}
        {error && (
          <div role='alert' className='space-y-2 text-sm text-destructive'>
            <p>{error}</p>
            <Button
              variant='outline'
              size='sm'
              onClick={() => setAttempt((value) => value + 1)}
            >
              重试读取
            </Button>
          </div>
        )}
      </div>
      <ResponsiveDialogFooter>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          完成
        </Button>
        <Button
          disabled={!references || saving || !!error}
          onClick={() => {
            toggleRelation()
          }}
        >
          {saving && <Spinner />}
          {linked ? '取消关联' : '关联这份资料'}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  )
}
