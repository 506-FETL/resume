// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, vi, it } from 'vitest'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import AtsPreviewTool from '..'

it('特殊符号按原文检索，回车和上一个按钮循环定位，输入法确认不会跳到下一项', () => {
  const resume = normalizeResumeFormData({
    work_experience: {
      items: [{ workInfo: '<p>使用 C++ 编写组件。</p><p>参与 c++ 评审。</p>' }],
    },
  })

  const scroll = vi.fn()
  const original = HTMLElement.prototype.scrollIntoView

  HTMLElement.prototype.scrollIntoView = scroll

  try {
    render(
      <MemoryRouter>
        <AtsPreviewTool
          resumeContext={{
            resume,
            resumeId: 'one',
            resumeType: 'online',
            atsConfig: null,
          }}
        />
      </MemoryRouter>,
    )

    const input = screen.getByRole('searchbox', { name: '查找简历文字' })

    fireEvent.change(input, { target: { value: ' C++ ' } })
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('2 / 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下一处' }))
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上一处' }))
    expect(screen.getByText('2 / 2')).toBeInTheDocument()
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
    fireEvent.change(input, { target: { value: 'Rust' } })
    expect(screen.getByText('未找到')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下一处' })).toBeDisabled()
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})
