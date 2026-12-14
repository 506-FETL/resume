import type { ResumeToolContext } from '@/features/optimization-tools/types'
import { ArrowDown, ArrowUp, Download, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import escapeRegExp from 'lodash/escapeRegExp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checks } from './checks'
import { CopyText, Workspace } from '../shared/workspace'
import { buildAtsPreview } from './utils'

export default function AtsPreviewTool({
  resumeContext,
}: {
  resumeContext: ResumeToolContext
}) {
  const { plainText, checks } = useMemo(
    () => buildAtsPreview(resumeContext.resume),
    [resumeContext.resume],
  )

  const [query, setQuery] = useState('')
  const [position, setPosition] = useState(0)
  const activeRef = useRef<HTMLElement>(null)
  const term = query.trim()

  const pieces = useMemo(
    () =>
      term
        ? plainText.split(new RegExp('(' + escapeRegExp(term) + ')', 'gi'))
        : [plainText],
    [plainText, term],
  )

  const count = (pieces.length - 1) / 2
  const index = count ? position % count : 0

  useEffect(() => {
    if (count) activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [index, count, term])

  function move(step: number) {
    if (count) setPosition((index + step + count) % count)
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([plainText], { type: 'text/plain;charset=utf-8' }),
    )

    const link = document.createElement('a')

    link.download = '简历纯文本.txt'
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Workspace side={<Checks checks={checks} id={resumeContext.resumeId} />}>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h3 className='text-lg font-semibold'>简历纯文本</h3>
        <div className='flex gap-2'>
          <CopyText text={plainText} label='复制全文' />
          <Button size='sm' disabled={!plainText} onClick={download}>
            <Download />
            下载 TXT
          </Button>
        </div>
      </div>
      {plainText ? (
        <div className='space-y-4'>
          <div className='sticky top-0 z-10 flex items-center gap-1 bg-popover py-2 md:-top-6'>
            <div className='relative min-w-0 flex-1'>
              <Search
                aria-hidden
                className='absolute top-2.5 left-3 size-4 text-muted-foreground'
              />
              <Input
                value={query}
                type='search'
                aria-label='查找简历文字'
                className='pr-2 pl-9'
                placeholder='查找关键词'
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPosition(0)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing)
                    move(e.shiftKey ? -1 : 1)
                }}
              />
            </div>
            {term && (
              <span
                role='status'
                className='px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums'
              >
                {count ? `${index + 1} / ${count}` : '未找到'}
              </span>
            )}
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='上一处'
              disabled={count < 2}
              onClick={() => move(-1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='下一处'
              disabled={count < 2}
              onClick={() => move(1)}
            >
              <ArrowDown />
            </Button>
          </div>
          <pre
            aria-label='简历文本'
            className='font-sans text-sm leading-7 whitespace-pre-wrap wrap-anywhere select-text'
          >
            {pieces.map((piece, i) => {
              if (i % 2 === 0) return piece

              const matchPosition = (i - 1) / 2
              const current = matchPosition === index

              return (
                <mark
                  key={matchPosition}
                  ref={current ? activeRef : undefined}
                  aria-current={current}
                  className={
                    current
                      ? 'scroll-mt-16 rounded-sm bg-orange-300 text-black'
                      : 'rounded-sm bg-yellow-200 text-black'
                  }
                >
                  {piece}
                </mark>
              )
            })}
          </pre>
        </div>
      ) : (
        <p className='text-muted-foreground'>暂无可预览的文字</p>
      )}
    </Workspace>
  )
}
