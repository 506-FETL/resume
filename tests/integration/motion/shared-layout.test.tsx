// @vitest-environment jsdom
import { fireEvent, render, waitFor } from '@testing-library/react'
import { LayoutGroup, motion, rootProjectionNode } from 'motion/react'
import { expect, test } from 'vitest'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSharedLayoutId } from '@/hooks/rendering/use-shared-layout-id'

function Filters({ name }: { name: string }) {
  return (
    <Tabs defaultValue='all'>
      <TabsList aria-label={name}>
        <TabsTrigger value='all'>全部</TabsTrigger>
        <TabsTrigger value='local'>本地</TabsTrigger>
      </TabsList>
    </Tabs>
  )
}

test('切换选项卡沿用同一个滑块，卸载一组只释放自己的投影', async () => {
  const active = () => [
    ...(rootProjectionNode.current?.sharedNodes.keys() ?? []),
  ]

  const before = active()
  const pinned = render(<Filters name='保留的页面' />)
  const keep = active()

  expect(keep).toHaveLength(before.length + 1)

  for (let i = 0; i < 3; i++) {
    const page = render(<Filters name='简历分类' />)
    const mounted = active()
    const local = page.container.querySelector('[data-tab-value=local]')!

    expect(mounted).toHaveLength(keep.length + 1)
    fireEvent.mouseDown(local, { button: 0 })
    expect(local.getAttribute('aria-selected')).toBe('true')
    expect(active()).toEqual(mounted)
    page.unmount()
    await waitFor(() => expect(active()).toEqual(keep))
  }

  pinned.unmount()
  await waitFor(() => expect(active()).toEqual(before))
})

function Picker({ name }: { name: string }) {
  const id = useSharedLayoutId(name)

  return (
    <LayoutGroup id={id}>
      <motion.div key={name} layoutId='paper' />
    </LayoutGroup>
  )
}

test('模板组嵌套在其他布局中，退出时清理该组的共享纸张', async () => {
  const before = rootProjectionNode.current?.sharedNodes.size ?? 0

  const picker = render(
    <LayoutGroup id='outer'>
      <Picker name='templates' />
    </LayoutGroup>,
  )

  expect(rootProjectionNode.current?.sharedNodes.size).toBe(before + 1)
  picker.unmount()

  await waitFor(() =>
    expect(rootProjectionNode.current?.sharedNodes.size).toBe(before),
  )
})
