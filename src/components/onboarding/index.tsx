import { useRef, type ReactElement, type ComponentRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTitle,
  PopoverDescription,
} from '@/components/ui/popover'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import {
  useFeatureGuidesStore,
  type FeatureGuideId,
} from '@/store/feature-guides'

export default function FeatureGuide({
  account,
  id,
  children,
}: {
  account: string | null
  id: FeatureGuideId
  children: ReactElement
}) {
  const anchorRef = useRef<ComponentRef<typeof PopoverAnchor>>(null)
  const reduceMotion = useReducedMotion()

  const open = useFeatureGuidesStore(
    (state) => !!account && !state.dismissed[account]?.includes(id),
  )

  const comments = id === 'comments'
  const title = comments ? '划词评论' : '引用到对话'

  function dismiss() {
    if (account) useFeatureGuidesStore.getState().dismiss(account, id)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss()
      }}
    >
      <PopoverAnchor asChild ref={anchorRef}>
        {children}
      </PopoverAnchor>
      <PopoverContent
        aria-label={title}
        side={comments ? 'left' : 'bottom'}
        align={comments ? 'start' : 'end'}
        sideOffset={8}
        collisionPadding={12}
        className='w-60 gap-2 rounded-xl data-[state=closed]:pointer-events-none'
        style={{
          animationDuration:
            (reduceMotion ? 0 : open ? DURATION.base : DURATION.fast) + 's',
          animationTimingFunction: 'cubic-bezier(' + EASE.out.join(',') + ')',
        }}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <PopoverTitle>{title}</PopoverTitle>
        <PopoverDescription className='text-balance'>
          {comments
            ? '选中预览里的文字，点「评论」就能留下建议。'
            : '在画布里选中一段简历，点「引用到对话」，再告诉 AI 你想怎么改。'}
        </PopoverDescription>
        <Button
          type='button'
          size='sm'
          className='self-end'
          onClick={() => {
            dismiss()
            anchorRef.current?.focus({ preventScroll: true })
          }}
        >
          知道了
        </Button>
      </PopoverContent>
    </Popover>
  )
}
