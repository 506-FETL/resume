import { preloadTemplate } from '@/modules/resume/flows/preload-template'
import { useShallow } from 'zustand/react/shallow'
import { useCollaborationRoute, getCollaborationLoadKey } from './route'
import { backgroundFailure } from '@/lib/diagnostics'
import { useResumeLoaderCleanup, useResumeDeletion } from './lifecycle'
import { hasLoadedOwnerDocument, isActiveHost } from './reuse'
import { useEffect, useRef, useState } from 'react'
import {
  matchPath,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { toast } from 'sonner'
import { getUserDisplayName } from '@/modules/identity/flows/hooks/use-current-user'
import { sanitizeAppRedirect } from '@/modules/identity/application/auth/redirect'
import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import { useCollaborationStore } from '@/modules/collaboration/store/session'
import { isResumeNotFoundError } from '@/modules/resume/contracts/identity'
import useResumeConfigStore from '@/modules/resume/store/config'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useResumeStore from '@/modules/resume/store/form'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'

export function useResumeLoader() {
  const [loading, setLoading] = useState(true)
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const locationHashRef = useRef(location.hash)

  locationHashRef.current = location.hash

  const terminalActionKeyRef = useRef<string | null>(null)
  const loadedOwnerIdRef = useRef<string | null>(null)

  const { resumeId, setCurrentResume, clearCurrentResume } =
    useCurrentResumeStore(
      useShallow(({ resumeId, setCurrentResume, clearCurrentResume }) => ({
        resumeId,
        setCurrentResume,
        clearCurrentResume,
      })),
    )

  const loadResumeData = useResumeStore((state) => state.loadResumeData)
  const currentUser = useUserStore((state) => state.currentUser)
  const authStatus = useUserStore((state) => state.authStatus)

  const route = useCollaborationRoute(searchParams)
  const queryResumeId = searchParams.get('resumeId')

  const routeResumeId =
    route.kind === 'invite' || route.kind === 'host-recovery'
      ? route.resumeId
      : undefined

  const activeResumeId = routeResumeId ?? queryResumeId ?? resumeId ?? undefined
  const loadKey = getCollaborationLoadKey(route, activeResumeId)

  const collaborationAuthKey =
    route.kind === 'invite' || route.kind === 'host-recovery'
      ? `${authStatus}:${currentUser?.id ?? 'none'}`
      : 'owner'

  useResumeLoaderCleanup()

  // 处理 URL 参数切换简历
  useEffect(() => {
    if (queryResumeId && queryResumeId !== resumeId) {
      setCurrentResume(queryResumeId)
    }
  }, [resumeId, queryResumeId, setCurrentResume])

  useEffect(() => {
    let cancelled = false
    const isCurrentLoad = () => !cancelled

    // DashboardLayout 会在路由切换时保留退出动画中的 Editor。此时组件仍会收到新 location，
    // 必须在解析 query / 加载文档前停住，否则登录页的 redirect query 会被误判为 owner 路由。
    if (!matchPath('/resume/editor', location.pathname)) {
      return
    }

    const authState = useUserStore.getState()
    const authenticatedUser = authState.currentUser
    const authenticatedUserId = authenticatedUser?.id ?? null

    const authenticatedUserName = authenticatedUser
      ? getUserDisplayName(authenticatedUser) ||
        `用户-${authenticatedUser.id.slice(0, 6)}`
      : ''

    const runTerminalActionOnce = (key: string, action: () => void) => {
      const terminalKey = `${loadKey}:${key}`

      if (!isCurrentLoad() || terminalActionKeyRef.current === terminalKey)
        return

      terminalActionKeyRef.current = terminalKey
      action()
    }

    if (route.kind === 'invalid') {
      setLoading(false)

      runTerminalActionOnce('invalid', () => {
        toast.error('协作链接无效')
        navigate('/resume', { replace: true })
      })

      return
    }

    if (!activeResumeId) {
      setLoading(false)

      return
    }

    const ownerLoaded = hasLoadedOwnerDocument(
      activeResumeId,
      loadedOwnerIdRef.current,
    )

    // 房主开启和结束协作时只改变地址，保留现有文档和预览。
    if (
      ownerLoaded &&
      (route.kind === 'none' || isActiveHost(route, authState))
    ) {
      setLoading(false)

      return
    }

    const isCollaborationRoute =
      route.kind === 'invite' || route.kind === 'host-recovery'

    if (isCollaborationRoute && authState.authStatus === 'anonymous') {
      setLoading(true)

      runTerminalActionOnce('login', () => {
        const redirect = sanitizeAppRedirect(
          `${location.pathname}${location.search}${locationHashRef.current}`,
        )

        navigate(`/login?redirect=${encodeURIComponent(redirect)}`, {
          replace: true,
        })
      })

      return
    }

    if (
      isCollaborationRoute &&
      (!authenticatedUserId || authState.authStatus !== 'authenticated')
    ) {
      setLoading(true)

      return
    }

    useResumeConfigStore.getState().discardSpacingPreview()
    setLoading(true)

    let sessionActionReportedError = false

    const assertCurrentLoad = () => {
      if (!isCurrentLoad())
        throw new CollaborationOperationError('简历加载已被新的请求替代', {
          code: 'session_changed',
        })
    }

    const loadOwnerResume = async () => {
      await loadResumeData(activeResumeId, {
        preloadTemplate,
        source: { kind: 'owner' },
      })

      assertCurrentLoad()
      loadedOwnerIdRef.current = activeResumeId
    }

    const runLoad = async () => {
      try {
        if (route.kind === 'none') {
          await loadOwnerResume()

          // 同页切稿不触发卸载。原稿已保存、新稿已就绪后再释放旧协作。
          const session = useCollaborationStore.getState()

          if (session.resumeId && session.resumeId !== activeResumeId)
            await session.stopSharing({ silent: true, bestEffort: true })

          return
        }

        const userId = authenticatedUserId!

        const params = {
          sessionId: route.sessionId,
          resumeId: route.resumeId,
          userId,
          userName: authenticatedUserName,
        }

        try {
          await useCollaborationStore
            .getState()
            .joinSession(params, async (bootstrap) => {
              assertCurrentLoad()

              if (route.kind === 'host-recovery')
                throw new CollaborationOperationError(
                  '协作链接缺少共享文档信息',
                  { code: 'collaboration_document_missing' },
                )

              await loadResumeData(route.resumeId, {
                preloadTemplate,
                source: {
                  kind: 'collaboration',
                  documentUrl: route.documentUrl,
                  documentData: bootstrap.documentData,
                  sessionId: route.sessionId,
                },
              })

              assertCurrentLoad()
            })
        } catch (error) {
          // 主持注册也能新建房间。只有服务端确认邀请仍有效且属于本人时才能恢复。
          if (
            !(error instanceof CollaborationOperationError) ||
            error.code !== 'owner_must_host'
          )
            throw error

          assertCurrentLoad()

          if (!ownerLoaded) await loadOwnerResume()

          // 恢复失败由会话 store 提示。
          sessionActionReportedError = true
          await useCollaborationStore.getState().resumeHosting(params)

          return
        }

        assertCurrentLoad()

        loadedOwnerIdRef.current = null

        toast.info('已加入实时协作', { description: '正在与发起者同步内容' })
      } catch (error) {
        if (!isCurrentLoad()) return

        const { currentResumeId, pendingChanges } = useResumeStore.getState()

        if (
          route.kind === 'none' &&
          currentResumeId &&
          currentResumeId !== activeResumeId &&
          pendingChanges
        ) {
          const params = new URLSearchParams({ resumeId: currentResumeId })
          const session = useCollaborationStore.getState()

          if (session.isSharing && session.role === 'host' && session.sessionId)
            params.set('collabSession', session.sessionId)

          toast.error(
            `未能切换简历，${getErrorMessage(error, '请先保存当前简历')}`,
          )

          navigate(`?${params}`, { replace: true })

          return
        }

        if (
          isResumeNotFoundError(error) &&
          useCurrentResumeStore.getState().resumeId === activeResumeId
        )
          clearCurrentResume()

        runTerminalActionOnce('load-error', () => {
          if (!sessionActionReportedError) {
            toast.error(
              error instanceof CollaborationOperationError
                ? error.message
                : `加载简历失败，${getErrorMessage(error, '未知错误')}`,
            )
          }

          navigate('/resume', { replace: true })
        })
      } finally {
        if (isCurrentLoad()) setLoading(false)
      }
    }

    // StrictMode 会立即清理并重开 effect，避免同一邀请重复加入。
    queueMicrotask(() => {
      if (!isCurrentLoad()) return

      runLoad().catch(backgroundFailure.script)
    })

    return () => {
      cancelled = true
    }
  }, [
    activeResumeId,
    clearCurrentResume,
    collaborationAuthKey,
    loadKey,
    loadResumeData,
    location.pathname,
    location.search,
    navigate,
    route,
  ])

  useResumeDeletion(activeResumeId, currentUser)

  return {
    loading,
    currentUser,
    activeResumeId,
  }
}
