import { useMemo } from 'react'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { PROFILE_GUIDES } from '@/modules/optimization/domain/preparation/const'
import { createProfileExample } from '@/modules/resume/creation/profile-example'
import type { ResumeProfile } from '@/modules/resume/creation/contracts/drafts'
import { cn } from '@/lib/utils'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'

export function CreationProfile() {
  const { profile, creation } = useCreationDraftStore((state) => state.draft)
  const patch = useCreationDraftStore((state) => state.patch)
  const reduced = useReducedMotion()
  const example = useMemo(() => createProfileExample(profile), [profile])
  const education = example.edu_background.items[0]
  const work = example.work_experience.items[0]
  const internship = example.internship_experience.items[0]
  const project = example.project_experience.items[0]

  return (
    <div className='space-y-4'>
      <div
        role='group'
        aria-label='求职阶段'
        className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'
      >
        {(Object.keys(PROFILE_GUIDES) as ResumeProfile[]).map((key) => (
          <Button
            key={key}
            type='button'
            variant='ghost'
            disabled={Boolean(creation)}
            aria-pressed={profile === key}
            onClick={() => patch({ profile: key })}
            className={cn(
              'min-w-0 px-0 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm sm:text-sm',
              reduced && 'transition-none',
            )}
          >
            {PROFILE_GUIDES[key].label}
          </Button>
        ))}
      </div>
      <AnimatedContent animationKey={profile}>
        <article
          aria-label='示例节选'
          className='space-y-5 rounded-xl border bg-background p-4 text-sm shadow-xs sm:p-6'
        >
          <header className='border-b pb-4'>
            <h3 className='text-lg font-semibold'>
              {example.job_intent.jobIntent}
            </h3>
            <p className='mt-1 text-xs leading-5 text-muted-foreground sm:text-sm'>
              {education.schoolName} · {education.professional} ·{' '}
              {education.degree}
            </p>
          </header>
          {[
            {
              label: internship ? '实习经历' : '工作经历',
              title: internship?.position ?? work?.position,
              body: internship?.internshipInfo ?? work?.workInfo,
            },
            {
              label: '项目经历',
              title: project.projectName,
              body: project.projectInfo,
            },
          ].map(({ label, title, body }) => (
            <section
              key={label}
              className='grid items-baseline gap-1.5 sm:grid-cols-[5rem_minmax(0,1fr)]'
            >
              <h4 className='text-xs text-muted-foreground sm:text-sm'>
                {label}
              </h4>
              <div className='space-y-1'>
                <p className='font-medium'>{title}</p>
                <p className='text-sm leading-6 text-foreground/75'>
                  {resumeHtmlToText(body)}
                </p>
              </div>
            </section>
          ))}
        </article>
      </AnimatedContent>
    </div>
  )
}
