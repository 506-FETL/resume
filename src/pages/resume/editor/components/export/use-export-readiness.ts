import { useShallow } from 'zustand/react/shallow'
import useResumeExportStore from '@/modules/resume/store/export'

export function useExportReadiness() {
  const { documentState, sourceRef, handlePrint, isSourceCurrent } =
    useResumeExportStore(
      useShallow(
        ({ documentState, sourceRef, handlePrint, isSourceCurrent }) => ({
          documentState,
          sourceRef,
          handlePrint,
          isSourceCurrent,
        }),
      ),
    )

  const ready = documentState.status === 'ready' && !!isSourceCurrent?.()

  return {
    pdfReady: ready && !!handlePrint,
    wordReady: ready && !!sourceRef?.current,
    error: documentState.error,
  }
}
