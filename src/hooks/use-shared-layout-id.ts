import { frame, LayoutGroupContext, rootProjectionNode } from 'motion/react'
import { use, useEffect, useId } from 'react'

export function useSharedLayoutId(suffix?: string) {
  const ownerId = useId()
  const id = suffix ? ownerId + '-' + suffix : ownerId
  const group = use(LayoutGroupContext).id
  const scope = group ? group + '-' + id : id

  useEffect(() => {
    return () => {
      // Motion 12.38 会在空栈上保留最后一个组件。等本帧交接结束，只释放已卸载组的空栈。
      frame.postRender(() => {
        const stacks = rootProjectionNode.current?.sharedNodes

        if (!stacks) return

        for (const [key, stack] of stacks) {
          if (key !== scope && !key.startsWith(scope + '-')) continue
          if (stack.members.length === 0) stacks.delete(key)
        }
      })
    }
  }, [scope])

  return id
}
