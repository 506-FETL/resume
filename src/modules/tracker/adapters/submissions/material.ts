import type { JobSubmissionMaterial } from '../../contracts/submissions'
import { invokeSubmission } from './invoke'

type PlatformMaterial = Extract<JobSubmissionMaterial, { kind: 'platform' }>

interface MaterialDecoders {
  template(manifest: unknown): PlatformMaterial['definition']
  snapshot(
    source: Partial<PlatformMaterial['snapshot']> | null | undefined,
  ): PlatformMaterial['snapshot']
}

export function createSubmissionMaterialReader(decode: MaterialDecoders) {
  return async function getJobSubmissionMaterial(
    id: string,
    revisionId?: string,
  ): Promise<JobSubmissionMaterial> {
    const data = await invokeSubmission({ id, revisionId, action: 'material' })

    if (!data || !['pending', 'platform', 'file'].includes(data.kind))
      throw new Error('无法读取投递材料，请重试')

    const common = {
      jdText: data.jdText,
      jdUpdatedAt: data.jdUpdatedAt,
      submittedOn: data.submittedOn,
      channel: data.channel,
      note: data.note,
    }

    if (data.kind === 'platform') {
      const definition = decode.template(data.templateManifest)

      return {
        ...common,
        kind: 'platform',
        snapshot: decode.snapshot(data.snapshot),
        definition,
        projectionReferenceDate: data.projectionReferenceDate,
      }
    }
    if (data.kind === 'file') {
      const file = await invokeSubmission({
        id,
        revisionId,
        action: 'download',
      })

      if (!(file instanceof Blob) || file.size !== data.fileSize)
        throw new Error('无法读取完整投递原件，请重试')

      return {
        ...common,
        kind: 'file',
        file: new Blob([file], { type: data.fileMime }),
        fileName: data.fileName,
        fileMime: data.fileMime,
        fileSize: data.fileSize,
      }
    }

    return { ...common, kind: 'pending' }
  }
}
