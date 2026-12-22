import { expect, it } from 'vitest'
import { confirmResumeSave } from '../save-receipt'

const saved = {
  resume_id: 'resume',
  updated_at: '2026-12-21T10:30:00+08:00',
  display_name: '原稿',
  description: null,
  type: 'default',
}

it('配置提交必须收到本简历的有效保存时间，单独写文档可以没有时间', () => {
  expect(confirmResumeSave(saved, 'resume', true)).toEqual(saved)

  const documentOnly = { ...saved, updated_at: null }

  expect(confirmResumeSave(documentOnly, 'resume', false)).toEqual(documentOnly)

  for (const invalid of [
    null,
    {},
    documentOnly,
    { ...saved, resume_id: 'other' },
    { ...saved, updated_at: '错误时间' },
  ]) {
    expect(() => confirmResumeSave(invalid, 'resume', true)).toThrow('保存结果')
  }
})
