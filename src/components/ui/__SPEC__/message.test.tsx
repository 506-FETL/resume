// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import {
  Message,
  MessageGroup,
  MessageContent,
  MessageAvatar,
  MessageHeader,
  MessageFooter,
} from '../message'
import { Bubble, BubbleGroup, BubbleContent, BubbleReactions } from '../bubble'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleTrigger,
  TraceCollapsibleContent,
  TraceLine,
  TraceTitle,
  TraceDescription,
} from '../trace'
import {
  Attachment,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentDescription,
  AttachmentContent,
  AttachmentAction,
  AttachmentActions,
  AttachmentTrigger,
} from '../attachment'
import {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
} from '../message-scroller'
import { AccordionLoader } from '../../loading-ui/accordion-loader'

it('保留消息对齐和操作入口，折叠错误详情时仍可读取状态', () => {
  const { container } = render(
    <MessageGroup>
      <Message align='end'>
        <MessageAvatar>甲</MessageAvatar>
        <MessageContent>
          <MessageHeader>记录</MessageHeader>
          <BubbleGroup>
            <Bubble align='end'>
              <BubbleContent>校验</BubbleContent>
              <BubbleReactions side='top'>已读</BubbleReactions>
            </Bubble>
          </BubbleGroup>
          <Trace>
            <TraceCollapsible>
              <TraceCollapsibleTrigger>
                <TraceLine status='error'>
                  <TraceTitle>校验失败</TraceTitle>
                </TraceLine>
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent>
                <TraceDescription>缺少内容</TraceDescription>
              </TraceCollapsibleContent>
            </TraceCollapsible>
          </Trace>
          <MessageFooter>昨天</MessageFooter>
        </MessageContent>
      </Message>
    </MessageGroup>,
  )

  expect(container.querySelector('[data-slot=message]')).toHaveAttribute(
    'data-align',
    'end',
  )

  expect(screen.getByText('校验失败').closest('[data-status]')).toHaveAttribute(
    'data-status',
    'error',
  )

  const trigger = screen.getByRole('button', { name: '校验失败' })

  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(trigger)
  expect(screen.getByText('缺少内容')).toBeInTheDocument()
})

it('独立触发附件查看及取消，加载轨道至少两列且装饰字符不参与读屏', () => {
  const preview = vi.fn()
  const cancel = vi.fn()

  render(
    <AttachmentGroup>
      <Attachment state='uploading'>
        <AttachmentMedia>
          <AccordionLoader aria-label='上传中' trackLength={1} blocks={['+']} />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>资料</AttachmentTitle>
          <AttachmentDescription>2 KB</AttachmentDescription>
        </AttachmentContent>
        <AttachmentTrigger aria-label='预览' onClick={preview} />
        <AttachmentActions>
          <AttachmentAction onClick={cancel}>取消</AttachmentAction>
        </AttachmentActions>
      </Attachment>
    </AttachmentGroup>,
  )

  expect(screen.getByRole('status', { name: '上传中' })).toHaveTextContent('░░')
  fireEvent.click(screen.getByRole('button', { name: '预览' }))
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(preview).toHaveBeenCalledOnce()
  expect(cancel).toHaveBeenCalledOnce()
})

it('长消息容器保留条目顺序，并为首尾滚动分别提供可访问的名称', () => {
  render(
    <MessageScrollerProvider autoScroll={false}>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent>
            <MessageScrollerItem messageId='one'>第一条</MessageScrollerItem>
            <MessageScrollerItem messageId='two' scrollAnchor>
              第二条
            </MessageScrollerItem>
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton direction='start' />
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>,
  )

  expect(screen.getByText('第一条').nextElementSibling).toHaveTextContent(
    '第二条',
  )

  expect(screen.getByText('滚动到开头').closest('button')).toHaveAttribute(
    'data-direction',
    'start',
  )

  expect(screen.getByText('滚动到底部').closest('button')).toHaveAttribute(
    'data-direction',
    'end',
  )
})
