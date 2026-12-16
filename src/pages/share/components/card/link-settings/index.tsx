import {
  ArrowUpRight,
  ArrowLeftRight,
  Contact,
  History,
  KeyRound,
  MessageSquareText,
  Link2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  buildShareUrl,
  formatSharedContacts,
  formatShareVersionSource,
  formatShareUrlForDisplay,
} from '@/features/share/utils'
import useShareStore from '@/store/share'
import { formatDate, formatDateTime } from '@/utils/date'
import { linkName } from '../../../utils'
import type { Share } from '../../../types'
import CopyLinkButton from '../../copy-link-button'

export default function LinkSettings({
  share,
  busy,
}: {
  share: Share
  busy: boolean
}) {
  const { openVersionDialog } = useShareStore.getState()

  const group = useShareStore(
    (state) => state.pageGroups[share.resume_id]?.title,
  )

  const url = buildShareUrl(share.token)
  const name = linkName(share)
  const [prefix, suffix] = formatShareUrlForDisplay(url).split('…')
  const tokenStart = prefix.lastIndexOf('/') + 1
  const last = share.last_viewed_at

  const comments =
    share.allowComments &&
    share.purpose !== 'showcase' &&
    share.showPhone &&
    share.showEmail

  return (
    <div className='space-y-5 pb-5'>
      <div className='flex items-center gap-1 rounded-[10px] bg-muted/80 p-1.5'>
        <Button
          variant='ghost'
          size='sm'
          disabled={!!share.archivedAt}
          aria-label={'打开分享页：' + name}
          title='在新标签页打开分享页'
          className='min-w-0 flex-1 justify-start gap-2 px-2 text-muted-foreground hover:bg-transparent dark:hover:bg-transparent'
          onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
        >
          <Link2 className='size-4 @max-[305px]/links:hidden' />
          <span className='flex min-w-0 font-mono text-xs font-normal text-foreground/85 group-hover/button:underline underline-offset-4 @min-[490px]/links:text-[13px]'>
            <span className='overflow-hidden'>
              <span className='@max-[455px]/links:hidden'>
                {prefix.slice(0, tokenStart)}
              </span>
              {prefix.slice(tokenStart)}
            </span>
            {suffix && <span className='shrink-0'>…{suffix}</span>}
          </span>
          <ArrowUpRight className='size-3.5' />
        </Button>
        <CopyLinkButton url={url} />
      </div>
      <dl className='grid grid-cols-2 gap-x-4 gap-y-4 px-1 text-[13px] leading-5 @min-[440px]/links:gap-x-8 @min-[440px]/links:px-2 @min-[440px]/links:text-sm [&_dt]:flex [&_dt]:items-center [&_dt]:gap-1.5 [&_dt]:text-xs [&_dt]:text-muted-foreground @min-[490px]/links:[&_dt]:text-[13px] [&_dt_svg]:size-3.5 [&_dd]:mt-1.5 [&_dd]:wrap-anywhere'>
        <div>
          <dt>
            <History />
            分享版本
            {!share.archivedAt && (
              <Button
                variant='ghost'
                size='xs'
                className='-my-1.5 h-7 gap-1 rounded-md px-1 text-xs'
                aria-label='更换分享版本'
                disabled={busy}
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true })
                  openVersionDialog(share.id)
                }}
              >
                <ArrowLeftRight />
                更换
              </Button>
            )}
          </dt>
          <dd>{formatShareVersionSource(share.source)}</dd>
        </div>
        <div>
          <dt>
            <MessageSquareText />
            互动权限
          </dt>
          <dd>{comments ? '允许评论' : '仅查看'}</dd>
        </div>
        <div>
          <dt>
            <Contact />
            联系方式
          </dt>
          <dd>{formatSharedContacts(share)}</dd>
        </div>
        <div>
          <dt>
            <KeyRound />
            访问限制
          </dt>
          <dd className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5'>
            <span>{share.has_password ? '需要密码' : '无需密码'}</span>
            <span className='whitespace-normal'>
              {share.expires_at ? (
                <time
                  dateTime={share.expires_at}
                  title={formatDateTime(share.expires_at)}
                >
                  {formatDate(share.expires_at, 'YYYY/MM/DD HH:mm')} 到期
                </time>
              ) : (
                <>
                  <span aria-hidden className='mr-2 text-muted-foreground'>
                    ·
                  </span>
                  不设期限
                </>
              )}
            </span>
          </dd>
        </div>
        {group && group !== share.display_name && (
          <div className='col-span-full flex items-baseline gap-3'>
            <dt className='shrink-0'>简历现名</dt>
            <dd>{group}</dd>
          </div>
        )}
      </dl>
      <div className='flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs leading-5 text-muted-foreground tabular-nums @min-[440px]/links:px-2'>
        <time dateTime={share.created_at}>
          创建于 {formatDate(share.created_at, 'YYYY/MM/DD HH:mm')}
        </time>
        {last ? (
          <time dateTime={last}>
            最近访问 {formatDate(last, 'YYYY/MM/DD HH:mm')}
          </time>
        ) : (
          share.view_count > 0 && <span>最近访问时间未知</span>
        )}
      </div>
    </div>
  )
}
