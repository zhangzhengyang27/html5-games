import { computed, ref, type ComputedRef, type Ref } from 'vue'

/**
 * 全屏控制器 — GameShell 顶栏全屏按钮的状态与切换。
 *
 * 刻意不绑定 Vue 生命周期：attach/detach 由调用方在 onMounted/onBeforeUnmount 中
 * 自行接线，便于在 node 测试环境用 Document 替身直接验证行为（见 __tests__）。
 */

/** 浏览器 Fullscreen API 中被用到的最小子集（Document 侧），测试可注入替身 */
export interface FullscreenDoc {
  fullscreenEnabled: boolean
  fullscreenElement: Element | null
  exitFullscreen(): Promise<void> | void
  addEventListener(type: string, fn: () => void): void
  removeEventListener(type: string, fn: () => void): void
}

/** 进入全屏的目标元素（DOM 的 Element 已自带 requestFullscreen，此处仅约束语义） */
export type FullscreenTarget = Element

export interface FullscreenController {
  /** 环境是否支持全屏（iOS Safari 等 false，调用方据此隐藏按钮） */
  isSupported: ComputedRef<boolean>
  /** 当前是否处于全屏（调用 sync 后更新） */
  isFullscreen: Ref<boolean>
  /** 切换全屏；未全屏时对 target 调用其 requestFullscreen */
  toggle(target: FullscreenTarget): void
  /** 事件处理器：从 doc 同步 isFullscreen，由调用方挂到 fullscreenchange */
  sync(): void
  attach(): void
  detach(): void
}

export function createFullscreenController(doc: FullscreenDoc): FullscreenController {
  const isSupported = computed(() => Boolean(doc.fullscreenEnabled))
  const isFullscreen = ref(false)

  const sync = () => {
    isFullscreen.value = Boolean(doc.fullscreenElement)
  }

  const toggle = (target: FullscreenTarget) => {
    if (!isSupported.value) return
    if (doc.fullscreenElement) {
      void doc.exitFullscreen()
    } else {
      void target.requestFullscreen()
    }
  }

  return {
    isSupported,
    isFullscreen,
    toggle,
    sync,
    attach: () => doc.addEventListener('fullscreenchange', sync),
    detach: () => doc.removeEventListener('fullscreenchange', sync),
  }
}
