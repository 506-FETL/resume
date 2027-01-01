import { backgroundFailure } from '@/lib/diagnostics'
import type { ReadingZoom } from './components/reading-toolbar'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { createDeferredComponent } from '@/components/deferred-content'
import AnimatedContent from '@/components/motion/animated-content'
import { RouteSkeleton } from '@/app/route-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { loadComponent } from '@/lib/loading/load-component'
import CenteredMessage from './components/centered-message'
import { useShareView } from './hooks/use-share-view'

const ReadingDocument = createDeferredComponent(
  loadComponent(
    () => import('./components/reading-document'),
    'ReadingDocument',
  ),
  '简历阅读区',
  <RouteSkeleton pathname='/share/view/loading' />,
  { wrapFallback: false },
)

function prepareDocument() {
  ReadingDocument.preload().catch(backgroundFailure.script)
}

export default function ResumeSharePage() {
  const { token } = useParams<{ token: string }>()

  const { state, load, refreshCommentAccess } = useShareView(
    token,
    prepareDocument,
  )

  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [readingZoom, setReadingZoom] = useState<ReadingZoom>('fit')

  useEffect(() => {
    setPassword('')
    setCommentsOpen(false)
  }, [token])

  const handleCommentAccessInvalidated = useCallback(() => {
    load(undefined, true).catch(backgroundFailure.request)
  }, [load])

  const handleSubmitPassword = async () => {
    setSubmitting(true)

    try {
      const result = await load(password.trim()).catch(
        backgroundFailure.request,
      )

      if (result && !result.needPassword) setPassword('')
    } finally {
      setSubmitting(false)
    }
  }

  const renderContent = () => {
    if (state.phase === 'loading') {
      return <RouteSkeleton pathname='/share/view/loading' />
    }

    if (state.phase === 'error') {
      return (
        <CenteredMessage
          title='暂时无法加载简历'
          text='连接失败，请检查网络后重试。'
        >
          <Button
            variant='outline'
            onClick={() => load().catch(backgroundFailure.request)}
          >
            重新加载
          </Button>
        </CenteredMessage>
      )
    }

    if (state.phase === 'unavailable') {
      return (
        <CenteredMessage
          title='链接不可用'
          text='该分享链接不存在、已关闭或已过期。请联系分享者获取新的链接。'
        />
      )
    }

    if (state.phase === 'password') {
      return (
        <div className='flex min-h-dvh items-center justify-center bg-muted/30 p-6'>
          <div className='flex w-full max-w-sm flex-col gap-4 rounded-2xl border bg-background p-6 shadow-lg'>
            <h1 className='text-lg font-semibold'>需要访问密码</h1>
            <Input
              type='password'
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !submitting && password.trim())
                  handleSubmitPassword().catch(backgroundFailure.request)
              }}
              placeholder='访问密码'
              aria-label='访问密码'
              autoComplete='current-password'
              autoFocus
            />
            <AnimatedContent
              animationKey={
                state.error
                  ? 'error'
                  : state.rateLimited
                    ? 'limited'
                    : state.wrong
                      ? 'wrong'
                      : 'none'
              }
              className='empty:hidden'
            >
              {state.error && (
                <p role='alert' className='text-sm text-destructive'>
                  {state.error}
                </p>
              )}
              {state.rateLimited && (
                <p role='alert' className='text-sm text-destructive'>
                  尝试过于频繁，请稍后再试。
                </p>
              )}
              {!state.rateLimited && state.wrong && (
                <p role='alert' className='text-sm text-destructive'>
                  密码错误，请重试。
                </p>
              )}
            </AnimatedContent>
            <Button
              onClick={handleSubmitPassword}
              disabled={submitting || !password.trim()}
            >
              {submitting ? '验证中…' : '查看简历'}
            </Button>
          </div>
        </div>
      )
    }

    return (
      <ReadingDocument
        state={state}
        readingZoom={readingZoom}
        setReadingZoom={setReadingZoom}
        commentsOpen={commentsOpen}
        setCommentsOpen={setCommentsOpen}
        refreshCommentAccess={refreshCommentAccess}
        onAccessInvalidated={handleCommentAccessInvalidated}
      />
    )
  }

  return (
    <AnimatedContent animationKey={state.phase}>
      {renderContent()}
    </AnimatedContent>
  )
}
