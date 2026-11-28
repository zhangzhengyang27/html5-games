import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5556,
    host: '127.0.0.1',
  },
  build: {
    target: 'esnext',
    minify: 'esbuild',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 600,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        // chunk 命名：vendor 与业务入口区分，缓存友好
        chunkFileNames: (chunkInfo) => {
          const name = chunkInfo.name ?? 'chunk'
          // Pixi 库的 barrel 模块名恰好是 index，会给共享 chunk 生成与应用入口
          // 同名的 index-*.js，排查产物时极易混淆；统一加 pixi- 前缀
          if (chunkInfo.moduleIds?.some((id) => id.includes('pixi.js') || id.includes('/pixi/'))) {
            return `assets/pixi-${name}-[hash].js`
          }
          if (name.includes('vendor')) {
            return `assets/vendor-${name}-[hash].js`
          }
          return `assets/[name]-[hash].js`
        },
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          // Vue 核心全家桶合并为 vendor chunk
          if (
            id.includes('/node_modules/vue/') ||
            id.includes('/node_modules/vue-router/') ||
            id.includes('/node_modules/@vue/')
          ) {
            return 'vendor'
          }
          if (id.includes('@vueuse')) return 'vueuse-vendor'
          // PixiJS 不设 manualChunks：交给 Rollup 按动态导入自动生成共享 chunk。
          // 若手动归并为大 vendor chunk，Vite 的预加载辅助函数会被 hoist 进该 chunk，
          // 使入口/registry 静态依赖它，导致 PixiJS（~500KB）被 modulepreload 进首屏。
          // 验收：dist/index.html 无 pixi 相关 modulepreload，入口/registry 无静态引用。
        },
      },
    },
    esbuild: {
      legalComments: 'none',
      target: 'esnext',
    },
  },
})
