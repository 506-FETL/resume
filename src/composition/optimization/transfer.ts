import { prepareTransferTarget as prepare } from '@/modules/optimization/application/transfer'
import {
  prepareOfflineTransfer,
  updatePreparation,
} from '@/modules/optimization/adapters/preparation/storage'
import { derivedEvidence, flushPendingEvidence } from './evidence'

export const prepareTransferTarget = prepare.bind(null, {
  derivedEvidence,
  flushPendingEvidence,
  prepareOfflineTransfer,
  updatePreparation,
})
