import { createRoot } from 'react-dom/client'
import * as Automerge from '@automerge/automerge'
import { workExperienceFormSchema } from '@/modules/resume/contracts/schema/form/experience/workExperience'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import { useResumeFieldForm } from '@/pages/resume/editor/components/forms/hooks/use-resume-field-form'
import { applyWriteOpsDefault } from '@/modules/resume/adapters/automerge/document/operations/apply-write-ops'
import type { WorkingDocument } from '@/modules/resume/adapters/open-document'
import useResumeStore, { type ResumeState } from '@/modules/resume/store/form'

const key = 'work_experience'
let doc: Automerge.Doc<WorkingDocument>
const project = () => normalizeResumeSection(key, doc[key])

function WorkForm() {
  const { form, move, remove, fields, sync } = useResumeFieldForm({
    fieldName: key,
    schema: workExperienceFormSchema,
    storeFormData: project(),
    arrayFieldName: 'items',
  })

  return (
    <>
      {sync}
      <button onClick={() => move(0, 1)}>交换顺序</button>
      <button onClick={() => remove(0)}>删除首项</button>
      {fields.map((item, i) => (
        <label key={item.id}>
          {item.companyName}
          <input {...form.register(`items.${i}.position`)} />
        </label>
      ))}
    </>
  )
}

// 每一页持有独立的 Automerge actor，仅在测试指定的时机交换文档。
const peer = {
  open(bytes: number[]) {
    doc = Automerge.load(new Uint8Array(bytes))

    const manager = {
      change(update: (value: WorkingDocument) => void) {
        doc = Automerge.change(doc, update)
      },
      applyWriteOps: applyWriteOpsDefault,
    }

    useResumeStore.setState({
      mode: 'online',
      currentResumeId: doc._metadata.resumeId,
      work_experience: project(),
      docManager: manager as ResumeState['docManager'],
      capturePersistRequest: () => null,
    })

    createRoot(document.querySelector('main')!).render(<WorkForm />)
  },
  save() {
    const failed = useResumeStore.getState().syncError

    if (failed) throw new Error(failed)

    return Array.from(Automerge.save(doc))
  },
  merge(bytes: number[]) {
    doc = Automerge.merge(
      doc,
      Automerge.load<WorkingDocument>(new Uint8Array(bytes)),
    )

    useResumeStore.setState({ work_experience: project() })
  },
  heads() {
    return Automerge.getHeads(doc).sort()
  },
}

declare global {
  interface Window {
    peer: typeof peer
  }
}
window.peer = peer
