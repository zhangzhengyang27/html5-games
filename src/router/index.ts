import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/games',
    name: 'Games',
    component: () => import('@/pages/GamesPage.vue'),
    meta: { title: '游戏大厅' },
  },
  {
    // 游戏详情：整屏页，隐藏顶部导航栏（新标签页打开）
    path: '/game/:id',
    name: 'GameDetail',
    component: () => import('@/pages/GameDetailPage.vue'),
    meta: { title: '游戏详情', hideHeader: true },
    props: true,
  },
  {
    // 根路径与空分类路径统一落到列表
    path: '/',
    redirect: '/games',
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    redirect: '/games',
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

// 按 route.meta.title 设置文档标题
router.beforeEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  document.title = title ? `${title} - H5 游戏厅` : 'H5 游戏厅'
})

// chunk 加载失败（如发版后 hash 变化）自动刷新页面恢复
router.onError((error, to) => {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('Failed to fetch dynamically imported module') && to.fullPath) {
    window.location.assign(to.fullPath)
  }
})

export default router
