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
    // 游戏详情：整屏页，隐藏顶部导航栏（应用内路由跳转，链接语义保留新标签能力）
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

// 大厅离开时的滚动位置：从游戏页返回大厅时恢复（浏览器前进/后退由 savedPosition 处理）
let lobbyScrollY = 0
export function rememberLobbyScroll(y: number): void {
  lobbyScrollY = y
}

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    // 恢复用 instant：全局 smooth 会让恢复动画依赖帧产出，在按需出帧环境里迟迟不到位
    if (to.name === 'Games' && lobbyScrollY > 0) return { top: lobbyScrollY, behavior: 'instant' }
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
