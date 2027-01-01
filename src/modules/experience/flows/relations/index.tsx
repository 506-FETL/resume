import { useMutation, useQuery } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { useState } from 'react'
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
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  getExperienceRelations,
  setExperienceRelations,
} from '@/modules/experience/adapters/remote/api'
import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import { useResumeOptions } from './use-resume-options'
import useUserStore from '@/modules/identity/store'
import { sourceKey } from '@/modules/experience/store/pages'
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
  const [selection, setSelection] = useState('')
  const ownerId = useUserStore((state) => state.currentUser?.id ?? null)

  const {
    options,
    hasMore,
    loading,
    error: optionsError,
    loadMore,
    retry,
  } = useResumeOptions(open, ownerId)

  const targetId =
    open && options.some((row) => row.resume_id === selection) ? selection : ''

  const queryKey = [...sourceKey(ownerId), 'relations', targetId]

  const relations = useQuery(
    {
      queryKey,
      enabled: !!ownerId && !!targetId,
      staleTime: 0,
      queryFn: ({ signal }) =>
        getExperienceRelations({ target: 'resume', targetId, signal }),
    },
    client,
  )

  const references = relations.data

  const linked = references?.some(
    (item) => item.sourceId === reference.sourceId,
  )

  const change = useMutation(
    {
      mutationKey: queryKey,
      networkMode: 'always',
      mutationFn: () =>
        setExperienceRelations({
          target: 'resume',
          targetId,
          changes: [
            {
              sourceId: reference.sourceId,
              versionId: linked ? null : reference.versionId,
            },
          ],
        }),
      onSuccess: (next) => client.setQueryData(queryKey, next),
    },
    client,
  )

  const saving = change.isPending
  const error = relations.error ?? change.error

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
          onValueChange={setSelection}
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
            <p>{experienceError(error)}</p>
            <Button
              variant='outline'
              size='sm'
              onClick={() => {
                change.reset()
                relations.refetch()
              }}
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
          disabled={!references || relations.isFetching || saving || !!error}
          onClick={() => change.mutate()}
        >
          {saving && <Spinner />}
          {linked ? '取消关联' : '关联这份资料'}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  )
}
