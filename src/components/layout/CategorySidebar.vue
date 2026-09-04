<script setup lang="ts">
/**
 * CategorySidebar — 游戏大厅简化分类侧栏
 *
 * 全部游戏 + 4 个游戏类型分类 + 计数徽章；选中态用主色。
 * 响应式：由父级控制显隐（< 1280px 时收起，顶部 chips 承担筛选）。
 */
import AppIcon from '@/components/common/AppIcon.vue'

interface SidebarItem {
  id: string
  label: string
  count: number
  icon?: string
}

defineProps<{
  items: SidebarItem[]
  activeId: string
  title?: string
}>()

const emit = defineEmits<{
  select: [id: string]
}>()
</script>

<template>
  <aside class="cat-sidebar">
    <h2 class="cat-sidebar__title">{{ title ?? '游戏类型' }}</h2>
    <nav class="cat-sidebar__nav" aria-label="游戏分类">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="cat-sidebar__item"
        :class="{ 'is-active': activeId === item.id }"
        :aria-current="activeId === item.id ? 'true' : undefined"
        @click="emit('select', item.id)"
      >
        <AppIcon v-if="item.icon" :icon="item.icon" :size="18" class="cat-sidebar__icon" />
        <span class="cat-sidebar__label">{{ item.label }}</span>
        <span class="cat-sidebar__count">{{ item.count }}</span>
      </button>
    </nav>
  </aside>
</template>

<style scoped>
.cat-sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
  align-self: flex-start;
  position: sticky;
  top: calc(var(--header-height) + var(--space-5));
  padding: var(--space-3);
  border-radius: var(--radius-xl);
  background: rgb(var(--color-surface-rgb) / 0.82);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.12);
  box-shadow:
    rgb(var(--color-shadow-rgb) / 0.08) 0px 0px 0px 1px,
    0 14px 36px rgb(var(--color-shadow-rgb) / 0.04);
}

.cat-sidebar__title {
  margin: var(--space-2) var(--space-3) var(--space-3);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
}

.cat-sidebar__nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cat-sidebar__item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px; /* 触控目标 */
  padding: 8px var(--space-3);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: rgb(var(--color-text-secondary-rgb));
  font-family: var(--font-body);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition:
    background var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    transform var(--duration-base) var(--ease-out);
}

.cat-sidebar__item:hover {
  background: rgb(var(--color-text-rgb) / 0.05);
  color: rgb(var(--color-text-rgb));
  transform: translateX(2px);
}

.cat-sidebar__item.is-active {
  background: rgb(var(--color-primary-rgb) / 0.14);
  color: rgb(var(--color-primary-rgb));
  font-weight: 600;
}

.cat-sidebar__item.is-active .cat-sidebar__count {
  background: rgb(var(--color-primary-rgb) / 0.22);
  color: rgb(var(--color-primary-rgb));
}

.cat-sidebar__icon {
  flex-shrink: 0;
  opacity: 0.85;
}

.cat-sidebar__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-sidebar__count {
  flex-shrink: 0;
  min-width: 24px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgb(var(--color-text-rgb) / 0.07);
  color: rgb(var(--color-text-secondary-rgb) / 0.85);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  text-align: center;
}
</style>
