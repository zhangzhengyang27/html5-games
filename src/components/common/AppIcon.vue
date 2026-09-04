<script setup lang="ts">
import { computed } from 'vue'
import type { HTMLAttributes } from 'vue'

interface Props {
  /** Material Symbols 图标名。支持的前缀：
   *  - `ms:<name>` (推荐简写，如 `ms:search`、`ms:arrow_forward`)
   *  - `material-symbols:<name>` (完整前缀，向后兼容)
   *  - 无前缀 (直接传图标名，如 `search`)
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

/**
 * 从 icon prop 中提取 Material Symbols 字体 ligature 名称。
 * - `ms:arrow_forward` → `arrow_forward`
 * - `material-symbols:arrow-forward` → `arrow_forward`（横线转下划线）
 * - `search` → `search`
 */
const iconName = computed(() => {
  let name = props.icon
  if (name.startsWith('ms:')) {
    name = name.slice(3)
  } else if (name.startsWith('material-symbols:')) {
    name = name.slice('material-symbols:'.length)
  }
  // Material Symbols 字体 ligature 使用下划线命名
  return name.replace(/-/g, '_')
})
</script>

<template>
  <span
    class="material-symbols-outlined"
    :class="$props.class"
    :style="{ fontSize: `${sizeValue}px` }"
    aria-hidden="true"
    >{{ iconName }}</span
  >
</template>
