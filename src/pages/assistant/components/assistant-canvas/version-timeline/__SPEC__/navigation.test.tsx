// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { db } from '@/lib/transport/supabase/__SPEC__/query-client'
import assistant from '@/modules/assistant/store'
import current from '@/modules/resume/store/current'
import VersionTimeline from '..'

afterEach(() => {
  cleanup()
  assistant.getState().setPreviewResumeId(null)
  current.getState().clearCurrentResume()
})

it('离线简历禁用历史入口，云端简历按预览编号直接打开历史页', () => {
  const id = crypto.randomUUID()

  assistant.getState().setPreviewResumeId('local-preview')

  render(
    <MemoryRouter>
      <Routes>
        <Route path='/' element={<VersionTimeline />} />
        <Route path='/history' element={<h1>版本记录</h1>} />
      </Routes>
    </MemoryRouter>,
  )

  expect(screen.getByRole('button')).toBeDisabled()
  act(() => assistant.getState().setPreviewResumeId(id))
  fireEvent.click(screen.getByRole('button', { name: '打开历史版本' }))
  expect(db.from).not.toHaveBeenCalled()
  expect(current.getState().resumeId).toBe(id)
  expect(screen.getByRole('heading')).toHaveTextContent('版本记录')
})
