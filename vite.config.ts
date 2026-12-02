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
import Pages from 'vite-plugin-pages'
import wasm from 'vite-plugin-wasm'
import { WORKSPACE_PATH } from './src/lib/workspace-path'

function experienceFileView(): Plugin {
  let env: Record<string, string>

  const install = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(
      '/api/experience-file-view',
      async (req, res, next) => {
        try {
          const { handleExperienceFileView } =
            await import('./server/experience-file-view/handler.mjs')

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

export default defineConfig({
  // Vite 7 的依赖缓存哈希不包含 entries，隔离旧扫描范围留下的缓存。
  cacheDir: 'node_modules/.vite/source-scan',
  server: {
    watch: {
      ignored: ['**/.superpowers/**', '**/tests/**'],
    },
  },
  plugins: [
    experienceFileView(),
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
    wasm(),
    // MDX 会去掉 query 再匹配；Skill 文档必须保留 ?raw 的原始文本。
    {
      enforce: 'pre',
      ...mdx({
        exclude: '**/src/lib/ai/skills/**/*.md',
        remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter],
      }),
    },
    react({
      include: /\.(jsx|js|mdx|md|tsx|ts)$/,
      exclude: [/node_modules/, /src\/lib\/ai\/skills\/.*\.md(?:\?|$)/],
    }),
    tailwindcss(),
    Pages({
      exclude: [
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
      // 两个薄入口只决定是否复用已加载的页面，实际页面仍按路由下载。
      importMode: (file) =>
        /\/src\/pages\/(resume|experience)\/index\.tsx$/.test(file)
          ? 'sync'
          : 'async',
      extendRoute(route, parent) {
        if (!parent && route.path === '/') return { path: WORKSPACE_PATH }
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    cssCodeSplit: true,
    minify: 'terser',
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        // 详情与时间线共享预览上下文；重试工作区入口时，两者仍应引用同一份实例。
        manualChunks(id) {
          if (id.endsWith('/pages/history/components/workspace/index.tsx'))
            return 'history-workspace'

          // 导出和模板选项也使用部分工具栏依赖。重试工具栏后，它们不能再引用已失败的入口 URL。
          if (id.endsWith('/pages/resume/editor/components/toolbar/index.tsx'))
            return 'resume-editor-toolbar'
        },
      },
    },
  },
  optimizeDeps: {
    esbuildOptions: { minify: true },
    // 路由来自虚拟模块；直接扫描前端源码，避免首次打开功能时补构建并整页刷新。
    entries: ['index.html', 'src/**/*.{ts,tsx}'],
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      '@supabase/supabase-js',
      '@automerge/automerge',
      '@automerge/automerge-repo',
      'motion',
      'react-markdown',
      '@radix-ui/react-progress',
      '@radix-ui/react-scroll-area',
      '@radix-ui/react-tabs',
      '@radix-ui/react-use-controllable-state',
      'dayjs/plugin/customParseFormat',
      'openai/streaming',
      'shiki/bundle/web',
      'dompurify',
    ],
  },
})
