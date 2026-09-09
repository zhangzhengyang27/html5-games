<script setup lang="ts">
/**
 * AppHeader — 64px 顶栏（Logo + 站名 + 游戏总数）
 * 固定定位，半透明 surface + backdrop-blur，全站统一外壳。
 * v2：计数由本地配置动态驱动，移除占位外链。
 */
import AppIcon from '@/components/common/AppIcon.vue'
import { localGames } from '@/config/games'

defineOptions({ name: 'AppHeader' })
</script>

<template>
  <header class="app-header">
    <div class="app-header__inner">
      <RouterLink :to="{ name: 'Games' }" class="app-header__brand" aria-label="返回游戏大厅">
        <span class="app-header__mark" aria-hidden="true">
          <AppIcon icon="ms:sports_esports" :size="22" />
        </span>
        <span class="app-header__title">H5 游戏厅</span>
      </RouterLink>

      <span class="app-header__count" aria-hidden="true">{{ localGames.length }} GAMES</span>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: var(--z-header);
  height: var(--header-height);
  background: rgb(var(--color-surface-rgb) / 0.82);
  backdrop-filter: blur(12px) saturate(140%);
  -webkit-backdrop-filter: blur(12px) saturate(140%);
  border-bottom: 1px solid rgb(var(--color-border-glass-rgb) / 0.12);
}

.app-header__inner {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  max-width: var(--page-max-width);
  height: 100%;
  margin: 0 auto;
  padding: 0 var(--page-padding-x);
}

.app-header__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px; /* 触控目标 */
  text-decoration: none;
}

.app-header__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-md);
  background: rgb(var(--color-primary-rgb) / 0.14);
  border: 1px solid rgb(var(--color-primary-rgb) / 0.3);
  color: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 20px rgb(var(--color-primary-rgb) / 0.15);
}

.app-header__title {
  font-family: var(--font-heading);
  font-size: 1.0625rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: rgb(var(--color-text-rgb));
  white-space: nowrap;
}

.app-header__count {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: rgb(var(--color-text-secondary-rgb) / 0.65);
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.16);
  white-space: nowrap;
}

@media (max-width: 640px) {
  .app-header__inner {
    padding: 0 var(--space-4);
  }
}
</style>
