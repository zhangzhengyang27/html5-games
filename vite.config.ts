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
          // PixiJS 体积大，独立 chunk（仅 3 款 pixi 游戏按需加载）
          if (id.includes('pixi.js') || id.includes('/pixi.js/') || id.includes('pixi/')) {
            return 'pixi-vendor'
          }
        },
      },
    },
    esbuild: {
      legalComments: 'none',
      target: 'esnext',
    },
  },
})
