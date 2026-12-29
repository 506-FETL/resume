// 同一入口需要的模块按目录归组。提前发现的轻量入口优先匹配，其余由 Rollup 拆分。
export const workspaceGroups: Record<string, RegExp[]> = {
  'ui-core': [/^lib\/motion$/, /^hooks\/rendering\/use-reduced-motion$/],
  'common-ui': [
    /^components\/ui\/button$/,
    /^lib\/(utils|styles\/merge-classes)$/,
  ],
  'user-state': [
    /^modules\/identity\/store(?:\/|$)/,
    /^modules\/\w+\/(application|adapters)\/changes$/,
    /^modules\/resume\/(application\/(read-events|initialization-handoff)|adapters\/automerge\/initialization|store\/current|library\/application\/recent-cards)$/,
    /^modules\/share\/store\/quick-dialog$/,
    /^(app\/runtime\/workspace\/project-changes|lib\/data\/observers)$/,
  ],
  'first-resume': [
    /^app\/(runtime\/workspace\/start\/|first-open\/handoff$)/,
    /^modules\/(workspace\/contracts\/dashboard-query|resume\/library\/store\/selection\/empty)$/,
    /^routes\/workspace\/first-resume$/,
  ],
  'workspace-session': [
    /^modules\/identity\/flows\/components\/auth-session(\/subscription)?$/,
    /^modules\/identity\/adapters\/supabase\/(profile|isolated-auth|events)$/,
    /^lib\/transport\/supabase\/(client|session)$/,
    /^(app\/integrations\/github-stars|modules\/resume\/adapters\/supabase\/read-owned-row)$/,
  ],
  // 抽屉仅在触摸导航时下载，预取模块不应静态导入它。
  drawer: [/^components\/ui\/(drawer|sidebar\/mobile-sidebar)$/],
  'dropdown-menu': [
    /^components\/ui\/(dropdown-menu|avatar)$/,
    /^modules\/identity\/flows\/components\/current-user-avatar$/,
  ],
  dialog: [/^components\/ui\/dialog$/, /^lib\/a11y\/dialog-focus$/],
  popper: [/^lib\/motion-behaviors\/popper-animation$/],
  collapsible: [/^components\/ui\/collapsible$/],
  'workspace-ui': [
    /^components\/ui\/sidebar\//,
    /^components\/ui\/(portal-container|breadcrumb|spinner(?:\.css)?|alert|input(-group)?|tabs|textarea|skeleton|badge|separator|animated-theme-toggler)$/,
    /^components\/(page-loading|theme-provider|deferred-content|deferred-dialog|loading-skeleton|layout\/page-layout|motion\/(animated-content|presence-item))\b/,
    /^app\/(page-skeletons\/|route-skeleton|workspace-intro|first-open\/library-|navigation\/hooks\/use-breadcrumbs)/,
    /^app\/layout\/(auth-layout|sidebar-preference|workspace\/(header\/header-layout|navigation\/const))$/,
    /^hooks\/\w+\/use-(dialog-opener|shared-layout-id|delayed-busy|preloaded-component|mobile|debounce)$/,
    /^modules\/workspace\/dashboard\/(layout|skeleton)\b/,
    /^modules\/identity\/(ui\/profile\/|flows\/components\/auth-form\/layout)/,
    /^modules\/template\/flows\/catalog\/components\/gallery-layout\b/,
    /^modules\/model\/(store\/upgrade-dialog|flows\/components\/quota\/(scale\.css|const|skeleton))$/,
    /^modules\/experience\/(flows\/(library\/library-controls|original-preview\/placeholder)|ui\/appearance)$/,
    /^modules\/(assistant\/store\/preferences\/|share\/flows\/(reading-layout|const)$)/,
    /^modules\/(tracker\/ui\/status|optimization\/ui\/workspace\/layout|resume\/ui\/history\/layout\.css)$/,
  ],
  'library-dialogs': [
    /^pages\/resume\/components\/((delete|edit)-resume-dialog|resume-card\/(dialogs|preview-dialog))$/,
  ],
  'library-card': [
    /^pages\/resume\/components\/resume-card(?:\/(card-actions|variant-details))?$/,
  ],
  'navigation-state': [
    /^routes\/(assistant\/navigation|updates\/changelog-release)$/,
    /^(app\/updates\/use-changelog-status|store\/changelog|modules\/identity\/flows\/hooks\/use-current-user)$/,
  ],
  'dashboard-data': [
    /^modules\/workspace\/(adapters\/(?!changes$)|application\/|domain\/week|contracts\/read-error)/,
    /^modules\/resume\/adapters\/indexeddb\/dashboard$/,
    /^pages\/index\/(store|opening-cards|recent-cards|utils|hooks\/dashboard-insights\/(resource-store|jobs|resources))$/,
  ],
  'ats-summary': [
    /^modules\/tracker\/(contracts\/follow-up|domain\/process\/(business-date|status|follow-up))$/,
    /^modules\/optimization\/(contracts\/suggestion-values|domain\/ats\/(constants|rating|result\/values))$/,
  ],
  'offline-resumes': [
    /^modules\/resume\/contracts\/(schema\/(resume-type|template-binding)|fields)$/,
    /^modules\/resume\/adapters\/indexeddb\/(storage\/database|read-model)$/,
  ],
  'resume-cards': [
    /^modules\/resume\/(creation\/hooks\/use-creation-dialog|adapters\/automerge\/document-loader|contracts\/persisted-fields)$/,
    /^(modules\/optimization\/adapters\/preparation\/storage|lib\/data\/preparation-database)$/,
    /^(routes\/tracker\/job-context-url|utils\/date|components\/ui\/empty)$/,
  ],
  'resume-scope': [
    /^(lib\/transport\/supabase\/resume-relations|modules\/resume\/adapters\/supabase\/scope-reads)$/,
  ],
  'resume-list-data': [
    /^modules\/resume\/(contracts\/catalog|domain\/(section|metadata)|library\/application\/commands)$/,
    /^modules\/resume\/adapters\/supabase\/(catalog\/library|library-events)$/,
    /^modules\/resume\/adapters\/indexeddb\/(queries|options|summaries|ordered-keys|library-index)$/,
    /^utils\/error$/,
  ],
  'form-fields': [
    /^components\/ui\/(field|label)$/,
    /^modules\/identity\/(application\/auth\/redirect|flows\/hooks\/use-redirect)$/,
  ],
  'job-context-data': [
    /^app\/job-context\/bar$/,
    /^modules\/tracker\/((store|application)\/job-context|store\/account-scope|adapters\/process-error|contracts\/errors)$/,
  ],
  'template-definition': [
    /^modules\/template\/domain\/(declarative\/|definition-schema|share)/,
  ],
  'template-source': [
    /^modules\/template\/adapters\/source(\/resources\/(assets|resource-envelope)|\/transport\/remote|\/catalog\/preview-url)?$/,
  ],
  'template-store': [/^modules\/template\/store(?:\/|$)/],
  'resume-schema': [/^modules\/resume\/(contracts\/schema\/|domain\/fields$)/],
  'resume-file': [
    /^lib\/media\/(text\/|pdf-document$)/,
    /^modules\/(import\/domain\/types|experience\/domain\/extract-text)$/,
  ],
  'template-identity': [/^modules\/template\/contracts\/identity$/],
  // 读取器和模板校验共用这些轻量契约，无需提前下载完整的模板引擎。
  'template-contracts': [
    /^modules\/template\/(contracts\/(definition|errors)|domain\/errors)$/,
  ],
  'query-cache': [/^lib\/data\/query-client$/],
  'file-upload': [/^components\/ui\/file-upload\//],
}

const groups = Object.entries(workspaceGroups)

export function workspaceSourceChunk(pathname: string) {
  const file = pathname.replace(/(?:\/index)?\.tsx?$/, '')

  if (file === 'components/ui/sidebar/mobile-sidebar/load') return
  if (
    file === 'modules/template/store/gallery-catalog' ||
    file === 'modules/template/store/images'
  )
    return
  if (file === 'lib/media/text/blocks') return

  return groups.find(([, patterns]) =>
    patterns.some((pattern) => pattern.test(file)),
  )?.[0]
}
