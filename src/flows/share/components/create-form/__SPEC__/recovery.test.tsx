// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import { fixed, version } from '../../../__SPEC__/fixtures'
import { createShareStore } from '@/store/share/state'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import {
  created,
  creationPorts,
  frozen,
  source,
} from '@/modules/share/application/__SPEC__/fixtures'
import { CreateForm } from '..'

vi.mock('@/composition/resume/catalog/share', () => ({
  listShareVersionOptions: async () => [version],
}))

vi.mock('@/store/user', () => ({
  default: Object.assign(
    (select: (s: object) => unknown) =>
      select({ currentUser: { id: 'owner' }, accountRevision: 1 }),
    { subscribe: vi.fn() },
  ),
}))

it('保存历史后遇到超时，保留表单并选择已冻结版本，只在再次提交时核实', async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new IncompleteShareCreation('insert-unknown', fixed))
    .mockResolvedValueOnce(true)

  const { container } = render(
    <CreateForm
      formId='share-form'
      submitting={false}
      onSubmittingChange={vi.fn()}
      resumeId='resume'
      onCreate={submit}
    />,
  )

  fireEvent.click(screen.getByRole('radio', { name: '正式投递' }))

  fireEvent.change(screen.getByLabelText('链接名称'), {
    target: { value: '投递链接' },
  })

  fireEvent.submit(container.querySelector('form')!)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '已保存历史版本 V4',
  )

  expect(screen.getByLabelText('链接名称')).toHaveValue('投递链接')

  expect(screen.getByRole('combobox')).toHaveAccessibleName(
    '分享版本：固定版本 · V4 · 投递版',
  )

  expect(submit).toHaveBeenCalledOnce()

  fireEvent.submit(container.querySelector('form')!)
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())

  expect(submit).toHaveBeenLastCalledWith(
    { kind: 'history', versionId: 12 },
    expect.objectContaining({ purpose: 'application', label: '投递链接' }),
  )
})

it.each(['frozen', 'freeze-unknown', 'freeze-unavailable'] as const)(
  '%s 时用户可以明确改回最新云端内容',
  async (phase) => {
    const submit = vi
      .fn()
      .mockRejectedValueOnce(
        new IncompleteShareCreation(
          phase,
          phase === 'frozen' ? fixed : undefined,
        ),
      )
      .mockResolvedValue(true)

    const { container } = render(
      <CreateForm
        formId='new-form'
        submitting={false}
        onSubmittingChange={vi.fn()}
        resumeId='resume'
        onCreate={submit}
      />,
    )

    fireEvent.click(screen.getByRole('radio', { name: '正式投递' }))
    fireEvent.submit(container.querySelector('form')!)

    fireEvent.click(
      await screen.findByRole('button', { name: '改用最新云端内容' }),
    )

    expect(submit).toHaveBeenCalledOnce()
    fireEvent.submit(container.querySelector('form')!)

    await waitFor(() =>
      expect(submit).toHaveBeenLastCalledWith(
        { kind: 'current' },
        expect.objectContaining({ restartFromCurrent: true }),
      ),
    )
  },
)

it.each([
  ['关闭再打开', '原稿'],
  ['换简历再切回', '最新'],
  ['改选历史版本再选最新', '原稿'],
  ['切换用途再返回', '最新'],
] as const)(
  '%s 后点击最新不能误发原稿，明确选择%s后才提交',
  async (scenario, choice) => {
    let draft = '原稿'
    const ports = creationPorts()

    ports.prepareFreeze.mockImplementation(
      async (resumeId, versionName, companyId) => ({
        displayName: draft,
        command: {
          operationId: crypto.randomUUID(),
          resumeId,
          versionName,
          companyId,
          snapshot: { ...source.snapshot, title: draft },
          projectionReferenceDate: '2026-12-11',
        },
      }),
    )

    ports.freezeSaved
      .mockRejectedValueOnce(Error('回执丢失'))
      .mockImplementation(async ({ command, displayName }) => ({
        ...frozen,
        snapshot: command.snapshot,
        displayName,
      }))

    ports.read.mockResolvedValue({ ...created, label: '新设置' })

    const createResumeShareRelease = bindReleaseCreation(ports)

    const store = createShareStore({
      currentOwner: () => 'owner',
      invalidateVersionPages: vi.fn(),
      listResumeShares: vi.fn(),
      readShareManagementPage: vi.fn(),
      readShareManagementCounts: vi.fn(),
      clearOptionPages: vi.fn(),
      loadCreation: async () => ({ createResumeShareRelease }),
      loadOwnerActions: vi.fn(),
      loadPublication: vi.fn(),
    })

    const form = (resumeId = 'resume', open = true) => (
      <CreateForm
        formId='recover'
        open={open}
        resumeId={resumeId}
        submitting={false}
        onSubmittingChange={vi.fn()}
        onCreate={async (selection, options) => {
          expect(selection.kind).toBe('current')

          await store.useShareStore
            .getState()
            .createRelease(
              resumeId,
              { selection, displayName: source.displayName },
              options,
            )

          return true
        }}
      />
    )

    const { container, rerender } = render(form())

    const click = async (role: string, name: string | RegExp) =>
      fireEvent.click(await screen.findByRole(role, { name }))

    const submit = () => fireEvent.submit(container.querySelector('form')!)

    await click('radio', '正式投递')
    submit()
    await screen.findByRole('alert')
    draft = '最新'

    if (scenario === '关闭再打开') {
      rerender(form('resume', false))
      rerender(form())
      await click('radio', '正式投递')
    } else if (scenario === '换简历再切回') {
      rerender(form('another'))
      rerender(form())
    } else if (scenario === '切换用途再返回') {
      await click('radio', '请人审阅')
      await click('radio', '正式投递')
    } else {
      await click('combobox', /分享版本/)
      await click('option', /投递版/)
      await click('combobox', /分享版本/)
      await click('option', /最新云端内容/)
    }

    expect(screen.queryByRole('alert')).toBeNull()

    expect(
      await screen.findByRole('combobox', { name: /最新云端内容/ }),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('链接名称'), {
      target: { value: '新设置' },
    })

    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '上次投递的版本尚未确认',
    )

    expect(ports.freezeSaved).toHaveBeenCalledOnce()
    expect(ports.prepareFreeze).toHaveBeenCalledOnce()
    expect(ports.insert).not.toHaveBeenCalled()

    if (choice === '原稿') {
      await click('button', '继续用原稿创建')
    } else {
      await click('button', '改用最新云端内容')
      submit()
    }

    await waitFor(() => expect(ports.insert).toHaveBeenCalledOnce())

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: '请人审阅' })).toBeChecked(),
    )

    const [first, next] = ports.freezeSaved.mock.calls.map(
      ([pending]) => pending.command,
    )

    expect(first.operationId === next.operationId).toBe(choice === '原稿')

    expect(ports.insert).toHaveBeenCalledWith(
      'resume',
      expect.objectContaining({
        displayName: choice,
        snapshot: expect.objectContaining({ title: choice }),
      }),
      expect.objectContaining({ label: '新设置' }),
    )
  },
)
