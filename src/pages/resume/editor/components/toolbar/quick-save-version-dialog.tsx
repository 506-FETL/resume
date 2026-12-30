import { flushRichTextMirror } from '@/modules/resume/application/document/rich-text-session'
import { Spinner } from '@/components/ui/spinner'
import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createNextResumeVersion } from '@/modules/resume/adapters/history/commands'
import useResumeStore from '@/modules/resume/store/form'

interface QuickSaveVersionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  resumeId: string
}

export function QuickSaveVersionDialog({
  open,
  onOpenChange,
  resumeId,
}: QuickSaveVersionDialogProps) {
  const [versionName, setVersionName] = useState('')
  const [saving, setSaving] = useState(false)
  const isMountedRef = useRef(true)
  const savingRef = useRef(false)
  const requestRef = useRef<{ name: string; id: string } | null>(null)

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && savingRef.current) return
    if (!nextOpen) {
      requestRef.current = null
      setVersionName('')
    }

    onOpenChange(nextOpen)
  }

  const notifyIfMounted = (notify: () => void) => {
    if (isMountedRef.current) notify()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (savingRef.current) return

    savingRef.current = true
    setSaving(true)

    let completed = false

    try {
      const normalizedVersionName = versionName.trim()

      flushRichTextMirror()

      const resumeState = useResumeStore.getState()

      if (resumeState.pendingChanges) {
        await resumeState.manualSync()

        const synced = useResumeStore.getState()

        if (synced.pendingChanges || synced.syncError)
          throw new Error(synced.syncError ?? '简历尚未同步，无法创建新版本')
      }

      const current = useResumeStore.getState()

      if (
        current.currentResumeId !== resumeId ||
        current.pendingChanges ||
        current.syncError
      )
        throw new Error('当前简历已变化或尚未同步，请确认后再保存')

      if (requestRef.current?.name !== normalizedVersionName)
        requestRef.current = {
          name: normalizedVersionName,
          id: crypto.randomUUID(),
        }

      const { replayed } = await createNextResumeVersion(
        resumeId,
        normalizedVersionName || null,
        requestRef.current.id,
      )

      requestRef.current = null

      if (useResumeStore.getState().currentResumeId !== resumeId) return

      window.dispatchEvent(
        new CustomEvent('resume-active-version-created', {
          detail: { resumeId },
        }),
      )

      notifyIfMounted(() =>
        toast.success(
          replayed ? '此前已保存该版本，请核对历史记录' : '新版本已创建',
        ),
      )

      completed = true
    } catch (error) {
      notifyIfMounted(() =>
        toast.error(error instanceof Error ? error.message : '保存版本失败'),
      )
    } finally {
      savingRef.current = false

      if (isMountedRef.current) {
        setSaving(false)

        if (completed) {
          setVersionName('')
          onOpenChange(false)
        }
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className='max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md'
        showCloseButton={!saving}
      >
        <DialogHeader>
          <DialogTitle>快速保存版本</DialogTitle>
          <DialogDescription className='sr-only'>
            保存当前简历版本。
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className='grid gap-2 py-4'>
            <Label htmlFor='quick-save-version-name'>版本名称（可选）</Label>
            <Input
              id='quick-save-version-name'
              value={versionName}
              onChange={(event) => setVersionName(event.target.value)}
              placeholder='例如：项目优化版、字节投递版'
              maxLength={60}
              autoFocus
              disabled={saving}
            />
          </div>
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              onClick={() => handleOpenChange(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button type='submit' disabled={saving}>
              {saving && <Spinner data-icon='inline-start' />}
              {saving ? '保存中...' : '保存版本'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
