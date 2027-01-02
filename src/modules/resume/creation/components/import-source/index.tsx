import { useCurrentConnection } from '@/modules/model/flows/use-connections'
import { ClipboardPaste, FileUp } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FileUpload, FileUploadDropzone } from '@/components/ui/file-upload'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  MAX_RESUME_TEXT_LENGTH,
  RESUME_FILE_ACCEPT,
} from '@/modules/import/domain/const'
import type { ImportStage } from '@/modules/experience/flows/organize'
import { cn } from '@/lib/utils'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import { ChoiceArt } from '../choose-step/artwork'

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
  onImport: (allowOnline: boolean, file?: File) => Promise<void>
  onCancel: () => void
  stage: ImportStage | null
}) {
  const reduced = useReducedMotion()
  const [allowOnline, setAllowOnline] = useState(false)
  const [invalidFile, setInvalidFile] = useState(false)
  const connection = useCurrentConnection()
  const consentId = useId()
  const draft = useCreationDraftStore((state) => state.draft)
  const patch = useCreationDraftStore((state) => state.patch)
  const saving = useCreationDraftStore((state) => state.saving)
  const [paste, setPaste] = useState(Boolean(draft.sourceText))

  return (
    <div className='flex min-h-0 flex-col gap-4'>
      <div className='-m-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain p-1 [@media(max-height:500px)]:space-y-2'>
        <div role='group' aria-label='导入方式' className='flex gap-5 border-b'>
          {[
            { label: '上传文件', icon: FileUp, text: false },
            { label: '粘贴文字', icon: ClipboardPaste, text: true },
          ].map(({ label, icon: Icon, text }) => (
            <Button
              key={label}
              type='button'
              variant='ghost'
              aria-pressed={paste === text}
              className={cn(
                '-mb-px h-10 rounded-none border-0 border-b-2 px-0 text-muted-foreground hover:bg-transparent aria-pressed:border-foreground aria-pressed:text-foreground dark:hover:bg-transparent',
                reduced && 'transition-none',
              )}
              onClick={() => {
                if (paste === text) return

                onCancel()
                setInvalidFile(false)
                setPaste(text)
              }}
            >
              <Icon aria-hidden />
              {label}
            </Button>
          ))}
        </div>
        <div
          key={String(paste)}
          className={cn(
            !reduced && 'animate-in fade-in duration-(--ui-motion-base)',
          )}
        >
          {paste ? (
            <div className='relative'>
              <Textarea
                aria-label='简历内容'
                rows={8}
                maxLength={MAX_RESUME_TEXT_LENGTH}
                className='h-[clamp(8rem,30dvh,15rem)] resize-none rounded-xl p-4 pb-10 leading-6 shadow-none'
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
              {draft.sourceText && (
                <span className='pointer-events-none absolute right-3 bottom-2 rounded bg-background px-1 text-xs text-muted-foreground tabular-nums'>
                  {draft.sourceText.length.toLocaleString()} /{' '}
                  {MAX_RESUME_TEXT_LENGTH.toLocaleString()}
                </span>
              )}
            </div>
          ) : (
            <FileUpload
              value={[]}
              label='选择旧简历文件'
              accept={RESUME_FILE_ACCEPT}
              onFileReject={() => {
                onCancel()
                setInvalidFile(true)
              }}
              onAccept={([file]) => {
                setInvalidFile(false)
                onImport(allowOnline, file)
              }}
            >
              <FileUploadDropzone
                role='button'
                aria-label={stage ? '换一个文件' : '选择文件'}
                className={cn(
                  'group/choice min-h-[clamp(8rem,30dvh,15rem)] cursor-pointer gap-2 rounded-xl border border-dashed px-2 py-4 border-foreground/20 bg-muted/20 text-center hover:border-foreground/45 hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-ring data-dragging:border-amber-500 data-dragging:bg-amber-400/10 [@media(max-height:500px)]:py-2',
                  reduced && 'transition-none',
                )}
              >
                <ChoiceArt
                  type='import'
                  className='h-20 w-24 sm:h-20 sm:w-24 [@media(max-height:500px)]:hidden'
                />
                <p className='text-base font-medium'>
                  <span className='underline decoration-foreground/40 underline-offset-4'>
                    {stage ? '换一个文件' : '选择文件'}
                  </span>
                </p>
                <p className='text-xs text-muted-foreground sm:text-sm'>
                  PDF、DOCX、JSON 备份 · 最大 10 MB
                </p>
              </FileUploadDropzone>
            </FileUpload>
          )}
        </div>
        {invalidFile && (
          <p role='alert' className='text-sm text-destructive'>
            请选择 PDF、DOCX 文件或 GResume 的 JSON 备份。
          </p>
        )}
        {online && (
          <div className='space-y-1'>
            <Label
              htmlFor={consentId}
              className='w-fit cursor-pointer leading-5'
            >
              <Checkbox
                id={consentId}
                checked={allowOnline}
                disabled={Boolean(stage)}
                aria-describedby={consentId + '-note'}
                onCheckedChange={(checked) => setAllowOnline(checked === true)}
                className={
                  reduced ? 'transition-none **:transition-none' : undefined
                }
              />
              使用在线辅助识别
            </Label>
            <p
              id={consentId + '-note'}
              className={
                allowOnline
                  ? 'pl-6 text-xs leading-5 text-muted-foreground'
                  : 'sr-only'
              }
            >
              {connection ? (
                '仅将简历文字发往 ' +
                new URL(connection.base_url).host +
                '，由服务商计费。'
              ) : (
                <>
                  不占用 AI 额度{allowOnline && '，仅将简历文字发送给在线模型'}
                </>
              )}
            </p>
          </div>
        )}
      </div>
      {stage ? (
        <div
          role='status'
          className='flex shrink-0 items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm'
        >
          <Spinner className='size-4 shrink-0' />
          <span className='flex-1'>{stageLabels[stage]}</span>
          <Button size='sm' variant='ghost' onClick={onCancel}>
            取消
          </Button>
        </div>
      ) : (
        paste && (
          <div className='flex shrink-0 items-center justify-end gap-3'>
            {saving && (
              <span role='status' className='text-xs text-muted-foreground'>
                保存中…
              </span>
            )}
            <Button
              className='min-w-22'
              disabled={!draft.sourceText.trim()}
              onClick={() => onImport(allowOnline)}
            >
              导入
            </Button>
          </div>
        )
      )}
    </div>
  )
}
