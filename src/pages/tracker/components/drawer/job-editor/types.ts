import type { AddJobController } from '../add-job/types'
import type { useEditJob } from '../edit-form/use-edit-job'

export type EditorModel = AddJobController | ReturnType<typeof useEditJob>
