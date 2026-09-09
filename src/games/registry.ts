import type { Component } from 'vue'

/**
 * 游戏组件懒加载注册表：每款游戏一个独立 chunk（构建期代码分割）。
 * GameDetailPage 的动态挂载与 GameCard 的悬停预取共用同一份映射，
 * 预取过的 chunk 在真正打开时零延迟。
 */
export const gameModules = import.meta.glob('@/games/*.vue') as Record<
  string,
  () => Promise<{ default: Component }>
>

/** 预取指定游戏的 chunk（鼠标悬停 / 键盘聚焦时调用；重复调用命中模块缓存，零开销）。
 *  详情页骨架 chunk 一并预取：大厅卡片以新标签页打开游戏，预取后新文档命中 HTTP 缓存。 */
export function prefetchGame(id: string): void {
  void gameModules[`/src/games/${id}.vue`]?.().catch(() => {
    /* 预取失败静默忽略，正式打开时由 GameDetailPage 的错误兜底处理 */
  })
  void import('@/pages/GameDetailPage.vue').catch(() => {})
}
