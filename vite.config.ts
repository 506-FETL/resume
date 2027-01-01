import { compressGrammars } from './scripts/vite/compress-grammars'
import { resumeFonts } from './scripts/vite/resume-fonts'
import { compressAutomerge } from './scripts/vite/compress-automerge'
import path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import mdx from '@mdx-js/rollup'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import remarkFrontmatter from 'remark-frontmatter'
import remarkMdxFrontmatter from 'remark-mdx-frontmatter'
import { defineConfig, loadEnv } from 'vite'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import Pages, { reactResolver } from 'vite-plugin-pages'
import wasm from 'vite-plugin-wasm'
import { articles } from './src/guides/catalog/articles'
import { navigation, tools, writing } from './src/guides/navigation'
import { featured } from './src/guides/catalog/featured'
import { samples } from './src/guides/catalog/samples/catalog'
import { rewrites } from './vercel.json'
import { WORKSPACE_PATH } from './src/lib/workspace-path'
import { workspaceChunk } from './scripts/workspace/chunks'
import {
  classRulesId,
  compiledClassRules,
} from './scripts/vite/compile-class-rules'

function experienceFileView(): Plugin {
  let env: Record<string, string>

  // 仅请求预览接口时，才从服务端工作区加载 Office 渲染依赖。
  const handler = new URL(
    './server/experience-file-view/handler.mjs',
    import.meta.url,
  )

  const install = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(
      '/api/experience-file-view',
      async (req, res, next) => {
        try {
          const { handleExperienceFileView } = await import(handler.href)

          await handleExperienceFileView(req, res, env)
        } catch (error) {
          next(error)
        }
      },
    )
  }

  return {
    name: 'experience-file-view',
    configResolved(config) {
      env = loadEnv(config.mode, config.envDir)
    },
    configureServer: install,
    configurePreviewServer: install,
  }
}

const guidePaths = new Set(
  [...navigation, ...samples, writing, ...articles, ...featured, ...tools].map(
    (page) => page.path,
  ),
)

