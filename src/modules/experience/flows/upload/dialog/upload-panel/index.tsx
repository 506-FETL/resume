import { Plus } from 'lucide-react'
import { FileUpload, FileUploadDropzone } from '@/components/ui/file-upload'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { EXPERIENCE_MAX_BYTES } from '@/modules/experience/contracts/limits'
import { cn } from '@/lib/utils'
import type { UploadJob } from '../../queue'

function FolderArtwork({ reduced }: { reduced: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox='0 0 96 80'
      fill='none'
      className='mb-1 h-20 w-24 overflow-visible'
      stroke='#252524'
      strokeWidth='2.3'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='48'
        cy='70'
        rx='34'
        ry='3'
        fill='currentColor'
        opacity='.09'
        stroke='none'
      />
      <g transform='rotate(-5 48 42)'>
        <path
          fill='#f3ac2d'
          d='M14 25a4 4 0 0 1 4-4h18l7 6h33a4 4 0 0 1 4 4v32H17z'
        />
        <g
          className={cn(
            !reduced &&
              'transition-transform duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease) group-hover/drop:-translate-y-1 group-data-dragging/drop:-translate-y-2',
          )}
        >
          <rect
            x='28'
            y='13'
            width='40'
            height='44'
            rx='3'
            fill='#fffbef'
            transform='rotate(-9 48 35)'
          />
          <g transform='rotate(13 48 35)'>
            <path d='M32 11h27l10 10v35H32z' fill='white' />
            <path d='M59 11v10h10' fill='#eeeae2' />
            <path
              d='M40 22h11M40 28h20M40 34h20'
              stroke='#b9b7af'
              strokeWidth='2'
            />
          </g>
        </g>
        <path
          d='M12 38h72l-4 26a4 4 0 0 1-4 3H20a4 4 0 0 1-4-3z'
          fill='#ffc54b'
        />
        <path d='M48 60V46m-6 6 6-6 6 6' strokeWidth='2.8' />
      </g>
    </svg>
  )
}

export function UploadPanel({
  jobs,
  saving,
  single,
  onAccept,
  onError,
}: {
  jobs: UploadJob[]
  saving: boolean
  single: boolean
  onAccept: (files: File[]) => void
  onError: (message: string | null) => void
}) {
  const reduced = useReducedMotion()
  const compact = jobs.length > 0

  if (single && compact) return null

  return (
    <FileUpload
      onDropCapture={() => onError(null)}
      onChangeCapture={() => onError(null)}
      onPasteCapture={() => onError(null)}
      disabled={saving}
      value={jobs.flatMap((job) => (job.file ? [job.file] : []))}
      label='选择职业档案文件'
      maxSize={EXPERIENCE_MAX_BYTES}
      multiple={!single}
      maxFiles={single ? 1 : undefined}
      onAccept={onAccept}
      onFileReject={(file) =>
        onError(
          `${file.name}：${file.size > EXPERIENCE_MAX_BYTES ? '文件超过 10 MB。' : '更新版本时请一次选择一份文件。'}`,
        )
      }
    >
      <FileUploadDropzone
        role='button'
        aria-label={compact ? '继续添加文件' : '选择文件'}
        className={cn(
          'group/drop cursor-pointer rounded-xl border border-dashed border-foreground/20 bg-muted/20 p-3 hover:border-foreground/45 hover:bg-muted/45 data-dragging:border-amber-500 data-dragging:bg-amber-400/10 focus-visible:ring-2 focus-visible:ring-ring',
          compact ? 'h-12 flex-row' : 'min-h-60',
          reduced && 'transition-none',
        )}
      >
        {compact ? (
          <>
            <Plus className='size-4' />
            继续添加文件
          </>
        ) : (
          <>
            <FolderArtwork reduced={reduced} />
            <p className='text-base font-medium'>
              <span className='hidden md:inline'>拖放文件到这里，或</span>
              <span className='underline decoration-foreground/40 underline-offset-4'>
                选择文件
              </span>
            </p>
            <p className='text-sm text-muted-foreground'>
              {single ? '每次一份，最大 10 MB' : '可多选，每份限 10 MB'}
            </p>
          </>
        )}
      </FileUploadDropzone>
    </FileUpload>
  )
}
