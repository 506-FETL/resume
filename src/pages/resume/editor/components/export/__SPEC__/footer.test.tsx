// @vitest-environment jsdom
import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import {
  ExportOptions,
  ExportFooter,
  ExportNotes,
  type ExportFormat,
} from '../footer'

function ExportControls({
  onExport,
}: {
  onExport: (format: ExportFormat) => void
}) {
  const [format, setFormat] = useState<ExportFormat>('pdf')

  return (
    <>
      <ExportOptions
        format={format}
        onChange={setFormat}
        name='陆青'
        disabled={false}
      />
      <ExportNotes
        format={format}
        ready={{ pdfReady: true, wordReady: false, error: null }}
      />
      <ExportFooter
        format={format}
        onBack={() => {}}
        onExport={format === 'pdf' ? () => onExport(format) : undefined}
      />
    </>
  )
}

test('格式、文件后缀、提示和可用的导出动作保持一致', async () => {
  const user = userEvent.setup()
  const onExport = vi.fn()

  render(<ExportControls onExport={onExport} />)

  expect(screen.getByRole('tab', { name: 'PDF' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  expect(screen.getByRole('tabpanel')).toHaveTextContent('陆青-简历.pdf')
  expect(screen.queryByText(/Word/, { selector: 'p' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '导出 PDF' }))
  expect(onExport).toHaveBeenCalledWith('pdf')
  await user.click(screen.getByRole('tab', { name: 'Word' }))
  await waitFor(() => expect(screen.getByText(/Word 可能替换/)).toBeVisible())

  expect(screen.getByRole('tabpanel', { name: 'Word' })).toHaveTextContent(
    '陆青-简历.doc',
  )

  expect(screen.getByRole('status')).toHaveTextContent('Word 内容准备中')
  expect(screen.queryByRole('button', { name: '导出 PDF' })).toBeNull()
  expect(screen.getByRole('button', { name: '导出 Word' })).toBeDisabled()
})
