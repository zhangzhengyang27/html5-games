<script setup lang="ts">
/**
 * Pagination — 轻量分页条（上一页 / 页码 / 下一页）
 *
 * 与 usePagination composable 配套。总页数 ≤ 1 时整体隐藏。
 * 页码较多时收缩为「首页 … 当前页前后 … 末页」形式。
 */
import { computed } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'

const props = withDefaults(
  defineProps<{
    page: number
    totalPages: number
    total?: number
    pageSize?: number
  }>(),
  {
    total: 0,
    pageSize: 0,
  }
)

const emit = defineEmits<{
  'update:page': [page: number]
}>()

/** 展示的页码按钮序列（含省略号占位 -1） */
const visiblePages = computed<(number | -1)[]>(() => {
  const { page, totalPages } = props
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const pages = new Set<number>([1, totalPages, page, page - 1, page + 1])
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b)
  const result: (number | -1)[] = []
  let prev = 0
  for (const p of sorted) {
    if (p - prev > 1) result.push(-1)
    result.push(p)
    prev = p
  }
  return result
})

function go(target: number) {
  const next = Math.max(1, Math.min(props.totalPages, Math.floor(target)))
  if (next !== props.page) emit('update:page', next)
}

const rangeLabel = computed(() => {
  if (!props.total || !props.pageSize) return ''
  const start = (props.page - 1) * props.pageSize + 1
  const end = Math.min(props.total, props.page * props.pageSize)
  return `${start}–${end} / ${props.total}`
})
</script>

<template>
  <nav v-if="totalPages > 1" class="pagination" aria-label="分页">
    <span v-if="rangeLabel" class="pagination__range">{{ rangeLabel }}</span>

    <button
      type="button"
      class="pagination__btn"
      :disabled="page <= 1"
      aria-label="上一页"
      @click="go(page - 1)"
    >
      <AppIcon icon="ms:chevron_left" :size="18" />
    </button>

    <template v-for="(p, i) in visiblePages" :key="`${p}-${i}`">
      <span v-if="p === -1" class="pagination__ellipsis" aria-hidden="true">…</span>
      <button
        v-else
        type="button"
        class="pagination__btn"
        :class="{ 'is-active': p === page }"
        :aria-current="p === page ? 'page' : undefined"
        :aria-label="`第 ${p} 页`"
        @click="go(p)"
      >
        {{ p }}
      </button>
    </template>

    <button
      type="button"
      class="pagination__btn"
      :disabled="page >= totalPages"
      aria-label="下一页"
      @click="go(page + 1)"
    >
      <AppIcon icon="ms:chevron_right" :size="18" />
    </button>
  </nav>
</template>

<style scoped>
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-6);
}

.pagination__range {
  margin-right: var(--space-2);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-text-secondary-rgb) / 0.8);
}

.pagination__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  height: 44px;
  padding: 0 6px;
  border-radius: var(--radius-md);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.16);
  background: rgb(var(--color-surface-rgb) / 0.82);
  color: rgb(var(--color-text-secondary-rgb));
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);
}

.pagination__btn:hover:not(:disabled):not(.is-active) {
  color: rgb(var(--color-text-rgb));
  border-color: rgb(var(--color-primary-rgb) / 0.4);
  background: rgb(var(--color-primary-rgb) / 0.06);
}

.pagination__btn.is-active {
  background: rgb(var(--color-primary-rgb) / 0.16);
  border-color: rgb(var(--color-primary-rgb) / 0.5);
  color: rgb(var(--color-primary-rgb));
}

.pagination__btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.pagination__ellipsis {
  min-width: 20px;
  text-align: center;
  color: rgb(var(--color-text-secondary-rgb) / 0.6);
}
</style>
