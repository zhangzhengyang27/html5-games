<script setup lang="ts" generic="T extends string | number">
/**
 * 通用 Category Chips 筛选行组件
 *
 * 对齐 Stitch 设计语言（topic_hub_refined_hero_motion / data_visualization_hub）：
 * - pill 形状（`rounded-full`）
 * - 左色点 + 标签（label-caps / uppercase）
 * - 激活态：背景填充 primary + 阴影
 * - hover：边框高亮
 *
 * 用法：
 * <CategoryChips
 *   v-model="selectedCategory"
 *   :items="[
 *     { value: 'all', label: '全部', accent: 'primary', icon: '...' },
 *     { value: 'charts', label: 'Charts', count: 24, accent: 'primary' },
 *   ]"
 * />
 */
import AppIcon from '@/components/common/AppIcon.vue'

interface ChipItem {
  /** 唯一标识 */
  value: T
  /** 显示标签 */
  label: string
  /** 强调色（决定左圆点颜色） */
  accent?: 'primary' | 'secondary' | 'tertiary' | 'error'
  /** 数量徽标（可选） */
  count?: number
  /** AppIcon 图标名（内置 SVG 集合，见 iconPaths.ts）（可选） */
  icon?: string
}

withDefaults(
  defineProps<{
    /** 当前选中项 */
    modelValue: T
    /** 选项列表 */
    items: ChipItem[]
    /** 尺寸（默认 md） */
    size?: 'sm' | 'md'
    /** 是否为块级（撑满容器宽度） */
    block?: boolean
    /** aria-label */
    ariaLabel?: string
  }>(),
  {
    size: 'md',
    block: false,
    ariaLabel: '筛选分类',
  }
)

defineEmits<{
  'update:modelValue': [value: T]
}>()
</script>

<template>
  <div
    :class="['category-chips', `category-chips--${size}`, { 'category-chips--block': block }]"
    role="tablist"
    :aria-label="ariaLabel"
  >
    <button
      v-for="item in items"
      :key="String(item.value)"
      :class="[
        'chip',
        `chip--${item.accent ?? 'primary'}`,
        { 'chip--active': modelValue === item.value },
      ]"
      role="tab"
      :aria-selected="modelValue === item.value"
      :aria-label="item.label"
      @click="$emit('update:modelValue', item.value)"
    >
      <AppIcon v-if="item.icon" :icon="item.icon" :size="14" class="chip__icon" />
      <span class="chip__dot" aria-hidden="true" />
      <span class="chip__label">{{ item.label }}</span>
      <span v-if="item.count !== undefined" class="chip__count">{{ item.count }}</span>
    </button>
  </div>
</template>

<style scoped>
.category-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.category-chips--block {
  display: flex;
  width: 100%;
}

.category-chips--block .chip {
  flex: 1;
  justify-content: center;
}

/* ─── Chip ──────────────────────────────────────────────────────────────── */
.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  font-family: var(--font-body);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.2;
  color: rgb(var(--color-text-secondary-rgb));
  background: rgb(var(--m3-surface-container-rgb) / 0.5);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgb(var(--m3-outline-variant-rgb) / 0.45);
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition:
    color var(--duration-base) var(--ease-out),
    background var(--duration-base) var(--ease-out),
    border-color var(--duration-base) var(--ease-out),
    transform var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out);
}

.chip:hover {
  color: rgb(var(--color-text-rgb));
  border-color: rgb(var(--color-primary-rgb) / 0.5);
  background: rgb(var(--m3-surface-container-rgb) / 0.8);
  transform: translateY(-1px);
}

.chip:focus-visible {
  outline: 2px solid rgb(var(--color-primary-rgb) / 0.6);
  outline-offset: 2px;
}

/* ─── Active state（按 accent 着色） ─────────────────────────────────────── */
.chip--active {
  color: rgb(var(--color-text-rgb));
  background: rgb(var(--color-primary-rgb) / 0.18);
  border-color: rgb(var(--color-primary-rgb) / 0.55);
  box-shadow:
    0 0 0 1px rgb(var(--color-primary-rgb) / 0.2),
    0 4px 14px rgb(var(--color-primary-rgb) / 0.18);
}

.chip--active.chip--secondary {
  background: rgb(var(--color-secondary-rgb) / 0.18);
  border-color: rgb(var(--color-secondary-rgb) / 0.55);
  box-shadow:
    0 0 0 1px rgb(var(--color-secondary-rgb) / 0.2),
    0 4px 14px rgb(var(--color-secondary-rgb) / 0.18);
}

.chip--active.chip--tertiary {
  background: rgb(var(--color-tertiary-rgb) / 0.18);
  border-color: rgb(var(--color-tertiary-rgb) / 0.55);
  box-shadow:
    0 0 0 1px rgb(var(--color-tertiary-rgb) / 0.2),
    0 4px 14px rgb(var(--color-tertiary-rgb) / 0.18);
}

.chip--active.chip--error {
  background: rgb(var(--color-error-rgb) / 0.18);
  border-color: rgb(var(--color-error-rgb) / 0.55);
  box-shadow:
    0 0 0 1px rgb(var(--color-error-rgb) / 0.2),
    0 4px 14px rgb(var(--color-error-rgb) / 0.18);
}

/* ─── Dot ───────────────────────────────────────────────────────────────── */
.chip__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 6px rgb(var(--color-primary-rgb) / 0.6);
  flex-shrink: 0;
}

.chip--secondary .chip__dot {
  background: rgb(var(--color-secondary-rgb));
  box-shadow: 0 0 6px rgb(var(--color-secondary-rgb) / 0.6);
}

.chip--tertiary .chip__dot {
  background: rgb(var(--color-tertiary-rgb));
  box-shadow: 0 0 6px rgb(var(--color-tertiary-rgb) / 0.6);
}

.chip--error .chip__dot {
  background: rgb(var(--color-error-rgb));
  box-shadow: 0 0 6px rgb(var(--color-error-rgb) / 0.6);
}

.chip--active .chip__dot {
  transform: scale(1.25);
}

/* ─── Icon / Label / Count ──────────────────────────────────────────────── */
.chip__icon {
  color: currentColor;
  flex-shrink: 0;
}

.chip__label {
  font-weight: 500;
}

.chip__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  padding: 0 5px;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  color: rgb(var(--color-text-secondary-rgb));
  background: rgb(var(--m3-outline-variant-rgb) / 0.25);
  border-radius: 999px;
}

.chip--active .chip__count {
  color: rgb(var(--color-text-rgb));
  background: rgb(var(--color-primary-rgb) / 0.25);
}

/* ─── Size variants ─────────────────────────────────────────────────────── */
.category-chips--sm .chip {
  padding: 4px 10px;
  font-size: 0.75rem;
  gap: 6px;
}

.category-chips--sm .chip__dot {
  width: 5px;
  height: 5px;
}

/* ─── Touch：触屏设备加大触控目标（≥44px） ─── */
@media (hover: none) {
  .chip {
    min-height: 44px;
    padding: 10px 16px;
  }

  .category-chips--sm .chip {
    min-height: 40px;
    padding: 8px 14px;
  }
}
</style>
