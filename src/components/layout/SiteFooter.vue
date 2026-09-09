<script setup lang="ts">
/**
 * SiteFooter — 页脚（品牌 + 动态简介 + 版权）
 * v2：游戏数量由本地配置动态驱动，移除占位外链。
 */
import AppIcon from '@/components/common/AppIcon.vue'
import { localGames } from '@/config/games'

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
          `${localGames.length} 款可直接游玩的 HTML5 小游戏合集，涵盖益智、棋牌、动作与休闲，支持桌面与移动触屏。`
        }}
      </p>

      <div class="site-footer__meta">
        <span>© {{ currentYear }} H5 Games</span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  margin-top: var(--space-8);
  border-top: 1px solid rgb(var(--color-border-glass-rgb) / 0.1);
  background: rgb(var(--color-surface-rgb) / 0.6);
}

.site-footer__inner {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
  max-width: var(--page-max-width);
  margin: 0 auto;
  padding: var(--space-5) var(--page-padding-x)
    calc(var(--space-5) + var(--safe-bottom));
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

@media (max-width: 768px) {
  .site-footer__inner {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
}
</style>
