import { PaperMark } from '../home/components/cover-marks'
import type { Guide } from './content'
import { navigation } from './navigation'

export function GuideBody({
  page,
  trail,
}: {
  page: Guide
  trail: typeof navigation
}) {
  return (
    <>
      <header className='mast'>
        <div className='wrap'>
          <a className='brand' href='/'>
            <PaperMark />
            GResume
          </a>
          <nav aria-label='简历指南'>
            {navigation.map((item) => (
              <a
                href={item.path}
                key={item.path}
                aria-current={page.path === item.path ? 'page' : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <a className='workspace' href='/workspace'>
            进入工作台 ↗
          </a>
        </div>
      </header>
      <main className='wrap'>
        <nav className='trail' aria-label='面包屑'>
          {trail.map((item, i) =>
            i === trail.length - 1 ? (
              <span aria-current='page' key={item.path}>
                {item.label}
              </span>
            ) : (
              <a key={item.path} href={item.path}>
                {item.label}
              </a>
            ),
          )}
        </nav>
        <h1>{page.heading}</h1>
        <p className='intro'>{page.intro}</p>
        {page.content}
      </main>
      <footer>
        <div className='wrap'>
          <a className='brand' href='/'>
            <PaperMark />
            GResume
          </a>
          <nav aria-label='相关指南'>
            {navigation
              .filter((item) => item.path !== page.path)
              .map((item) => (
                <a key={item.path} href={item.path}>
                  {item.label}
                </a>
              ))}
          </nav>
        </div>
      </footer>
    </>
  )
}
