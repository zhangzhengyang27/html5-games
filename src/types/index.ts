/**
 * 全局类型定义
 *
 * ListFilterState 从主项目 html5-examples 的 src/types/refactor.ts 提取
 * （连带依赖），供 useListFilter 等列表类 composable 使用。
 */

/**
 * 列表筛选状态基础结构（列表页可 extends 此接口扩展自定义字段）
 */
export interface ListFilterState {
  /** 搜索关键词 */
  search: string
  /** 当前分类 slug */
  category?: string
  /** 当前分组 slug（如 sourceGroup） */
  group?: string
  /** 当前页码（仅当列表页将 page 纳入筛选状态时使用） */
  page?: number
  /** 任意扩展字段 */
  [key: string]: unknown
}
