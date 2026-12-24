import type { ReactNode, Ref } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CONTENT_SWITCH } from '@/lib/motion'

interface AnimatedContentProps {
  animationKey: string | number
  children: ReactNode
  className?: string
  as?: 'div' | 'span'
  mode?: 'wait' | 'popLayout'
  enterDelay?: number
}

function Content({
  children,
  className,
  as = 'div',
  enterDelay = 0,
  ref,
}: Omit<AnimatedContentProps, 'animationKey' | 'mode'> & {
  ref?: Ref<HTMLDivElement & HTMLSpanElement>
}) {
  const reduceMotion = useReducedMotion()
  const isPresent = useIsPresent()
  const Component = as === 'span' ? motion.span : motion.div

  return (
    <Component
      ref={ref}
      className={className}
      inert={!isPresent}
      aria-hidden={!isPresent || undefined}
      initial={
        reduceMotion ? false : { opacity: 0, transform: 'translateY(8px)' }
      }
      animate={{ opacity: 1, transform: 'none' }}
      exit={{
        opacity: reduceMotion ? 1 : 0,
        transform: 'none',
        transition: {
          duration: reduceMotion ? 0 : CONTENT_SWITCH.exit.duration,
          ease: CONTENT_SWITCH.exit.ease,
          delay: 0,
        },
      }}
      transition={{
        duration: reduceMotion ? 0 : CONTENT_SWITCH.enter.duration,
        ease: CONTENT_SWITCH.enter.ease,
        delay: reduceMotion ? 0 : enterDelay,
      }}
    >
      {children}
    </Component>
  )
}

/** 只为语义状态切换设置 key，避免输入和同一状态的数据刷新重播动画。 */
export function AnimatedContent({
  animationKey,
  children,
  className,
  as,
  mode = 'wait',
  enterDelay,
}: AnimatedContentProps) {
  return (
    <AnimatePresence initial={false} mode={mode}>
      <Content
        key={animationKey}
        className={className}
        as={as}
        enterDelay={enterDelay}
      >
        {children}
      </Content>
    </AnimatePresence>
  )
}

export default AnimatedContent
