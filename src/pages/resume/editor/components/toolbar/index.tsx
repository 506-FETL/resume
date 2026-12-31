import { useEffect } from 'react'
import { useTemplateSwitchStore } from '../../template-switch/store'
import { FileDown, ListChecks } from 'lucide-react'
import {
  editorToolbarLayout,
  editorToolbarGroup,
  editorToolbarDivider,
} from '@/app/page-skeletons/editor-toolbar'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { cn } from '@/lib/utils'
import { DURATION } from '@/lib/motion'
import useResumeStore from '@/modules/resume/store/form'
import { usePreparationUiStore } from '../../preparation-store'
import { useResumeReviewStore } from '../../review-store'
import { useResumeCheckStore } from '../../store/checks'
import {
  CHECK_LEVELS,
  highestCheckSeverity,
} from '../../utils/check-presentation'
import ExportDialog from '../export'
import Preparation from '../preparation'
import { FontSettings } from './font-settings'
import { ResumeHistoryVersionDropdown } from './history-version-dropdown'
import { SpacingSettings } from './spacing-settings'
import TemplateSettings from './template-settings'

export function ResumeConfigToolbar() {
  const session = useResumeStore((s) => s.documentSessionId)

  const isMobile = useIsMobile()
  const reduced = useReducedMotion()
  const isToolbarLoading = useResumeStore((state) => !state.isInitialized)
  const panelOpen = usePreparationUiStore((state) => state.panelOpen)
  const setSlot = usePreparationUiStore((state) => state.setToolbarSlot)
  const reviewActive = useResumeReviewStore((state) => state.active)

  useEffect(
    () => () => {
      useTemplateSwitchStore.setState(useTemplateSwitchStore.getInitialState())
    },
    [session, reviewActive],
  )

  const editingDisabled = isToolbarLoading || reviewActive
  const requestChecks = useResumeCheckStore((state) => state.requestChecks)

  const issues = useResumeCheckStore((state) => state.issues)
  const count = issues.filter((issue) => !issue.resolved).length
  const severity = highestCheckSeverity(issues)

  return (
    <>
      {!isMobile && panelOpen && (
        <div
          data-editor-controls
          className='flex min-w-0 flex-1 px-2'
          ref={setSlot}
        />
      )}
      <div
        role='group'
        data-editor-controls
        aria-label='简历工具栏'
        className={`${editorToolbarLayout} @min-[17rem]/editor-toolbar:@max-[46rem]/editor-toolbar:[&_button]:size-9 @max-[17rem]/editor-toolbar:[&_button]:size-8 @max-[46rem]/editor-toolbar:[&_button]:shrink-0 @max-[46rem]/editor-toolbar:[&_button]:p-0 @max-[46rem]/editor-toolbar:[&_button>span]:hidden`}
      >
        {(isMobile || !panelOpen) && (
          <>
            <div
              role='group'
              aria-label='排版设置'
              className={editorToolbarGroup}
            >
              <SpacingSettings isMobile={isMobile} disabled={editingDisabled} />

              {!isMobile && (
                <FontSettings isMobile={false} disabled={editingDisabled} />
              )}

              <TemplateSettings
                isMobile={isMobile}
                disabled={editingDisabled}
              />
            </div>
            <Separator
              orientation='vertical'
              className={editorToolbarDivider}
            />
          </>
        )}
        <div role='group' aria-label='版本管理' className={editorToolbarGroup}>
          <ResumeHistoryVersionDropdown reviewActive={reviewActive} />
        </div>
        <Preparation isMobile={isMobile} />
        {(isMobile || !panelOpen) && (
          <Button
            variant='outline'
            size={isMobile ? 'icon' : 'sm'}
            disabled={editingDisabled}
            data-severity={severity}
            className={cn(
              '@min-[46rem]/editor-toolbar:min-w-22',
              severity && CHECK_LEVELS[severity].control,
            )}
            style={{ transitionDuration: `${reduced ? 0 : DURATION.fast}s` }}
            aria-label={`检查简历${count ? `，${count}项待查看` : ''}${severity ? `，包含${CHECK_LEVELS[severity].label}` : ''}`}
            onClick={() => requestChecks()}
          >
            <ListChecks data-icon='inline-start' />
            {!isMobile && <span>检查{count ? ` ${count}` : ''}</span>}
          </Button>
        )}
        <ExportDialog
          trigger={
            <Button
              aria-label='导出简历'
              size={isMobile ? 'icon' : 'sm'}
              disabled={isToolbarLoading || reviewActive}
            >
              <FileDown data-icon='inline-start' />
              {!isMobile && <span>导出</span>}
            </Button>
          }
        />
      </div>
    </>
  )
}
