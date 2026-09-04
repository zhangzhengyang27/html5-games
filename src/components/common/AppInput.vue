<script setup lang="ts">
/**
 * AppInput - 项目级输入框封装（原生 input 实现）
 *
 * 与主项目 html5-examples 的 AppInput 视觉一致，但不依赖 xiaoye-ui。
 * 通过 v-model:value 双向绑定；暴露 focus() 供模板 ref 调用；
 * 其余 attrs（type / placeholder / aria-* 等）透传给原生 <input>。
 */
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

const model = defineModel<string>('value', { default: '' })

const inputRef = ref<HTMLInputElement | null>(null)

function focus() {
  inputRef.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <input ref="inputRef" v-bind="$attrs" v-model="model" class="app-input-native" />
</template>

<style scoped>
.app-input-native {
  box-sizing: border-box;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.25);
  border-radius: var(--radius-md);
  background: rgb(var(--color-surface-rgb) / 0.98);
  color: rgb(var(--color-text-rgb));
  font-family: var(--font-body);
  font-size: 0.875rem;
  padding: 0 12px;
  transition:
    border-color var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out),
    background var(--duration-base) var(--ease-out);
}

.app-input-native:hover {
  border-color: rgb(var(--color-border-glass-rgb) / 0.4);
}

.app-input-native:focus {
  outline: none;
  border-color: rgb(var(--color-primary-rgb) / 0.5);
  box-shadow: 0 0 0 3px rgb(var(--color-primary-rgb) / 0.1);
  background: rgb(var(--color-surface-rgb));
}

.app-input-native::placeholder {
  color: rgb(var(--color-text-secondary-rgb) / 0.5);
}

/* type=search 时隐藏原生清除按钮（组件自带清空按钮） */
.app-input-native[type='search']::-webkit-search-cancel-button,
.app-input-native[type='search']::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
}
</style>
