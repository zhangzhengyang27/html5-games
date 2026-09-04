<script setup lang="ts">
/**
 * AppButton - 项目级按钮封装（原生 button 实现）
 *
 * 与主项目 html5-examples 的 AppButton 视觉一致，但不依赖 xiaoye-ui：
 *   - glass（默认）：玻璃拟态背景 + hover 主色光晕
 *   - primary：主色渐变 + 白色文字 + 阴影
 *   - text：极简文字按钮
 *   - pill / pill-muted：药丸形按钮
 *
 * size：small（紧凑）不传则为默认尺寸。
 * 其余 attrs（type / disabled / aria-* 等）透传给原生 <button>。
 */
import { computed } from 'vue'

interface Props {
  /** 视觉变体 */
  variant?: 'glass' | 'primary' | 'text' | 'pill' | 'pill-muted'
  /** 尺寸 */
  size?: 'small' | 'default'
}

const props = withDefaults(defineProps<Props>(), {
  variant: 'glass',
  size: 'default',
})

defineOptions({ inheritAttrs: false })

const variantClass = computed(() => `app-btn--${props.variant}`)
const sizeClass = computed(() => (props.size === 'small' ? 'app-btn--sm' : ''))
</script>

<template>
  <button v-bind="$attrs" class="app-btn" :class="[variantClass, sizeClass]">
    <slot />
  </button>
</template>

<style scoped>
.app-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 8px 16px;
  font-family: var(--font-body);
  font-size: 0.875rem;
  font-weight: 600;
  border-radius: var(--radius);
  cursor: pointer;
  transition:
    background var(--duration-base) var(--ease-out),
    color var(--duration-base) var(--ease-out),
    border-color var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out),
    transform var(--duration-base) var(--ease-out);
}

.app-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.app-btn--sm {
  min-height: 28px;
  padding: 4px 10px;
  font-size: 0.8125rem;
}

/* Glass 变体（默认）：玻璃拟态操作按钮 */
.app-btn--glass {
  background: rgb(var(--color-surface-glass-rgb) / var(--color-surface-glass-alpha, 1));
  color: rgb(var(--color-text-secondary-rgb) / 0.9);
  border: 1px solid rgb(var(--color-border-glass-rgb) / var(--color-border-glass-alpha, 1));
}

.app-btn--glass:hover:not(:disabled) {
  background: rgb(var(--color-primary-rgb) / 0.08);
  color: rgb(var(--color-primary-rgb));
  border-color: rgb(var(--color-primary-rgb) / 0.25);
  box-shadow: 0 0 16px rgb(var(--color-primary-rgb) / 0.1);
}

.app-btn--glass:active:not(:disabled) {
  transform: scale(0.97);
}

/* Primary 变体：主色渐变 CTA */
.app-btn--primary {
  background: linear-gradient(
    135deg,
    rgb(var(--color-primary-rgb)),
    rgb(var(--color-secondary-rgb))
  );
  color: #fff;
  border: none;
  box-shadow: 0 4px 14px rgb(var(--color-primary-rgb) / 0.4);
}

.app-btn--primary:hover:not(:disabled) {
  box-shadow: 0 6px 20px rgb(var(--color-primary-rgb) / 0.5);
  transform: translateY(-1px);
}

.app-btn--primary:active:not(:disabled) {
  transform: translateY(0) scale(0.98);
}

/* Text 变体：极简文字按钮 */
.app-btn--text {
  background: transparent;
  border: none;
  box-shadow: none;
  color: rgb(var(--color-text-secondary-rgb) / 0.8);
  padding: 4px 8px;
}

.app-btn--text:hover:not(:disabled) {
  color: rgb(var(--color-primary-rgb));
  background: rgb(var(--color-primary-rgb) / 0.06);
}

/* Pill 变体：药丸形操作按钮 */
.app-btn--pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 24px;
  padding: 5px 12px;
  border-radius: 9999px;
  border: 1px solid rgb(var(--color-primary-rgb) / 0.35);
  background: rgb(var(--color-primary-rgb) / 0.12);
  color: rgb(var(--color-primary-rgb));
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
}

.app-btn--pill:hover:not(:disabled) {
  background: rgb(var(--color-primary-rgb) / 0.2);
  border-color: rgb(var(--color-primary-rgb) / 0.55);
  box-shadow: 0 0 16px rgb(var(--color-primary-rgb) / 0.18);
}

.app-btn--pill:active:not(:disabled) {
  transform: scale(0.96);
}

/* Pill Muted 变体：药丸形低强调按钮 */
.app-btn--pill-muted {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 24px;
  padding: 5px 12px;
  border-radius: 9999px;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.08);
  background: rgb(var(--color-surface-rgb) / 0.6);
  color: rgb(var(--color-text-secondary-rgb));
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
}

.app-btn--pill-muted:hover:not(:disabled) {
  background: rgb(var(--color-primary-rgb) / 0.1);
  border-color: rgb(var(--color-primary-rgb) / 0.4);
  color: rgb(var(--color-primary-rgb));
}

.app-btn--pill-muted:active:not(:disabled) {
  transform: scale(0.96);
}
</style>
