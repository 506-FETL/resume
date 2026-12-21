import { StarIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useEffect, useState } from 'react'
import { ResumeConfigToolbar } from '@/routes/editor-toolbar'
import { useLocation } from 'react-router-dom'
import {
  GithubStars,
  GithubStarsIcon,
  GithubStarsNumber,
  useGithubStars,
} from '@/components/animate-ui/primitives/animate/github-stars'
import { HeaderCrumbs, headerRow } from './header-layout'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  editorHeaderLayout,
  editorToolbarContainer,
} from '@/components/page-skeletons/editor-toolbar'
import { AnimatedThemeToggler } from '../ui/animated-theme-toggler'
import { preloadNavUser } from './load-nav-user'

export function SiteHeader() {
  const reduceMotion = useReducedMotion()
  const location = useLocation()
  const isResumeEditor = location.pathname.startsWith('/resume/editor')
  const [hasShownStars, setHasShownStars] = useState(!isResumeEditor)

  // 首次离开编辑页才读取星数，之后保留组件以复用结果和已完成的计数动效。
  useEffect(() => {
    if (!isResumeEditor) setHasShownStars(true)
  }, [isResumeEditor])

  return (
    <div className={isResumeEditor ? editorHeaderLayout : headerRow}>
      <SidebarTrigger
        className={cn('shrink-0', !isResumeEditor && '-ml-1')}
        aria-label='切换导航栏'
        onPointerEnter={preloadNavUser}
        onFocus={preloadNavUser}
        onPointerDown={preloadNavUser}
      />
      {!isResumeEditor && (
        <Separator
          orientation='vertical'
          className='mx-2 h-4 data-vertical:self-center'
        />
      )}
      {!isResumeEditor && <HeaderCrumbs />}

      <AnimatePresence mode='wait' initial={false}>
        {isResumeEditor && (
          <motion.div
            key='toolbar'
            initial={
              reduceMotion
                ? false
                : { opacity: 0, transform: 'translateY(-8px)' }
            }
            animate={{ opacity: 1, transform: 'none' }}
            exit={{
              opacity: 0,
              transform: reduceMotion ? 'none' : 'translateY(-4px)',
              transition: {
                duration: reduceMotion ? 0 : DURATION.fast,
                ease: EASE.in,
              },
            }}
            transition={{
              duration: reduceMotion ? 0 : DURATION.base,
              ease: EASE.out,
            }}
            className={editorToolbarContainer}
          >
            <ResumeConfigToolbar />
          </motion.div>
        )}
      </AnimatePresence>

      <div className='ml-auto flex shrink-0 items-center gap-2'>
        {hasShownStars && (
          <div
            className={cn(
              'flex min-w-12 justify-end',
              isResumeEditor && 'hidden',
            )}
          >
            <GithubStars>
              <GithubRepositoryLink />
            </GithubStars>
          </div>
        )}
        <AnimatedThemeToggler />
      </div>
    </div>
  )
}

function GithubRepositoryLink() {
  const { stars } = useGithubStars()

  return (
    <Button
      asChild
      variant='ghost'
      size='sm'
      className='gap-1.5 px-2 text-xs text-muted-foreground'
    >
      <a
        href='https://github.com/506-fetl/resume'
        target='_blank'
        rel='noreferrer'
        aria-label={`在 GitHub 查看 GResume 仓库，${stars} 颗星`}
      >
        <GithubStarsIcon
          icon={StarIcon}
          className='size-3.5'
          color='var(--color-amber-500)'
        />
        <span aria-hidden>
          <GithubStarsNumber className='font-medium tabular-nums' />
        </span>
      </a>
    </Button>
  )
}
