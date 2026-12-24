// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import { it, expect } from 'vitest'
import {
  Drawer,
  DrawerTrigger,
  DrawerTitle,
  DrawerDescription,
  DrawerContent,
} from '../drawer'

function Editor({ open }: { open: boolean }) {
  return (
    <>
      <button>创建简历</button>
      <Drawer open={open}>
        <DrawerTrigger asChild>
          <button>编辑简历</button>
        </DrawerTrigger>
        <DrawerContent>
          <DrawerTitle>简历信息</DrawerTitle>
          <DrawerDescription>修改内容</DrawerDescription>
          <button>预览</button>
        </DrawerContent>
      </Drawer>
    </>
  )
}

it('创建完成后自动打开编辑抽屉，关闭时优先回到编辑入口', async () => {
  const { rerender } = render(<Editor open={false} />)
  const trigger = screen.getByText('编辑简历')

  screen.getByText('创建简历').focus()
  rerender(<Editor open />)
  await waitFor(() => expect(screen.getByText('预览')).toHaveFocus())
  rerender(<Editor open={false} />)
  await waitFor(() => expect(trigger).toHaveFocus())
})
