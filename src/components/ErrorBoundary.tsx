import type { FallbackProps } from 'react-error-boundary'
import { Button } from './ui/button'

export default function ErrorFallback({ resetErrorBoundary }: FallbackProps) {
  return (
    <div className='flex items-center justify-center min-h-screen p-4'>
      <div className='text-center space-y-4 max-w-md'>
        <h1 className='text-2xl font-bold text-destructive'>页面未能打开</h1>
        <p className='text-muted-foreground'>
          请先重试。刷新页面可能会丢失尚未保存的内容。
        </p>
        <div className='flex gap-2 justify-center'>
          <Button onClick={resetErrorBoundary}>重试</Button>
          <Button variant='outline' onClick={() => window.location.reload()}>
            刷新页面
          </Button>
        </div>
      </div>
    </div>
  )
}
