import { useRef, useState, type ComponentProps } from 'react'
import { Download, MoreHorizontal, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { libraryMenu } from '../../../store/cards'
import type CardMenu from './card-menu'

type Actions = Omit<ComponentProps<typeof CardMenu>, 'defaultOpen'>

export default function CardActions(props: Actions) {
  const { local, downloading, onShare } = props
  const [Menu, setMenu] = useState(() => libraryMenu.ready)
  const [opening, setOpening] = useState(false)
  const pendingRef = useRef(false)
  const showSpinner = useDelayedBusy(opening && !Menu)
  const shareLabel = local ? '备份' : '分享'
  const ShareIcon = local ? Download : Share2

  function cancelOpen() {
    pendingRef.current = false
    setOpening(false)
  }

  // 菜单慢到时保留原按钮和第一次打开意图。移焦或按 Escape 后不再补开。
  async function openMenu(button: HTMLButtonElement) {
    if (pendingRef.current) return

    button.focus({ preventScroll: true })
    pendingRef.current = true
    setOpening(true)

    try {
      const { default: Loaded } = await libraryMenu.load()

      if (pendingRef.current && button.isConnected) setMenu(() => Loaded)
    } catch {
      if (!pendingRef.current || !button.isConnected) return

      cancelOpen()
      toast.error('菜单加载失败，请重试')
    }
  }

  return (
    <div className='flex h-6 shrink-0 items-center text-muted-foreground @xs/card:gap-0.5'>
      <Button
        size='icon-sm'
        variant='ghost'
        onClick={onShare}
        className='hidden @xs/card:inline-flex'
        disabled={downloading}
        aria-busy={downloading}
        aria-label={shareLabel}
        title={
          local ? '下载含正文与排版的本地备份，请妥善保管个人信息' : '分享'
        }
      >
        {downloading ? <Spinner /> : <ShareIcon />}
      </Button>
      {Menu ? (
        <Menu {...props} defaultOpen={opening} />
      ) : (
        <Button
          size='icon'
          variant='ghost'
          className='@xs/card:size-8'
          aria-label='简历更多操作'
          aria-haspopup='menu'
          aria-expanded={false}
          aria-busy={opening}
          onClick={(event) => openMenu(event.currentTarget)}
          onBlur={cancelOpen}
          onKeyDown={(event) => {
            if (event.key === 'Escape') cancelOpen()
            if (event.key !== 'ArrowDown') return

            event.preventDefault()
            openMenu(event.currentTarget)
          }}
        >
          {showSpinner ? (
            <Spinner />
          ) : (
            <MoreHorizontal className='size-[18px]' />
          )}
        </Button>
      )}
    </div>
  )
}
