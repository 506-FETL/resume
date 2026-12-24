import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { EXPERIENCE_MAX_TEXT } from '@/modules/experience/contracts/limits'

export function PasteFields({
  title,
  text,
  setTitle,
  setText,
  disabled,
}: {
  title: string
  text: string
  setTitle: (title: string) => void
  setText: (text: string) => void
  disabled: boolean
}) {
  return (
    <>
      {' '}
      <div className='space-y-2'>
        <Label htmlFor='experience-title'>资料名称（选填）</Label>
        <Input
          id='experience-title'
          disabled={disabled}
          value={title}
          maxLength={160}
          onChange={(event) => setTitle(event.target.value)}
          placeholder='例如：项目复盘'
        />
      </div>
      <div className='space-y-2'>
        <div className='flex items-center justify-between'>
          <Label htmlFor='experience-text'>资料内容</Label>
          <span className='text-xs tabular-nums text-muted-foreground'>
            {text.length.toLocaleString()} /{' '}
            {EXPERIENCE_MAX_TEXT.toLocaleString()}
          </span>
        </div>
        <Textarea
          id='experience-text'
          className='h-[8.25rem] min-h-24 resize-none field-sizing-fixed'
          disabled={disabled}
          value={text}
          maxLength={EXPERIENCE_MAX_TEXT}
          onChange={(event) => setText(event.target.value)}
          placeholder='粘贴职业背景、工作经历、项目记录等内容'
        />
      </div>
    </>
  )
}
