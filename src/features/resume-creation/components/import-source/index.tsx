import { ChevronDown, ClipboardPaste, Upload } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import {
  MAX_RESUME_TEXT_LENGTH,
  RESUME_FILE_ACCEPT,
} from '@/lib/resume-import/const'
import type { ImportStage } from '@/lib/resume-import/organize'
import { cn } from '@/lib/utils'
import { useCreationDraftStore } from '../../store'

const stageLabels = {
  reading: '正在读取文件…',
  organizing: '正在本机识别…',
  online: '正在进行在线识别…',
}

export default function ImportSource({
  online,
  onImport,
  onCancel,
  stage,
}: {
  online: boolean
  onImport: (
    allowOnline: boolean,
    file?: File,
    backup?: boolean,
  ) => Promise<void>
  onCancel: () => void
  stage: ImportStage | null
}) {
  const reduceMotion = useReducedMotion()
  const backupRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [allowOnline, setAllowOnline] = useState(false)
  const [dragging, setDragging] = useState(false)
  const consentId = useId()
  const draft = useCreationDraftStore((state) => state.draft)
  const patch = useCreationDraftStore((state) => state.patch)
  const locked = Boolean(draft.creation)

  return (
    <div className='space-y-4'>
      {online && (
        <div className='space-y-1.5'>
          <Label htmlFor={consentId} className='w-fit cursor-pointer leading-5'>
            <Checkbox
              id={consentId}
              checked={allowOnline}
              disabled={locked || Boolean(stage)}
              aria-describedby={`${consentId}-note`}
              onCheckedChange={(checked) => setAllowOnline(checked === true)}
              className={
                reduceMotion
                  ? 'transition-none [&_*]:transition-none'
                  : undefined
              }
            />
            使用在线辅助识别
          </Label>
          <p
            id={`${consentId}-note`}
            className='pl-6 text-xs leading-5 text-muted-foreground'
          >
            默认仅在本机识别。开启后，会把文件中提取的文字或粘贴的内容发送给在线模型，不上传原文件，也不扣
            AI 额度。
          </p>
        </div>
      )}
      <div
        className={cn(
          'flex flex-col items-center gap-2 rounded-xl text-center transition-colors duration-(--ui-motion-fast) sm:border sm:border-dashed sm:px-5 sm:py-8',
          reduceMotion && 'transition-none',
          dragging ? 'border-primary bg-accent' : 'sm:bg-muted/20',
        )}
        onDragOver={(event) => {
          event.preventDefault()

          if (!locked) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)

          const file = event.dataTransfer.files[0]

          if (file && !locked) onImport(allowOnline, file)
        }}
      >
        <Button
          size='lg'
          className='w-full sm:w-auto'
          disabled={locked}
          onClick={() => fileRef.current?.click()}
        >
          <Upload aria-hidden />
          {stage ? '换一个文件' : '选择文件'}
        </Button>
        <p className='text-xs leading-5 text-muted-foreground'>
          <span className='hidden sm:inline'>
            {dragging ? '松开即可导入' : '也可拖入文件'} ·{' '}
          </span>
          PDF 或 DOCX，最大 10 MB
        </p>
        <input
          ref={fileRef}
          type='file'
          accept={RESUME_FILE_ACCEPT}
          hidden
          disabled={locked}
          aria-label='选择旧简历文件'
          onChange={(event) => {
            const file = event.target.files?.[0]

            event.target.value = ''

            if (file) onImport(allowOnline, file)
          }}
        />
      </div>
      <Collapsible
        defaultOpen={Boolean(draft.sourceText)}
        onOpenChange={onCancel}
      >
        <CollapsibleTrigger asChild>
          <Button
            variant='outline'
            size='lg'
            className='group w-full shadow-none'
            disabled={locked}
          >
            <ClipboardPaste aria-hidden />
            粘贴文字
            <ChevronDown
              aria-hidden
              className={cn(
                'group-data-[state=open]:rotate-180',
                !reduceMotion &&
                  'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
              )}
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent
          style={reduceMotion ? { animationDuration: '0s' } : undefined}
        >
          <div className='space-y-3 px-1 pt-3'>
            <Textarea
              aria-label='简历内容'
              rows={8}
              maxLength={MAX_RESUME_TEXT_LENGTH}
              disabled={locked}
              className='max-h-72 min-h-40 resize-y'
              placeholder='在这里粘贴简历内容'
              value={draft.sourceText}
              onChange={(event) => {
                onCancel()

                patch({
                  ...(draft.contentSource !== 'import' && {
                    displayName: '',
                    description: '',
                  }),
                  sourceText: event.target.value,
                  sourceName: '粘贴内容',
                  contentSource: 'import',
                  content: null,
                  selectedTemplate: undefined,
                })
              }}
            />
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span className='text-xs text-muted-foreground'>
                {draft.sourceText.length.toLocaleString()} / 60,000 字符
              </span>
              <Button
                disabled={Boolean(stage) || locked || !draft.sourceText.trim()}
                onClick={() => onImport(allowOnline)}
              >
                导入
              </Button>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
      <div className='flex justify-center'>
        <input
          ref={backupRef}
          type='file'
          accept='.json'
          aria-label='选择本地备份'
          hidden
          disabled={locked || Boolean(stage)}
          onChange={(event) => {
            const file = event.target.files?.[0]

            event.target.value = ''

            if (file) onImport(false, file, true)
          }}
        />
        <Button
          variant='link'
          size='sm'
          disabled={locked || Boolean(stage)}
          onClick={() => backupRef.current?.click()}
        >
          从 JSON 备份另存为本地简历
        </Button>
      </div>
      {stage && (
        <div
          role='status'
          className='flex items-center gap-2 rounded-lg bg-muted/50 p-3 text-sm'
        >
          <Spinner className='size-4 shrink-0' />
          <span className='flex-1'>{stageLabels[stage]}</span>
          <Button size='sm' variant='ghost' onClick={onCancel}>
            取消
          </Button>
        </div>
      )}
    </div>
  )
}
