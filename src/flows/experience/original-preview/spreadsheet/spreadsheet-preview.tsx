import { Table2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import { motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { createSpreadsheetSession } from '@/modules/experience/adapters/files/spreadsheet-session'
import type { SpreadsheetPage } from '@/modules/experience/adapters/files/spreadsheet-types'
import { DURATION, EASE } from '@/lib/motion'
import { PreviewError } from '../preview-error'
import './spreadsheet-preview.css'

export default function SpreadsheetPreview({
  blob,
  name,
}: {
  blob: Blob
  name: string
}) {
  const sessionRef = useRef<ReturnType<typeof createSpreadsheetSession> | null>(
    null,
  )

  const [sheets, setSheets] = useState<string[]>([])
  const [sheet, setSheet] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const session = createSpreadsheetSession()
    let active = true

    sessionRef.current = session
    setError(null)
    setSheets([])
    setSheet('')

    session
      .open(blob, name.split('.').pop()!.toLowerCase())
      .then((names) => {
        if (!active) return

        setSheets(names)
        setSheet(names[0])
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : '表格无法读取。')
        }
      })

    return () => {
      active = false
      session.dispose()
    }
  }, [blob, name, attempt])

  if (error)
    return (
      <PreviewError
        message={error}
        onRetry={() => setAttempt((value) => value + 1)}
      />
    )

  return (
    <div className='flex h-full min-h-0 flex-col bg-background'>
      <div className='flex shrink-0 items-center justify-between gap-3 border-b px-3 py-2'>
        <Select
          value={sheet}
          onValueChange={setSheet}
          disabled={!sheets.length}
        >
          <SelectTrigger
            leadingIcon={<Table2 />}
            className='w-52 max-w-full'
            aria-label='工作表'
          >
            <SelectValue placeholder='正在读取工作表' />
          </SelectTrigger>
          <SelectContent>
            {sheets.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className='shrink-0 text-xs text-muted-foreground'>
          公式不重算
        </span>
      </div>
      {sheet && sessionRef.current ? (
        <SheetRows key={sheet} session={sessionRef.current} sheet={sheet} />
      ) : (
        <Skeleton className='h-80 w-full' />
      )}
    </div>
  )
}

function SheetRows({
  session,
  sheet,
}: {
  session: ReturnType<typeof createSpreadsheetSession>
  sheet: string
}) {
  const [rows, setRows] = useState<SpreadsheetPage[]>([])
  const [error, setError] = useState<string>()
  const areaRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const more = !rows.length || rows.length < rows[0].pages
  const page = rows.length

  useEffect(() => {
    if (!more || error) return

    let active = true

    const load = () =>
      session
        .preview(sheet, page)
        .then((next) => {
          if (!active) return

          const html = DOMPurify.sanitize(next.html, {
            ALLOWED_TAGS: ['table', 'thead', 'tbody', 'tr', 'td', 'th', 'br'],
            ALLOWED_ATTR: ['rowspan', 'colspan'],
          })

          setRows((previous) => [...previous, { ...next, html }])
        })
        .catch((cause) => {
          if (active)
            setError(cause instanceof Error ? cause.message : '表格无法预览。')
        })

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || !active) return

        observer.disconnect()
        load()
      },
      { root: areaRef.current, rootMargin: '0px 0px 300px' },
    )

    if (page) observer.observe(nextRef.current!)
    else load()

    return () => {
      active = false
      observer.disconnect()
    }
  }, [session, sheet, page, more, error])

  return (
    <div
      ref={areaRef}
      role='region'
      aria-label={sheet + ' 单元格'}
      tabIndex={0}
      className='experience-spreadsheet min-h-0 flex-1 overflow-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
    >
      {rows.map((row) =>
        row.html ? (
          <motion.div
            key={row.page}
            initial={{ opacity: reduced ? 1 : 0 }}
            animate={{ opacity: 1 }}
            transition={{
              duration: reduced ? 0 : DURATION.fast,
              ease: EASE.out,
            }}
            aria-label={row.range}
            // 工作簿在 worker 中转成表格，仅保留白名单内的单元格和合并信息。
            // eslint-disable-next-line @eslint-react/dom/no-dangerously-set-innerhtml
            dangerouslySetInnerHTML={{ __html: row.html }}
          />
        ) : (
          <p
            key={row.page}
            className='p-8 text-center text-sm text-muted-foreground'
          >
            这个工作表没有内容。
          </p>
        ),
      )}
      <div ref={nextRef} className='sticky left-0'>
        {error ? (
          <div
            role='alert'
            className='flex items-center justify-center gap-3 p-3 text-sm'
          >
            {error}
            <Button variant='outline' onClick={() => setError(undefined)}>
              重试
            </Button>
          </div>
        ) : (
          more &&
          (!page ? (
            <Skeleton className='h-80 w-full' />
          ) : (
            <Spinner className='mx-auto my-3' aria-label='正在读取更多行' />
          ))
        )}
      </div>
    </div>
  )
}
