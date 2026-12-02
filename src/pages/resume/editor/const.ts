import type { ComponentType, ComponentProps, ReactNode } from 'react'
import { loadComponent } from '@/lib/load-component'
import useResumeStore from '@/store/resume/form'
import type { Item } from './types'
import type { ORDERType } from '@/lib/schema'
import {
  Award,
  Briefcase,
  Building2,
  Code2,
  GraduationCap,
  Heart,
  Lightbulb,
  MessageSquare,
  School,
  Trophy,
  UserCheck,
  UserRound,
} from 'lucide-react'
import {
  DescriptionFormSkeleton,
  EntryFormSkeleton,
  GridFormSkeleton,
} from './components/forms/section-skeleton'
import { createElement } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'

function deferForm(
  loader: () => Promise<{ default: ComponentType<{ className?: string }> }>,
  label: string,
  fallback: ReactNode | (() => ReactNode),
) {
  return createDeferredComponent(
    loadComponent(loader, 'default'),
    label,
    fallback,
    { wrapFallback: false },
  )
}

function entryPlaceholder(
  section: ComponentProps<typeof EntryFormSkeleton>['section'],
  label: string,
) {
  return () =>
    createElement(EntryFormSkeleton, {
      section,
      label,
      count: useResumeStore.getState()[section].items?.length ?? 1,
    })
}

const ApplicationInfoForm = deferForm(
  () => import('./components/forms/application-info'),
  '报考信息',
  createElement(GridFormSkeleton, {
    label: '报考信息',
    section: 'application_info',
  }),
)

const BasicResumeForm = deferForm(
  () => import('./components/forms/basic-resume'),
  '基本信息',
  createElement(GridFormSkeleton, { label: '基本信息', section: 'basics' }),
)

const CampusExperienceForm = deferForm(
  () => import('./components/forms/campus-experience'),
  '校园经历',
  entryPlaceholder('campus_experience', '校园经历'),
)

const EduBackgroundForm = deferForm(
  () => import('./components/forms/edu-background'),
  '教育背景',
  entryPlaceholder('edu_background', '教育背景'),
)

const HobbiesForm = deferForm(
  () => import('./components/forms/hobbies'),
  '兴趣爱好',
  createElement(DescriptionFormSkeleton, { label: '兴趣爱好', tags: '爱好' }),
)

const HonorsCertificatesForm = deferForm(
  () => import('./components/forms/honors-certificates'),
  '荣誉证书',
  createElement(DescriptionFormSkeleton, { label: '荣誉证书', tags: '证书' }),
)

const InternshipExperienceForm = deferForm(
  () => import('./components/forms/internship-experience'),
  '实习经验',
  entryPlaceholder('internship_experience', '实习经验'),
)

const JobIntentForm = deferForm(
  () => import('./components/forms/job-intent'),
  '求职意向',
  createElement(GridFormSkeleton, { label: '求职意向', section: 'job_intent' }),
)

const ProjectExperienceForm = deferForm(
  () => import('./components/forms/project-experience'),
  '项目经验',
  entryPlaceholder('project_experience', '项目经验'),
)

const SelfEvaluationForm = deferForm(
  () => import('./components/forms/self-evaluation'),
  '自我评价',
  createElement(DescriptionFormSkeleton, { label: '自我评价' }),
)

const SkillSpecialtyForm = deferForm(
  () => import('./components/forms/skill-specialty'),
  '技能特长',
  createElement(DescriptionFormSkeleton, { label: '技能特长', tags: '技能' }),
)

const WorkExperienceForm = deferForm(
  () => import('./components/forms/work-experience'),
  '工作经历',
  entryPlaceholder('work_experience', '工作经历'),
)

export const ITEMS: Item<ORDERType>[] = [
  {
    id: 'basics',
    label: '基本信息',
    icon: createElement(UserRound),
    content: createElement(BasicResumeForm),
  },
  {
    id: 'job_intent',
    label: '求职意向',
    icon: createElement(Briefcase),
    content: createElement(JobIntentForm),
  },
  {
    id: 'application_info',
    label: '报考信息',
    icon: createElement(School),
    content: createElement(ApplicationInfoForm),
  },
  {
    id: 'edu_background',
    label: '教育背景',
    icon: createElement(GraduationCap),
    content: createElement(EduBackgroundForm),
  },
  {
    id: 'work_experience',
    label: '工作经历',
    icon: createElement(Building2),
    content: createElement(WorkExperienceForm),
  },
  {
    id: 'internship_experience',
    label: '实习经验',
    icon: createElement(UserCheck),
    content: createElement(InternshipExperienceForm),
  },
  {
    id: 'campus_experience',
    label: '校园经历',
    icon: createElement(Trophy),
    content: createElement(CampusExperienceForm),
  },
  {
    id: 'project_experience',
    label: '项目经验',
    icon: createElement(Code2),
    content: createElement(ProjectExperienceForm),
  },
  {
    id: 'skill_specialty',
    label: '技能特长',
    icon: createElement(Lightbulb),
    content: createElement(SkillSpecialtyForm),
  },
  {
    id: 'honors_certificates',
    label: '荣誉证书',
    icon: createElement(Award),
    content: createElement(HonorsCertificatesForm),
  },
  {
    id: 'self_evaluation',
    label: '自我评价',
    icon: createElement(MessageSquare),
    content: createElement(SelfEvaluationForm),
  },
  {
    id: 'hobbies',
    label: '兴趣爱好',
    icon: createElement(Heart),
    content: createElement(HobbiesForm),
  },
]
