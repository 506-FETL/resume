import type { HistoryDataSlice } from './history-data/types'
import type { HistoryUiSlice } from './history-ui'

export type HistoryStoreState = HistoryDataSlice & HistoryUiSlice
