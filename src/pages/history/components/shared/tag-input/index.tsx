import { Plus, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useHistoryDialogMotion } from '../../../hooks/use-history-dialog-motion'

interface VersionTagInputProps {
  value: string[]
  onChange: (value: string[]) => void
}

export default function VersionTagInput({
  value,
  onChange,
}: VersionTagInputProps) {
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogMotion = useHistoryDialogMotion()

  const appendTag = () => {
    const nextValue = inputValue.trim()

    if (!nextValue) {
      return
    }

    if (value.includes(nextValue)) {
      setInputValue('')

      return
    }

    onChange([...value, nextValue])
    setInputValue('')
  }

  return (
    <motion.div
      layout={!dialogMotion.reduceMotion}
      transition={{ layout: dialogMotion.layoutTransition }}
      className='flex flex-col gap-3'
    >
      <div className='relative flex flex-wrap gap-2 empty:hidden'>
        <AnimatePresence initial={false} mode='popLayout'>
          {value.map((tag) => (
            <PresenceDiv
              key={`tag:${tag}`}
              layout={!dialogMotion.reduceMotion}
              initial={{
                opacity: 0,
                scale: dialogMotion.reduceMotion ? 1 : 0.96,
                y: dialogMotion.reduceMotion ? 0 : 4,
              }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: dialogMotion.reduceMotion ? 1 : 0.96,
                transition: dialogMotion.exitTransition,
              }}
              transition={{
                ...dialogMotion.enterTransition,
                layout: dialogMotion.layoutTransition,
              }}
            >
              <Badge variant='secondary' className='gap-1.5 px-2 py-1'>
                {tag}
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-xs'
                  className='-mr-1 size-4 rounded-full'
                  aria-label={`移除标签 ${tag}`}
                  onClick={() => {
                    inputRef.current?.focus()
                    onChange(value.filter((item) => item !== tag))
                  }}
                >
                  <X />
                </Button>
              </Badge>
            </PresenceDiv>
          ))}
        </AnimatePresence>
      </div>

      <div className='flex items-center gap-2'>
        <Input
          ref={inputRef}
          value={inputValue}
          id='version-tags'
          placeholder='输入后按回车添加'
          onChange={(event) => setInputValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              appendTag()
            }
          }}
        />
        <Button
          type='button'
          variant='outline'
          onClick={appendTag}
          disabled={!inputValue.trim()}
          aria-label='添加标签'
        >
          <Plus data-icon='inline-start' />
          <span className='hidden sm:inline'>添加标签</span>
        </Button>
      </div>
    </motion.div>
  )
}
