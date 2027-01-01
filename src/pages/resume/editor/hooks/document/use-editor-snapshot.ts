import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { getFormPayload } from '@/modules/resume/domain/snapshot'
import useResumeStore from '@/modules/resume/store/form'
import useResumeConfigStore from '@/modules/resume/store/config'

export function useEditorContent() {
  return useResumeStore(
    useShallow((state) => ({
      currentResumeId: state.currentResumeId,
      type: state.type,
      templateBinding: state.templateBinding,
      basics: state.basics,
      job_intent: state.job_intent,
      application_info: state.application_info,
      edu_background: state.edu_background,
      work_experience: state.work_experience,
      internship_experience: state.internship_experience,
      campus_experience: state.campus_experience,
      project_experience: state.project_experience,
      skill_specialty: state.skill_specialty,
      honors_certificates: state.honors_certificates,
      self_evaluation: state.self_evaluation,
      hobbies: state.hobbies,
      order: state.order,
      visibility: state.visibility,
    })),
  )
}

// 只订阅已提交的外观和正文，切换栏目、保存进度或试调间距不会使检查与模板预览失效。
export function useEditorSnapshot(enabled = true) {
  const content = useEditorContent()

  const appearance = useResumeConfigStore(
    useShallow(({ font, spacing, theme }) => ({ spacing, font, theme })),
  )

  return useMemo(
    () => (enabled ? { ...getFormPayload(content), ...appearance } : null),
    [content, appearance, enabled],
  )
}
