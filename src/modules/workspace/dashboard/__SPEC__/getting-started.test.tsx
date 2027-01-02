// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import GettingStarted from '../getting-started'

it('首次进入直接选导入、示例或空白稿，并告知游客保存位置', () => {
  const onCreate = vi.fn()

  render(
    <MemoryRouter>
      <GettingStarted isAuthenticated={false} onCreate={onCreate} />
    </MemoryRouter>,
  )

  expect(screen.getByRole('heading', { name: '写第一份简历' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: '创建简历' })).toBeNull()
  expect(screen.queryByText(/支持 PDF、DOCX/)).toBeNull()
  expect(screen.getByText('简历仅保存在此浏览器。')).toBeTruthy()

  for (const name of ['导入旧简历', '从示例开始', '新建空白简历'])
    fireEvent.click(screen.getByRole('button', { name }))

  expect(onCreate.mock.calls.map((args) => args[1])).toEqual([
    'import',
    'profile',
    'blank',
  ])

  expect(
    screen.getByRole('link', { name: '浏览模板' }).getAttribute('href'),
  ).toBe('/template')
})
