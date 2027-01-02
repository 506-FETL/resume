import { getGithubStars } from '@/app/integrations/github-stars'
import { backgroundFailure } from '@/lib/diagnostics'
import { isWorkspaceHome } from '@/routes/workspace/home'
import { StarIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { lazy, Suspense, useEffect, useState } from 'react'
import { ResumeConfigToolbar } from '@/routes/resume/editor/toolbar'
import { useLocation } from 'react-router-dom'
import { HeaderCrumbs, headerRow } from './header-layout'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import useUserStore from '@/modules/identity/store'
import { scheduleMobileNavigation } from '@/routes/workspace/mobile-navigation'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  editorHeaderLayout,
  editorToolbarContainer,
} from '@/app/page-skeletons/editor-toolbar'
import { AnimatedThemeToggler } from '@/components/ui/animated-theme-toggler'
import { preloadNavUser } from '../account/load-nav-user'

function useIdleNavigation(path: string) {
  const { isMobile } = useSidebar()
  const signedIn = useUserStore((state) => Boolean(state.currentUser))

  useEffect(() => {
    // 工作台在摘要完成时就能预热，无需等到页头挂载。
    if (!isMobile || !signedIn || isWorkspaceHome(path)) return

    return scheduleMobileNavigation()
  }, [isMobile, signedIn, path])
}

export function SiteHeader() {
  const reduceMotion = useReducedMotion()
  const location = useLocation()
  const isResumeEditor = location.pathname.startsWith('/resume/editor')

  useIdleNavigation(location.pathname)

  const [stars, setStars] = useState<number>()

  useEffect(() => {
    if (isResumeEditor || stars !== undefined) return

    const timer = window.setTimeout(() => {
      getGithubStars().then(setStars).catch(backgroundFailure.request)
    }, 500)

    return () => window.clearTimeout(timer)
  }, [isResumeEditor, stars])

  return (
    <div className={isResumeEditor ? editorHeaderLayout : headerRow}>
      <SidebarTrigger
        className={cn(
          'shrink-0 max-md:size-10 max-md:-my-0.5',
          isResumeEditor ? 'max-md:-ml-2' : '-ml-1',
        )}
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
        {stars !== undefined && (
          <div
            className={cn(
              'flex min-w-12 justify-end',
              isResumeEditor && 'hidden',
            )}
          >
            <GithubRepositoryLink stars={stars} />
          </div>
        )}
        <AnimatedThemeToggler />
      </div>
    </div>
  )
}

// 未取到公开计数时无需加载滚动数字。动画分包失败也保留链接与真实计数。
const StarCount = lazy(() =>
  import('./star-count').catch(() => ({ default: PlainStarCount })),
)

function PlainStarCount({ stars }: { stars: number }) {
  return (
    <>
      <StarIcon
        aria-hidden
        className='size-3.5 fill-amber-500 text-amber-500'
      />
      <span aria-hidden className='font-medium tabular-nums'>
        {stars}
      </span>
    </>
  )
}

function GithubRepositoryLink({ stars }: { stars: number }) {
  const { isMobile } = useSidebar()
  const reduced = useReducedMotion()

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
        {isMobile ? (
          <span
            className={cn(
              'flex items-center gap-1.5',
              !reduced &&
                'animate-in fade-in-0 duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease)',
            )}
          >
            <PlainStarCount stars={stars} />
          </span>
        ) : (
          <Suspense fallback={null}>
            <StarCount stars={stars} />
          </Suspense>
        )}
      </a>
    </Button>
  )
}
