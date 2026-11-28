<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, h, onErrorCaptured, provide, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/common/AppIcon.vue'
import ErrorFallback from '@/components/ErrorFallback.vue'
import { KEYBOARD_ONLY_GAME, localGamesMap } from '@/config/games'
import { gameModules } from '@/games/registry'

defineOptions({ name: 'GameDetailPage' })

const route = useRoute()
const router = useRouter()

/** 游戏 chunk 加载中的占位（与 game-stage__placeholder 样式一致） */
const GameLoading = defineComponent({
  name: 'GameLoading',
  render: () =>
    h('div', { class: 'game-stage__placeholder' }, [
      h('div', { class: 'game-stage__spinner' }),
      h('span', '正在加载游戏...'),
    ]),
})

/**
 * 游戏源码为静态 import（构建期代码分割）：
 * 每款游戏一个懒加载 chunk，无需浏览器端 SFC 编译器。
 * chunk 映射与 hover 预取共用 src/games/registry.ts。
 */

const gameId = computed(() => route.params.id as string)
const game = computed(() => localGamesMap.get(gameId.value))

// 单数据源（config 的 keyboardOnly 字段）下发到 GameShell，避免 14 款游戏逐个传参造成漂移
provide(
  KEYBOARD_ONLY_GAME,
  computed(() => game.value?.keyboardOnly === true),
)

/** 加载失败 / 渲染异常信息（Error 对象或字符串） */
const loadError = ref('')
/** 重试时递增，强制重建异步组件 */
const remountKey = ref(0)

const GameComp = computed(() => {
  const load = gameModules[`/src/games/${gameId.value}.vue`]
  if (!load) {
    loadError.value = `游戏模块 ${gameId.value} 缺失`
    return null
  }
  return defineAsyncComponent({
    loader: async () => {
      try {
        const mod = await load()
        loadError.value = ''
        return mod
      } catch (err) {
        loadError.value = err instanceof Error ? err.message : String(err)
        throw err
      }
    },
    loadingComponent: GameLoading,
    delay: 100,
  })
})

// 捕获游戏组件渲染期的运行时错误，展示兜底界面（不中断应用）
onErrorCaptured((err) => {
  loadError.value = err instanceof Error ? err.message : String(err)
  return false
})

// 标题细化到具体游戏（路由守卫只设置通用标题）
watchEffect(() => {
  if (game.value) document.title = `${game.value.title} - H5 游戏厅`
})

function goBack() {
  router.push('/games')
}

function retry() {
  loadError.value = ''
  remountKey.value++
}
</script>

<template>
  <div class="game-stage">
    <!-- ============================== 未找到游戏 ============================== -->
    <div v-if="!game" class="game-stage__state">
      <div class="game-stage__state-icon">
        <AppIcon icon="ms:videogame_asset_off" :size="32" />
      </div>
      <h1 class="game-stage__state-title">未找到游戏</h1>
      <p class="game-stage__state-desc">
        游戏 <code>{{ gameId }}</code> 不存在或已被移除。
      </p>
      <button type="button" class="game-stage__state-btn" @click="goBack">
        <AppIcon icon="ms:arrow_back" :size="16" />
        返回游戏列表
      </button>
    </div>

    <!-- ============================== 加载 / 渲染失败 ============================== -->
    <div v-else-if="loadError" class="game-stage__state">
      <ErrorFallback :error="loadError" @retry="retry" />
    </div>

    <!-- ============================== 直接渲染游戏（无导航栏） ============================== -->
    <template v-else>
      <div v-if="!GameComp" class="game-stage__placeholder">
        <div class="game-stage__spinner"></div>
        <span>正在加载游戏...</span>
      </div>
      <component :is="GameComp" v-else :key="remountKey" class="game-stage__render" />
    </template>

    <!-- 返回入口（图标按钮，与外壳顶栏对齐；标题由 GameShell 展示） -->
    <button
      v-if="game"
      class="game-stage__back"
      type="button"
      title="返回游戏列表"
      aria-label="返回游戏列表"
      @click="goBack"
    >
      <AppIcon icon="ms:arrow_back" :size="20" />
    </button>
  </div>
</template>

<style scoped>
.game-stage {
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: rgb(var(--color-surface-rgb));
}

.game-stage__render {
  width: 100%;
  height: 100%;
}

.game-stage__placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  width: 100%;
  height: 100%;
  color: rgb(var(--color-text-secondary-rgb));
  font-size: 0.9375rem;
}

.game-stage__spinner {
  width: 28px;
  height: 28px;
  border: 2px solid rgb(var(--color-border-glass-rgb));
  border-top-color: rgb(var(--color-primary-rgb));
  border-radius: 50%;
  animation: game-spin 0.7s linear infinite;
}

/* ─── 通用状态（未找到） ─── */
.game-stage__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  width: 100%;
  height: 100%;
  padding: var(--space-6);
  text-align: center;
}

.game-stage__state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: rgb(var(--color-primary-rgb) / 0.1);
  color: rgb(var(--color-primary-rgb));
}

.game-stage__state-title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: 1.375rem;
  font-weight: 700;
  color: rgb(var(--color-text-rgb));
}

.game-stage__state-desc {
  margin: 0;
  max-width: 400px;
  font-size: 0.875rem;
  line-height: 1.6;
  color: rgb(var(--color-text-secondary-rgb));
}

.game-stage__state-desc code {
  padding: 1px 6px;
  border-radius: 6px;
  background: rgb(var(--color-text-rgb) / 0.06);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.2);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  word-break: break-all;
}

.game-stage__state-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 44px;
  margin-top: var(--space-2);
  padding: 0 22px;
  border-radius: 999px;
  border: 1px solid rgb(var(--color-primary-rgb) / 0.35);
  background: rgb(var(--color-primary-rgb) / 0.12);
  color: rgb(var(--color-primary-rgb));
  font-size: 0.9375rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);
}

.game-stage__state-btn:hover {
  background: rgb(var(--color-primary-rgb) / 0.2);
  border-color: rgb(var(--color-primary-rgb) / 0.55);
}

/* ─── 返回按钮 ─── */
.game-stage__back {
  position: absolute;
  top: var(--space-3);
  left: var(--space-3);
  z-index: 20;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgb(var(--color-text-rgb) / 0.06);
  backdrop-filter: blur(12px) saturate(140%);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.2);
  color: rgb(var(--color-text-rgb) / 0.85);
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}

.game-stage__back:hover {
  background: rgb(var(--color-primary-rgb) / 0.12);
  border-color: rgb(var(--color-primary-rgb) / 0.4);
  color: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 24px rgb(var(--color-primary-rgb) / 0.15);
}

@keyframes game-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .game-stage__spinner {
    animation: none;
  }
}
</style>
