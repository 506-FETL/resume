import { currentRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import {
  planFieldEdits,
  type FieldEditPlan,
  type ResumeFieldEdit,
} from '../../domain/field-edits'
import type { ResumeSchema } from '../../contracts/schema/form'
import { normalizeResumeFormData } from '../../contracts/schema/normalize'
import { ensureResumeSectionEntryIds } from '../../contracts/schema/entry-id'
import { setLeaf } from './set-leaf'

interface FieldWritePorts {
  online(): Promise<
    (id: string, plan: FieldEditPlan) => Promise<Partial<ResumeSchema>>
  >
  offline(): Promise<
    (
      id: string,
      update: (latest: unknown) => Partial<ResumeSchema>,
    ) => Promise<unknown>
  >
}

export function createResumeFieldWriter(ports: FieldWritePorts) {
  return async function writeResumeFields(
    target: {
      resumeId: string
      resumeType: 'online' | 'offline'
      resume: ResumeSchema
    },
    edits: ResumeFieldEdit[],
    current: () => boolean,
  ) {
    const plan = planFieldEdits(edits)

    if (target.resumeType === 'online') {
      if (!current()) return

      await currentRichTextSession(target.resumeId)?.end(false)

      const sync = await ports.online()

      if (!current()) return

      const patch = await sync(target.resumeId, plan)

      return { ...target.resume, ...patch }
    }

    const update = await ports.offline()

    if (!current()) return

    let saved: ResumeSchema | undefined

    await update(target.resumeId, (latest) => {
      if (!current()) throw new Error('登录状态已改变，请重新操作')

      const resume = normalizeResumeFormData(latest)
      const sections = new Set<string>()

      for (const { path, after } of plan.pending(resume)) {
        sections.add(path[0])
        setLeaf(resume, path, after)
      }

      saved = resume

      // 字段替换可能包含全新的条目，只给实际修改的栏目补标识。
      return Object.fromEntries(
        plan.keys
          .filter((key) => sections.has(key))
          .map((key) => [key, ensureResumeSectionEntryIds(key, resume[key])]),
      )
    })

    if (!saved) throw new Error('未能确认简历已保存')

    return saved
  }
}
