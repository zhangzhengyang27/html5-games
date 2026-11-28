<script setup lang="ts">
import { computed } from 'vue'
import type { HTMLAttributes } from 'vue'
import { getIconSvg } from './iconPaths'

interface Props {
  /** 图标名。支持的前缀：
   *  - `ms:<name>` (推荐简写，如 `ms:search`、`ms:arrow_forward`)
   *  - `material-symbols:<name>` (完整前缀，向后兼容)
   *  - 无前缀 (直接传图标名，如 `search`)
   *
   * 渲染为内置内联 SVG（见 iconPaths.ts，由 scripts/generate-icons.mjs 生成），
   * 颜色跟随 currentColor；未知图标名渲染空 SVG。
   */
  icon: string
  /** Icon size in pixels (default: 20) */
  size?: number | string
  /** 透传给根元素的 class。支持字符串 / 数组 / 对象（与原生 :class 一致） */
  class?: HTMLAttributes['class']
}

const props = withDefaults(defineProps<Props>(), {
  size: 20,
})

const sizeValue = computed(() => {
  if (typeof props.size === 'number') return props.size
  const parsed = parseInt(props.size, 10)
  return Number.isNaN(parsed) ? 20 : parsed
})

/** `ms:arrow_forward` → `arrow_forward`；`material-symbols:arrow-forward` → `arrow_forward`（横线转下划线） */
const iconName = computed(() => {
  let name = props.icon
  if (name.startsWith('ms:')) {
    name = name.slice(3)
  } else if (name.startsWith('material-symbols:')) {
    name = name.slice('material-symbols:'.length)
  }
  return name.replace(/-/g, '_')
})

const svgContent = computed(() => getIconSvg(iconName.value) ?? '')
</script>

<template>
  <svg
    class="app-icon"
    :class="$props.class"
    :width="sizeValue"
    :height="sizeValue"
    viewBox="0 -960 960 960"
    fill="currentColor"
    aria-hidden="true"
    v-html="svgContent"
  />
</template>
