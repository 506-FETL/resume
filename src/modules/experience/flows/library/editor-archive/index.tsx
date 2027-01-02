import type { Editor } from '@tiptap/react'
import { BookmarkPlus } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button as ToolbarButton } from '@/components/rich-text/ui-primitive/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import { persistExperienceUpload } from '@/modules/experience/flows/upload/persist'
import { DURATION, EASE } from '@/lib/motion'
import { invalidateExperience } from '@/modules/experience/store'
import { accountIdentity } from '@/modules/identity/store/account'
import { experienceError } from '../utils'

interface EditorArchiveProps {
  editor: Editor
  fieldLabel: string
}

export function EditorArchive({ editor, fieldLabel }: EditorArchiveProps) {
  const [open, setOpen] = useState(false)

  const [draft, setDraft] = useState<{
    operationId?: string
    name: string
    text: string
    fieldLabel: string
  } | null>(null)

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<{ title: string; message: string } | null>(
    null,
  )

  const nameId = useId()
  const reduced = useReducedMotion()
  const navigate = useNavigate()

  function changeOpen(next: boolean) {
    if (saving) return
    if (next) {
      if (!accountIdentity.getState().userId) {
        toast.error('请先登录后使用职业档案。')

        return
      }

      const text = editor.getText({ blockSeparator: '\n' }).trim()

      if (!text) {
        toast.info('请先填写当前字段的内容。')

        return
      }
      if (draft?.text !== text || draft.fieldLabel !== fieldLabel) {
        setDraft({
          fieldLabel,
          name: fieldLabel.slice(0, 160),
          text,
        })

        setError(null)
      }
    }

    setOpen(next)
  }

  async function save() {
    if (!draft?.name.trim() || saving) return

    setSaving(true)
    setError(null)

    const operationId = draft.operationId ?? crypto.randomUUID()

    try {
      const result = await persistExperienceUpload({
        operationId,
        target: 'create',
        name: draft.name.trim(),
        text: draft.text,
      })

      setOpen(false)
      setDraft(null)
      invalidateExperience(result.source.id)

      toast.success('已存入职业档案', {
        action: {
          label: '查看',
          onClick: () =>
            navigate(
              `/experience?sourceId=${result.source.id}&versionId=${result.versionId}`,
            ),
        },
      })
    } catch (cause) {
      const unconfirmed =
        cause instanceof ExperienceSourceError && cause.outcome === 'unknown'

      if (unconfirmed) setDraft({ ...draft, operationId })

      const title = unconfirmed ? '保存结果尚未确认' : '未能存入职业档案'

      setError({ title, message: experienceError(cause) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <ToolbarButton
          type='button'
          data-style='ghost'
          className='shrink-0 whitespace-nowrap'
          onKeyDownCapture={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return

            // Toolbar 会截获 Enter，直接聚焦此入口时需先交给按钮处理。
            event.preventDefault()
            event.stopPropagation()
            event.currentTarget.click()
          }}
        >
          <BookmarkPlus className='tiptap-button-icon' aria-hidden />
          <span className='tiptap-button-text'>存入职业档案</span>
        </ToolbarButton>
      </DialogTrigger>
      <DialogContent className='flex max-h-[85dvh] flex-col gap-5 sm:max-w-lg'>
        <DialogHeader className='pr-6'>
          <DialogTitle>存入职业档案</DialogTitle>
          <DialogDescription className='sr-only'>
            保存“{draft?.fieldLabel ?? fieldLabel}”的全部文字。
          </DialogDescription>
        </DialogHeader>
        <form
          className='flex min-h-0 flex-col gap-5'
          onSubmit={(event) => {
            event.preventDefault()

            save()
          }}
        >
          <div className='min-h-0 space-y-4 overflow-y-auto'>
            <div className='space-y-2'>
              <Label htmlFor={nameId}>资料名称</Label>
              <Input
                id={nameId}
                autoComplete='off'
                required
                maxLength={160}
                value={draft?.name ?? ''}
                disabled={saving}
                onChange={(event) => {
                  if (draft) setDraft({ ...draft, name: event.target.value })

                  setError(null)
                }}
              />
            </div>
            <section aria-label='本次保存内容' className='space-y-2'>
              <div className='flex items-center justify-between gap-3 text-xs text-muted-foreground'>
                <span>{draft?.fieldLabel ?? fieldLabel} · 全文</span>
                <span>{draft?.text.length ?? 0} 字符</span>
              </div>
              <p className='max-h-48 overflow-y-auto rounded-md bg-muted/40 p-3 text-sm leading-relaxed wrap-break-word whitespace-pre-wrap'>
                {draft?.text}
              </p>
            </section>
            <AnimatePresence initial={false}>
              {error && (
                <motion.div
                  key='archive-error'
                  initial={{
                    opacity: 0,
                    transform: reduced ? 'none' : 'translateY(8px)',
                  }}
                  animate={{
                    opacity: 1,
                    transform: reduced ? 'none' : 'translateY(0)',
                  }}
                  exit={{
                    opacity: 0,
                    transform: reduced ? 'none' : 'translateY(4px)',
                    transition: {
                      duration: reduced ? 0 : DURATION.fast,
                      ease: EASE.in,
                    },
                  }}
                  transition={{
                    duration: reduced ? 0 : DURATION.base,
                    ease: EASE.out,
                  }}
                >
                  <Alert variant='destructive'>
                    <AlertTitle>{error.title}</AlertTitle>
                    <AlertDescription>{error.message}</AlertDescription>
                  </Alert>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <DialogFooter className='shrink-0'>
            <Button
              type='submit'
              disabled={saving || !draft?.name.trim()}
              aria-busy={saving}
            >
              {saving && <Spinner />}
              {saving ? '正在保存' : error ? '重试保存' : '保存'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
