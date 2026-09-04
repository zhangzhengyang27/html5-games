/** * 通用搜索筛选工具栏组件 * 整合搜索输入框和筛选按钮组，支持左右插槽 */
<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import AppButton from '@/components/common/AppButton.vue'
import AppInput from '@/components/common/AppInput.vue'

export interface FilterOption {
  id: string
  label: string
  count?: number
}

const searchModel = defineModel<string>('search', { default: '' })

defineProps<{
  placeholder?: string
  leftOptions?: FilterOption[]
  centerOptions?: FilterOption[]
  activeLeft?: string
  activeCenter?: string
}>()

const emit = defineEmits<{
  'update:search': [value: string]
  'update:activeLeft': [value: string]
  'update:activeCenter': [value: string]
  clear: []
}>()

const inputRef = ref<HTMLInputElement | null>(null)

function focus() {
  inputRef.value?.focus()
}

defineExpose({ focus })

function handleLeftSelect(id: string) {
  emit('update:activeLeft', id)
}

function handleCenterSelect(id: string) {
  emit('update:activeCenter', id)
}

function handleClear() {
  searchModel.value = ''
  emit('clear')
}
</script>

<template>
  <div class="search-filter-bar">
    <!-- 左侧插槽 -->
    <div v-if="$slots.left || leftOptions?.length" class="search-filter-bar__section">
      <slot name="left">
        <AppButton
          v-for="opt in leftOptions"
          :key="opt.id"
          size="small"
          :variant="activeLeft === opt.id ? 'primary' : 'text'"
          @click="handleLeftSelect(opt.id)"
        >
          {{ opt.label }}
          <span v-if="opt.count !== undefined" class="search-filter-bar__count">
            {{ opt.count }}
          </span>
        </AppButton>
      </slot>
    </div>

    <!-- 中间插槽 -->
    <div v-if="$slots.center || centerOptions?.length" class="search-filter-bar__section">
      <slot name="center">
        <AppButton
          v-for="opt in centerOptions"
          :key="opt.id"
          size="small"
          :variant="activeCenter === opt.id ? 'primary' : 'text'"
          @click="handleCenterSelect(opt.id)"
        >
          {{ opt.label }}
          <span v-if="opt.count !== undefined" class="search-filter-bar__count">
            {{ opt.count }}
          </span>
        </AppButton>
      </slot>
    </div>

    <!-- 搜索框 -->
    <div class="search-filter-bar__search">
      <span class="search-filter-bar__search-icon" aria-hidden="true">
        <AppIcon icon="ms:search" :size="16" />
      </span>
      <AppInput
        ref="inputRef"
        v-model:value="searchModel"
        type="search"
        id="search-filter-input"
        aria-label="搜索"
        class="search-filter-bar__search-input"
        :placeholder="placeholder || '搜索...'"
      />
      <AppButton
        v-if="searchModel"
        variant="text"
        class="search-filter-bar__search-clear"
        aria-label="清空搜索"
        @click="handleClear"
      >
        <AppIcon icon="ms:close" :size="14" />
      </AppButton>
    </div>
  </div>
</template>

<style scoped>
.search-filter-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 14px;
  flex-wrap: wrap;
  border-radius: var(--radius-xl);
  background: rgb(var(--color-surface-rgb) / 0.82);
  box-shadow:
    rgb(var(--color-shadow-rgb) / 0.08) 0px 0px 0px 1px,
    0 14px 36px rgb(var(--color-shadow-rgb) / 0.04);
  margin-bottom: 24px;
}

.search-filter-bar__section {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.search-filter-bar__count {
  margin-left: 4px;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  opacity: 0.7;
}

.search-filter-bar__search {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 38px;
  margin-left: auto;
  flex-shrink: 0;
}

.search-filter-bar__search-icon {
  position: absolute;
  left: 10px;
  color: rgb(var(--color-text-secondary-rgb) / 0.5);
  pointer-events: none;
  display: flex;
  align-items: center;
}

.search-filter-bar__search-input {
  height: 36px;
  width: 220px;
  padding-left: 34px;
  font-size: 0.84rem;
}

.search-filter-bar__search-clear {
  position: absolute;
  right: 4px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgb(var(--color-text-secondary-rgb) / 0.15);
  color: rgb(var(--color-text-rgb));
}

.search-filter-bar__search-clear:hover {
  background: rgb(var(--color-primary-rgb) / 0.2);
  color: rgb(var(--color-primary-rgb));
}

/* ─── Responsive：窄屏搜索框占满整行，触控目标加大 ─── */
@media (max-width: 767px) {
  .search-filter-bar {
    gap: 10px;
    padding: 10px 12px;
  }

  /* 允许左右分区收缩换行，避免分类 chips 撑出横向滚动 */
  .search-filter-bar__section {
    flex-shrink: 1;
    min-width: 0;
    flex-wrap: wrap;
  }

  .search-filter-bar__search {
    width: 100%;
    margin-left: 0;
    flex: 1 1 100%;
  }

  .search-filter-bar__search-input {
    width: 100%;
    height: 40px;
  }
}

@media (hover: none) {
  .search-filter-bar__search-clear {
    width: 32px;
    height: 32px;
  }
}
</style>
