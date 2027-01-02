// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import RestoreVersionDialog from '../restore-version-dialog'

function setup() {
  const onConfirm = vi.fn(async () => {})

  render(
    <RestoreVersionDialog
      targetVersion={{
        id: 1,
        version_no: 3,
        version_name: '投递版',
        milestone_name: null,
        source_type: 'manual',
        created_at: '2026-12-11T00:00:00Z',
        updated_at: '2026-12-11T00:00:00Z',
        projection_reference_date: '2026-12-11',
        description: null,
        tags: null,
        company_id: null,
        submitted_at: null,
      }}
      restoring={false}
      restoreStrategy={null}
      onOpenChange={() => {}}
      onConfirm={onConfirm}
    />,
  )

  return { user: userEvent.setup(), onConfirm }
}

it('备份选项与覆盖说明同时可见，默认操作保留当前内容', async () => {
  const { user, onConfirm } = setup()

  expect(screen.getByRole('alertdialog')).toHaveTextContent('覆盖')
  expect(screen.getAllByText('备份并恢复')).toHaveLength(1)
  expect(screen.getAllByText('直接恢复')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: '备份并恢复' }))
  expect(onConfirm).toHaveBeenCalledWith('with_backup')
})

it('直接恢复必须再次确认，返回不写入', async () => {
  const { user, onConfirm } = setup()

  await user.click(screen.getByRole('button', { name: '直接恢复' }))
  expect(await screen.findByText(/无法恢复/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '返回' }))
  expect(onConfirm).not.toHaveBeenCalled()
  await user.click(await screen.findByRole('button', { name: '直接恢复' }))
  await user.click(await screen.findByRole('button', { name: '仍要直接恢复' }))
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('without_backup')
})
