import { FileText } from 'lucide-react'
import type { WritingSample } from '../analysis-rules/resume'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export function SourcePicker({
  samples,
  source,
  onSelect,
}: {
  samples: WritingSample[]
  source: WritingSample
  onSelect: (key: string) => void
}) {
  return (
    <div className='min-w-0 flex-1'>
      {samples.length === 1 ? (
        <p className='text-base font-semibold wrap-anywhere'>{source.label}</p>
      ) : (
        <Select value={source.key} onValueChange={onSelect}>
          <SelectTrigger
            leadingIcon={<FileText />}
            aria-label='选择经历原文'
            className='w-full min-w-0 text-left [&_[data-slot=select-value]]:min-w-0'
          >
            <SelectValue>
              <span className='truncate'>{source.label}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            position='popper'
            align='start'
            className='max-h-[min(16rem,var(--radix-select-content-available-height))] w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)]'
          >
            {samples.map((item) => (
              <SelectItem
                value={item.key}
                key={item.key}
                textValue={item.label}
                className='py-2 [&>span:last-child]:min-w-0'
              >
                <span className='min-w-0'>
                  <span className='block truncate'>{item.label}</span>
                  {item.detail && (
                    <span className='mt-0.5 block truncate text-xs text-muted-foreground'>
                      {item.detail}
                    </span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}
