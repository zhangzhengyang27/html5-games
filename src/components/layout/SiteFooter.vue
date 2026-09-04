<script setup lang="ts">
/**
 * SiteFooter — 简化页脚（版权 + 项目链接）
 */
import AppIcon from '@/components/common/AppIcon.vue'

defineProps<{
  description?: string
}>()

const currentYear = new Date().getFullYear()
</script>

<template>
  <footer class="site-footer">
    <div class="site-footer__inner">
      <div class="site-footer__brand">
        <span class="site-footer__mark" aria-hidden="true">
          <AppIcon icon="ms:sports_esports" :size="16" />
        </span>
        <span class="site-footer__name">H5 游戏厅</span>
      </div>

      <p class="site-footer__desc">
        {{
          description ??
          '19 款可直接游玩的 HTML5 小游戏合集，涵盖益智、棋牌、动作与休闲，支持桌面与移动触屏。'
        }}
      </p>

      <div class="site-footer__meta">
        <a
          class="site-footer__link"
          href="https://github.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
        <span class="site-footer__sep" aria-hidden="true">·</span>
        <span>© {{ currentYear }} H5 Games</span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  margin-top: auto;
  border-top: 1px solid rgb(var(--color-border-glass-rgb) / 0.1);
  background: rgb(var(--color-surface-rgb) / 0.6);
}

.site-footer__inner {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-5) var(--page-padding-x);
}

.site-footer__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.site-footer__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-md);
  background: rgb(var(--color-primary-rgb) / 0.12);
  border: 1px solid rgb(var(--color-primary-rgb) / 0.25);
  color: rgb(var(--color-primary-rgb));
}

.site-footer__name {
  font-family: var(--font-heading);
  font-size: 0.9375rem;
  font-weight: 700;
  color: rgb(var(--color-text-rgb));
}

.site-footer__desc {
  flex: 1;
  min-width: 240px;
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: rgb(var(--color-text-secondary-rgb));
}

.site-footer__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 0.8125rem;
  color: rgb(var(--color-text-secondary-rgb));
}

.site-footer__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: rgb(var(--color-text-secondary-rgb));
  text-decoration: none;
  transition: color var(--duration-fast) var(--ease-out);
}

.site-footer__link:hover {
  color: rgb(var(--color-primary-rgb));
}

.site-footer__sep {
  opacity: 0.5;
}

@media (max-width: 768px) {
  .site-footer__inner {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-4);
  }
}
</style>
