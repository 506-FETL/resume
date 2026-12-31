import { expect, it } from 'vitest'
import {
  db,
  result,
  reject,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import { assertCloudDerivation, readCloudResumeTree } from '../lineage'

function node(id: string, parent: string | null) {
  return {
    resume_id: id,
    parent_resume_id: parent,
    display_name: id,
    derived_status: 'ready',
    generated_at: 'now',
    match_rate: 0,
    jd_excerpt: '\u{1F3AF}前端',
  }
}

it('从当前简历向上找到根，按层读取子项，不重复获取会话或读取正文', async () => {
  const child = node('copy', 'root')
  const sibling = node('sibling', 'root')

  result(child)
  result(node('root', null))
  result([child, sibling])
  result([node('grandchild', 'copy')])

  const root = await readCloudResumeTree('copy', {
    maxDepth: 2,
    excerptLength: 2,
  })

  expect(root).toMatchObject({
    resumeId: 'root',
    jdSnippet: '\u{1F3AF}前',
    matchRate: 0,
    children: [
      {
        resumeId: 'copy',
        children: [{ resumeId: 'grandchild', children: [] }],
      },
      { resumeId: 'sibling', children: [] },
    ],
  })

  expect(db.in.mock.calls).toEqual([
    ['parent_resume_id', ['root']],
    ['parent_resume_id', ['copy', 'sibling']],
  ])

  expect(db.auth.getSession).not.toHaveBeenCalled()

  expect(db.select.mock.calls).toEqual(
    Array(4).fill([
      'resume_id,parent_resume_id,display_name,derived_status,generated_at:derived_metadata->>generatedAt,match_rate:derived_metadata->matchRate,jd_excerpt:resume_jd_excerpt',
    ]),
  )
})

it('云端原稿无权访问时不虚构节点', async () => {
  result(null)
  await expect(fetchVariantTree('missing')).rejects.toThrow('源简历不存在')
  expect(db.in).not.toHaveBeenCalled()
})

it('派生父链出现循环就停止，不把重复节点当作根稿', async () => {
  result(node('copy', 'parent'))
  result(node('parent', 'copy'))
  await expect(fetchVariantTree('copy')).rejects.toThrow('循环')
  expect(db.in).not.toHaveBeenCalled()
})

it('父稿消失时从可见子稿开始展示', async () => {
  result(node('copy', 'deleted'))
  result(null)
  result([])

  expect((await fetchVariantTree('copy')).root).toMatchObject({
    resumeId: 'copy',
    children: [],
  })
})

it('优化入口保留当前简历标识，后代最多读取五层', async () => {
  result(node('0', null))

  for (let depth = 1; depth <= 5; depth++)
    result([node(String(depth), String(depth - 1))])

  const tree = await fetchVariantTree('0')

  expect(tree.currentId).toBe('0')
  expect(tree.root.resumeId).toBe('0')
  expect(db.in).toHaveBeenCalledTimes(5)
})

it('云端由数据库核实完整父链，达到上限和网络错误分别处理，不能用展示树替代', async () => {
  result(null)
  await assertCloudDerivation('source')

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith('assert_resume_derivation', {
    p_parent: 'source',
  })

  reject('variant_depth_limit')
  await expect(assertCloudDerivation('source')).rejects.toThrow('派生层级上限')
  reject('unavailable')

  await expect(assertCloudDerivation('source')).rejects.toThrow(
    '无法核实简历的派生关系',
  )

  expect(db.from).not.toHaveBeenCalled()
})
