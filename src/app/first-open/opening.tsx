import { MemoryRouter } from 'react-router-dom'
import { DashboardOpening } from '@/app/layout/workspace/dashboard-opening'
import { PageLayout } from '@/components/layout/page-layout'
import GettingStarted from '@/modules/workspace/dashboard/getting-started'
import { DashboardLayout } from '@/modules/workspace/dashboard/layout'
import { paths } from '@/routes/policy'
import { LibraryHeading, LibraryStart } from './library'
import { libraryLayout } from './library-layout'

function LibraryOpening() {
  return (
    <PageLayout className={libraryLayout.page}>
      <div className='shrink-0'>
        <div className={libraryLayout.header}>
          <LibraryHeading />
        </div>
      </div>
      <div
        role='region'
        aria-label='创建第一份简历'
        aria-busy={false}
        tabIndex={-1}
        className={libraryLayout.results}
      >
        <div className={libraryLayout.empty}>
          <div className={libraryLayout.intro}>
            <LibraryStart isAuthenticated={false} />
          </div>
        </div>
      </div>
    </PageLayout>
  )
}

export function FirstResumeOpening({ library }: { library: boolean }) {
  return (
    <div
      className='h-dvh'
      style={{
        fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
      }}
    >
      <MemoryRouter initialEntries={[library ? paths.library : paths.home]}>
        <DashboardOpening>
          {library ? (
            <LibraryOpening />
          ) : (
            <PageLayout>
              <DashboardLayout
                recent={<GettingStarted isAuthenticated={false} />}
              />
            </PageLayout>
          )}
        </DashboardOpening>
      </MemoryRouter>
    </div>
  )
}
