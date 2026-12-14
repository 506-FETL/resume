import { FileText } from 'lucide-react'

export default function ToolMeta({
  name,
  offline,
}: {
  name?: string
  offline: boolean
}) {
  return (
    <div className='ml-1 flex min-w-0 flex-1 items-center gap-1.5 border-l pl-3 text-xs text-muted-foreground md:ml-2 md:pl-4 md:text-sm'>
      <FileText aria-hidden className='hidden size-4 shrink-0 md:block' />
      <span className='truncate' title={name}>
        {name || (offline ? '本地简历' : '云端简历')}
      </span>
      {name && (
        <span className='hidden shrink-0 text-xs md:block'>
          {offline ? '· 本地简历' : '· 云端简历'}
        </span>
      )}
    </div>
  )
}
