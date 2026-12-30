import { Tabs } from 'radix-ui'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  demoRoles,
  storyExamples,
  type DemoRole,
} from '../feature-guide/story-example'

interface VersionDemoProps {
  role: DemoRole
  onRoleChange: (role: DemoRole) => void
}

export default function VersionDemo({ role, onRoleChange }: VersionDemoProps) {
  const reduced = useReducedMotion()

  return (
    <div
      className='version-desk'
      role='region'
      aria-label='柳如烟的示例简历'
      data-reduced-motion={reduced}
    >
      <div className='cover-artboard'>
        <svg
          className='cover-origin'
          viewBox='0 0 600 450'
          aria-hidden='true'
          strokeLinecap='round'
          strokeLinejoin='round'
        >
          <use href='#cover-back' />
          <use href='#cover-front' />
        </svg>

        <Tabs.Root
          className='cover-versions'
          value={role}
          onValueChange={(value) =>
            onRoleChange(value === 'frontend' ? 'frontend' : 'design')
          }
        >
          <Tabs.List aria-label='示例简历的岗位版本' className='cover-dividers'>
            {demoRoles.map((version) => (
              <Tabs.Trigger key={version} value={version}>
                {storyExamples[version].tab}
              </Tabs.Trigger>
            ))}
          </Tabs.List>

          <div className='story-sr'>
            {demoRoles.map((version) => (
              <Tabs.Content key={version} value={version} tabIndex={-1}>
                {storyExamples[version].job}，项目经历为
                {storyExamples[version].project.name}。
              </Tabs.Content>
            ))}
          </div>
        </Tabs.Root>
      </div>
    </div>
  )
}
