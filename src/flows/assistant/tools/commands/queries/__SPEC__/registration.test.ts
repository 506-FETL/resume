import { expect, test, vi } from 'vitest'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'

vi.mock('@/modules/assistant/application/agent/tool-registry', () => ({
  registerTool: vi.fn(),
}))

vi.mock('@/composition/identity/profile', () => ({}))
vi.mock('@/composition/optimization/lineage', () => ({}))
vi.mock('@/composition/optimization/reports', () => ({}))
vi.mock('@/composition/resume/history/versions', () => ({}))
vi.mock('@/composition/template/catalog', () => ({}))

test('导入查询定义不访问数据源，首次装配按顺序注册一次并保留只读权限', async () => {
  await import('../session')
  await import('../cloud-resume')
  await import('../templates')

  expect(registerTool).not.toHaveBeenCalled()

  await import('..')
  await import('..')

  const tools = vi.mocked(registerTool).mock.calls.map(([tool]) => tool)

  expect(tools.map(({ name, policy }) => [name, policy.scope])).toEqual([
    ['get_current_time', 'builtin'],
    ['get_user_profile', 'account'],
    ['get_ats', 'account'],
    ['get_variant_tree', 'account'],
    ['list_templates', 'account'],
    ['list_resume_versions', 'account'],
  ])

  for (const tool of tools) {
    expect(tool.mode).toBe('read')
    expect(tool.policy.confirmation).toBe('none')
  }
})
