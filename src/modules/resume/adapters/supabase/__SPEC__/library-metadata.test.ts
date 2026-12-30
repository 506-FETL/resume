import { expect, it } from 'vitest'
import {
  db,
  changed,
  notify,
  result,
  reject,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { updateResumeLibraryMeta } from '../library-events'
import { readResumeDeletionImpact } from '../deletion'

const id = crypto.randomUUID()
const original = { display_name: ' 旧名 ', description: null }

const edit = (name: string) =>
  updateResumeLibraryMeta(id, { display_name: name, description: '' }, original)

it('云端改名只校验修改字段，保留原始空格作为前置条件并采用实际回执', async () => {
  await expect(edit('旧名')).resolves.toBeNull()
  expect(db.update).not.toHaveBeenCalled()

  const confirmed = {
    display_name: '新名',
    description: '另一窗口的描述',
    updated_at: 'r2',
  }

  result(confirmed)
  await expect(edit('新名')).resolves.toEqual(confirmed)

  expect(db.update).toHaveBeenCalledExactlyOnceWith({ display_name: '新名' })
  expect(db.eq).toHaveBeenCalledWith('display_name', ' 旧名 ')
  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(db.eq).toHaveBeenCalledWith('resume_id', id)

  expect(changed).toHaveBeenCalledExactlyOnceWith(id)
  expect(notify).toHaveBeenCalledOnce()
})

it('原值冲突、请求错误或不完整回执均不得刷新列表为成功', async () => {
  result(null)
  await expect(edit('新名')).rejects.toThrow('已变化')
  reject('offline')
  await expect(edit('新名')).rejects.toMatchObject({ message: 'offline' })
  result({ display_name: '新名' })
  await expect(edit('新名')).rejects.toThrow('未能确认')
  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

const impact = {
  versions: 2,
  shares: 1,
  comments: 3,
  jobs: 4,
}

it('确认删除只采纳目标简历的关联数量，无法核实时不补零', async () => {
  result({ [id]: impact, other: impact })

  const saved = await readResumeDeletionImpact('owner', [id, 'missing'])

  expect(saved).toEqual(new Map([[id, impact]]))

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith('prepare_resume_deletion', {
    p_owner: 'owner',
    p_resume_ids: [id, 'missing'],
  })

  reject('offline')

  await expect(readResumeDeletionImpact('owner', [id])).rejects.toThrow(
    '无法读取关联数据',
  )
})

it.each([
  { comments: -1 },
  { jobs: 0.5 },
  { shares: '0' },
  { versions: undefined },
])('拒绝不完整或无效的删除影响 %#', async (invalid) => {
  result({ [id]: { ...impact, ...invalid } })

  await expect(readResumeDeletionImpact('owner', [id])).rejects.toThrow(
    '无法核实关联数据',
  )

  expect(changed).not.toHaveBeenCalled()
})