export default defineConfig({
  // Vite 7 的依赖缓存哈希不包含 entries，隔离旧扫描范围留下的缓存。
  cacheDir: 'node_modules/.vite/source-scan',
  server: {
    watch: {
      ignored: ['**/.superpowers/**', '**/tests/**', '**/coverage/**'],
    },
  },
  plugins: [
    compiledClassRules(),
    experienceFileView(),
    {
      name: 'preview-public-routes',
      config(_, env) {
        if (env.isPreview) return { appType: 'mpa' }
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const { pathname } = new URL(req.url ?? '/', 'http://localhost')

          if (!guidePaths.has(pathname)) return next()

          try {
            const { renderGuides } = await server.ssrLoadModule(
              '/src/guides/render.tsx',
            )

            const page = renderGuides('http://localhost').find(
              (item: { path: string }) => item.path === pathname,
            )

            res.setHeader('Content-Type', 'text/html; charset=utf-8')

            res.end(
              `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${page.title}</title>${page.head}</head><body>${page.body}</body></html>`,
            )
          } catch (error) {
            next(error)
          }
        })
      },
      configurePreviewServer(server) {
        const [app] = rewrites
        const route = new RegExp('^' + app.source + '$')

        server.middlewares.use((req, res, next) => {
          const { pathname, search } = new URL(
            req.url ?? '/',
            'http://localhost',
          )

          const clean =
            pathname
              .replace(/\.html$/, '')
              .replace(/\/index$/, '')
              .replace(/\/$/, '') || '/'

          if (pathname !== clean) {
            res.writeHead(308, { Location: clean + search })
            res.end()

            return
          }

          if (route.test(pathname)) req.url = app.destination + '.html' + search
          if (
            pathname === WORKSPACE_PATH ||
            pathname === '/resume' ||
            guidePaths.has(pathname)
          )
            req.url = pathname + '.html' + search

          next()
        })

        // 静态文件和合法入口已由 Vite 处理，剩余导航交给原有的 404 页面。
        return () => {
          server.middlewares.use(async (req, res, next) => {
            if (
              req.url?.startsWith('/index.html') ||
              !req.headers.accept?.includes('text/html')
            )
              return next()

            const html = await readFile(
              path.join(server.config.build.outDir, '404.html'),
            )

            res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end(html)
          })
        }
      },
    },
    {
      name: 'pdf-character-maps',
      apply: 'build',
      async generateBundle() {
        const resolvePackage = createRequire(import.meta.url)
        const packageFile = resolvePackage.resolve('pdfjs-dist/package.json')
        const { version } = resolvePackage(packageFile)
        const directory = path.join(path.dirname(packageFile), 'cmaps')

        await Promise.all(
          (await readdir(directory)).map(async (name) => {
            this.emitFile({
              type: 'asset',
              fileName: `assets/pdf-cmaps/${version}/${name}`,
              source: await readFile(path.join(directory, name)),
            })
          }),
        )
      },
    },
    compressAutomerge(),
    resumeFonts(),
    compressGrammars(),
    wasm(),
    // MDX 会去掉 query 再匹配；Skill 文档必须保留 ?raw 的原始文本。
    {
      enforce: 'pre',
      ...mdx({
        exclude: '**/src/modules/assistant/skills/**/*.md',
        remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter],
      }),
    },
    react({
      include: /\.(jsx|js|mdx|md|tsx|ts)$/,
      exclude: [
        /node_modules/,
        /src\/modules\/assistant\/skills\/.*\.md(?:\?|$)/,
      ],
    }),
    tailwindcss(),
    Pages({
      resolver: {
        ...reactResolver(),
        stringify: {
          ...reactResolver().stringify,
          dynamicImport: (file) =>
            `createPageEntry(() => import(${JSON.stringify(file)}))`,
        },
      },
      onClientGenerated: (code) =>
        `import { createPageEntry } from '@/routes/page-entry'\n${code}`,
      exclude: [
        '**/__SPEC__/**',
        '**/components/**',
        '**/utils/**',
        '**/*.test.*',
        '**/*.spec.*',
        '**/hooks/**',
        '**/models/**',
        '**/data/**',
        '**/info/**',
        '**/*.ts',
        '**/content/**',
      ],
      // 薄入口复用已加载的页面，实际页面仍按路由下载。
      importMode: (file) =>
        /\/src\/pages\/(index|resume|experience|changelog)\/index\.tsx$/.test(
          file,
        )
          ? 'sync'
          : 'async',
      extendRoute(route, parent) {
        if (!parent && route.path === '/') return { path: WORKSPACE_PATH }
      },
    }),
  ],
  resolve: {
    alias: {
      'npm:@noble/hashes@1.8.0/sha2.js': '@noble/hashes/sha2.js',
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    cssCodeSplit: true,
    minify: 'terser',
    terserOptions: { compress: { passes: 2 } },
    modulePreload: {
      // 入口脚本已由 HTML 启动。动态依赖反向引用它时，WebKit 会再次请求。
      resolveDependencies: (_, dependencies) =>
        dependencies.filter((file) => !file.startsWith('assets/site-entry-')),
    },
    rollupOptions: {
      output: {
        entryFileNames: 'assets/site-entry-[hash].js',
        // 给 WebKit 的重试保留入口名，让 Rollup 继续合并只由阅读器使用的工具栏。
        chunkFileNames: ({ facadeModuleId }) =>
          facadeModuleId?.endsWith(
            '/pages/share/view/components/reading-document/index.tsx',
          )
            ? 'assets/share-reader-[hash].js'
            : 'assets/[name]-[hash].js',
        onlyExplicitManualChunks: true,
        // 详情与时间线共享预览上下文；重试工作区入口时，两者仍应引用同一份实例。
        manualChunks(id, graph) {
          if (id === classRulesId) return 'common-ui'

          if (id.endsWith('/pages/history/components/workspace/index.tsx'))
            return 'history-workspace'

          // 导出和模板选项也使用部分工具栏依赖。重试工具栏后，它们不能再引用已失败的入口 URL。
          if (id.endsWith('/pages/resume/editor/components/toolbar/index.tsx'))
            return 'resume-editor-toolbar'

          return workspaceChunk(id, graph)
        },
      },
    },
  },
  optimizeDeps: {
    esbuildOptions: { minify: true },
    // 路由来自虚拟模块；直接扫描前端源码，避免首次打开功能时补构建并整页刷新。
    entries: ['index.html', 'src/**/*.{ts,tsx}', '!src/**/__SPEC__/**'],
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      '@supabase/supabase-js',
      '@automerge/automerge',
      '@automerge/automerge-repo',
      'motion',
      'dayjs/plugin/customParseFormat',
      'radix-ui',
      'dompurify',
    ],
  },
})
