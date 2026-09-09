import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { usePagination } from '@/composables/usePagination'

describe('usePagination', () => {
  it('total 为 0 时 totalPages 至少为 1', () => {
    const { page, totalPages } = usePagination({ total: ref(0) })
    expect(totalPages.value).toBe(1)
    expect(page.value).toBe(1)
  })

  it('total=80 / pageSize=24 → 4 页（与大厅分页一致）', () => {
    const { totalPages } = usePagination({ total: ref(80), pageSize: 24 })
    expect(totalPages.value).toBe(4)
  })

  it('setPage 自动 clamp：0→1、越界→末页、小数向下取整', () => {
    const { page, setPage } = usePagination({ total: ref(80), pageSize: 24 })
    setPage(0)
    expect(page.value).toBe(1)
    setPage(999)
    expect(page.value).toBe(4)
    setPage(2.7)
    expect(page.value).toBe(2)
  })

  it('total 变化默认重置到第 1 页', () => {
    const total = ref(80)
    const { page, setPage } = usePagination({ total, pageSize: 24 })
    setPage(3)
    expect(page.value).toBe(3)
    total.value = 10 // 10/24 → 1 页
    expect(page.value).toBe(1)
  })

  it('resetOnTotalChange=false 时变化后仅 clamp 不重置', () => {
    const total = ref(80)
    const { page, setPage } = usePagination({ total, pageSize: 24, resetOnTotalChange: false })
    setPage(3)
    total.value = 30 // 2 页，第 3 页越界 → clamp 到 2
    expect(page.value).toBe(2)
  })

  it('setPageSize 后回到第 1 页', () => {
    const { page, totalPages, setPageSize, setPage } = usePagination({ total: ref(80), pageSize: 24 })
    setPage(4)
    setPageSize(10)
    expect(page.value).toBe(1)
    expect(totalPages.value).toBe(8)
  })

  it('initialPage 在范围内生效', () => {
    const { page } = usePagination({ total: ref(80), pageSize: 24, initialPage: 2 })
    expect(page.value).toBe(2)
  })
})
