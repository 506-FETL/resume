import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export function StorageNote({
  online,
  hasResume = false,
}: {
  online: boolean
  hasResume?: boolean
}) {
  return (
    <p className='flex flex-wrap items-center justify-center gap-x-2 text-center text-xs leading-5 text-muted-foreground'>
      {online ? (
        '创建后保存到云端。'
      ) : (
        <>
          <span>
            {hasResume
              ? '本地简历只保存在此浏览器，清理数据前请先备份。'
              : '简历仅保存在此浏览器。'}
          </span>
          <Button asChild variant='link' size='sm' className='px-0 text-xs'>
            <Link to='/login?redirect=%2Fresume'>登录并同步</Link>
          </Button>
        </>
      )}
    </p>
  )
}
