import { Check, Copy } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { DURATION, EASE } from '@/lib/motion'

export default function CopyLinkButton({
  url,
  compact = false,
}: {
  url: string
  compact?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reduceMotion = useReducedMotion()

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    },
    [],
  )

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url)

      if (timerRef.current) clearTimeout(timerRef.current)

      setCopied(true)
      timerRef.current = setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('复制失败，请允许浏览器访问剪贴板后重试')
    }
  }

  return (
    <Button
      variant={compact ? 'ghost' : 'default'}
      size='sm'
      className={cn(
        'relative h-8 w-[92px] gap-1 rounded-md px-2 font-medium shadow-none',
        compact && '@max-[385px]/links:w-8',
      )}
      data-copied={copied}
      aria-label={copied ? '链接已复制' : '复制链接'}
      onClick={handleCopy}
    >
      <AnimatePresence initial={false} mode='popLayout'>
        <motion.span
          key={String(copied)}
          className='inline-flex items-center gap-1.5'
          initial={{ opacity: 0, y: reduceMotion ? 0 : 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduceMotion ? 0 : -3 }}
          transition={{
            duration: reduceMotion ? 0 : DURATION.fast,
            ease: EASE.out,
          }}
        >
          {copied ? (
            <Check className='size-3.5' />
          ) : (
            <Copy className='size-3.5' />
          )}
          <span
            className={cn(
              'text-[13px]',
              compact && '@max-[385px]/links:sr-only',
            )}
          >
            {copied ? '已复制' : '复制链接'}
          </span>
        </motion.span>
      </AnimatePresence>
      <span role='status' className='sr-only'>
        {copied ? '链接已复制' : ''}
      </span>
    </Button>
  )
}
