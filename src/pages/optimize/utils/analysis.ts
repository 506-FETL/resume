import type { AnalysisStatus, AtsProgress } from '../types'

const steps: { label: string; stages: AnalysisStatus[] }[] = [
  { label: '上传本地简历', stages: ['uploading'] },
  { label: '读取简历', stages: ['fetching'] },
  { label: '分析简历内容', stages: ['sending', 'thinking'] },
  { label: '生成检测报告', stages: ['generating', 'received'] },
  { label: '保存报告', stages: ['saving'] },
]

export function analysisSteps({ offline, status, failedStep }: AtsProgress) {
  const visible = offline ? steps : steps.slice(1)

  const current =
    status === 'complete'
      ? visible.length
      : visible.findIndex((step) => step.stages.includes(failedStep ?? status))

  return visible.map(
    ({ label }, index) =>
      ({
        label,
        state:
          index < current
            ? 'complete'
            : index !== current
              ? 'pending'
              : failedStep
                ? 'failed'
                : 'active',
      }) as const,
  )
}
