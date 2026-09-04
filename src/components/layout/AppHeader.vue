<script setup lang="ts">
/**
 * AppHeader — 64px 简化顶栏（Logo + 站名 + GitHub 占位）
 * 固定定位，半透明 surface + backdrop-blur，全站统一外壳。
 */
import AppIcon from '@/components/common/AppIcon.vue'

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

      <span class="app-header__count" aria-hidden="true">19 GAMES</span>

      <nav class="app-header__nav" aria-label="站外链接">
        <a
          class="app-header__link"
          href="https://github.com"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub 仓库（占位）"
        >
          <AppIcon icon="ms:code" :size="18" />
          <span class="app-header__link-text">GitHub</span>
        </a>
      </nav>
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
  max-width: 1280px;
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
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.16);
  white-space: nowrap;
}

.app-header__nav {
  display: flex;
  align-items: center;
}

.app-header__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: var(--radius);
  color: rgb(var(--color-text-secondary-rgb));
  text-decoration: none;
  font-size: 0.8125rem;
  font-weight: 500;
  transition:
    color var(--duration-fast) var(--ease-out),
    background var(--duration-fast) var(--ease-out);
}

.app-header__link:hover {
  color: rgb(var(--color-primary-rgb));
  background: rgb(var(--color-primary-rgb) / 0.08);
}

@media (max-width: 640px) {
  .app-header__inner {
    padding: 0 var(--space-4);
  }

  .app-header__count {
    display: none;
  }
}
</style>
