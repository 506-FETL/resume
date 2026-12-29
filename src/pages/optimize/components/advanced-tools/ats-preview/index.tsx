import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import { ArrowDown, ArrowUp, Download, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import escapeRegExp from 'es-toolkit/compat/escapeRegExp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { bracketText } from '../presentation/bracket-text'
import { Checks } from './checks'
import { CopyText } from '../presentation/workspace'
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
    <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain border-t md:grid md:grid-cols-[minmax(0,1fr)_32%] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden'>
      <aside className='border-b p-4 md:col-start-2 md:row-start-1 md:overflow-y-auto md:border-b-0 md:border-l md:p-6'>
        <Checks checks={checks} id={resumeContext.resumeId} />
      </aside>
      <section className='min-w-0 bg-muted/35 p-3 md:col-start-1 md:row-start-1 md:flex md:flex-col md:p-6 md:pt-5'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h3 className='text-base font-semibold'>简历纯文本</h3>
          <div className='flex gap-1.5 max-[400px]:[&_button]:px-2 max-[400px]:[&_button]:text-xs max-[400px]:[&_svg]:hidden'>
            <CopyText text={plainText} label='复制全文' />
            <Button size='sm' disabled={!plainText} onClick={download}>
              <Download />
              下载 TXT
            </Button>
          </div>
        </div>
        {plainText ? (
          <div className='mt-3 min-h-0 rounded-xl border bg-background shadow-xs md:flex md:flex-1 md:flex-col'>
            <div className='sticky top-0 z-10 flex shrink-0 items-center gap-1 rounded-t-xl border-b bg-background p-2 md:static md:px-4 md:py-2.5'>
              <div className='relative min-w-0 flex-1'>
                <Search
                  aria-hidden
                  className='absolute top-2.5 left-3 size-4 text-muted-foreground'
                />
                <Input
                  value={query}
                  type='search'
                  aria-label='查找简历文字'
                  className='border-transparent bg-transparent pr-1 pl-9 shadow-none dark:bg-transparent'
                  placeholder='查找文字'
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
              className='min-h-0 flex-1 p-4 font-sans text-sm leading-7 whitespace-pre-wrap wrap-anywhere select-text md:overflow-y-auto md:px-7 md:py-5'
            >
              {pieces.map((piece, i) => {
                if (i % 2 === 0)
                  return bracketText(piece, (part, offset) => (
                    <strong
                      className='font-semibold text-foreground'
                      key={offset}
                    >
                      {part}
                    </strong>
                  ))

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
      </section>
    </div>
  )
}
