<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useListFilter } from '@/composables/useListFilter'
import { usePagination } from '@/composables/usePagination'
import { useListShortcuts } from '@/composables/useListShortcuts'
import { localGames, localGameCategories, localGameCategoryMap } from '@/config/games'
import type { GameCategory, LocalGame } from '@/config/games'
import type { ListFilterState } from '@/types'
import SiteFooter from '@/components/layout/SiteFooter.vue'
import CategorySidebar from '@/components/layout/CategorySidebar.vue'
import SearchFilterBar from '@/components/layout/SearchFilterBar.vue'
import CategoryChips from '@/components/common/CategoryChips.vue'
import Pagination from '@/components/layout/Pagination.vue'
import AppIcon from '@/components/common/AppIcon.vue'

defineOptions({ name: 'GamesPage' })

type CategoryOption = 'all' | GameCategory
type SortOption = 'latest' | 'random'

interface FilterOption {
  id: string
  name: string
  count: number
}

interface GameFilters extends ListFilterState {
  search: string
  category: CategoryOption
  sort: SortOption
}

const router = useRouter()
const route = useRoute()

const limit = 24

const pageQuery = Number(route.query.page)
const initialPage = Number.isFinite(pageQuery) && pageQuery >= 1 ? pageQuery : 1

// ─── 侧边栏分类（按游戏类型统计，全部前端计算） ───────────────────────
const categories = computed<FilterOption[]>(() =>
  localGameCategories.map((cat) => ({
    id: cat.id,
    name: cat.name,
    count: localGames.filter((g) => g.category === cat.id).length,
  }))
)

const sortOptions: { id: SortOption; name: string }[] = [
  { id: 'latest', name: '默认' },
  { id: 'random', name: '随机' },
]

// ─── 列表筛选（search/category/sort + 300ms 防抖 + URL 同步） ───
const { filters, debouncedFilters } = useListFilter<GameFilters>({
  initial: {
    search: '',
    category: 'all',
    sort: 'latest',
  },
  debounce: 300,
  syncUrl: true,
  urlKeys: {
    search: 'q',
    category: 'cat',
    sort: 'sort',
  },
})

// ─── 本地数据管道（筛选 → 排序，全部前端计算，不依赖后端） ──────────
const filteredGames = computed<LocalGame[]>(() => {
  let list = [...localGames]

  if (filters.category !== 'all') {
    list = list.filter((g) => g.category === filters.category)
  }

  const keyword = debouncedFilters.value.search.trim().toLowerCase()
  if (keyword) {
    list = list.filter(
      (g) =>
        g.title.toLowerCase().includes(keyword) ||
        g.description.toLowerCase().includes(keyword) ||
        g.tags.some((t) => t.toLowerCase().includes(keyword))
    )
  }

  if (filters.sort === 'random') {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
  } else {
    list.sort((a, b) => a.sortOrder - b.sortOrder)
  }

  return list
})

const total = computed(() => filteredGames.value.length)

// CategoryChips 受控写法
const sortKey = computed({
  get: () => filters.sort as SortOption,
  set: (v) => {
    filters.sort = v
  },
})
const categoryKey = computed({
  get: () => filters.category,
  set: (v) => {
    filters.category = v as CategoryOption
  },
})
const categoryChipItems = computed(() =>
  displayCategories.value.map((c) => ({
    value: c.id,
    label: c.name,
    accent: 'primary' as const,
    count: c.count,
  }))
)

const { page, totalPages, setPage } = usePagination({
  total,
  pageSize: limit,
  initialPage,
  resetOnTotalChange: false,
})

// URL 分页参数同步（page 走 history.replaceState，保持深链可分享）
watch(
  () => route.query.page,
  (pageQuery) => {
    const parsed = Number(pageQuery)
    if (Number.isFinite(parsed) && parsed >= 1 && parsed !== page.value) {
      page.value = parsed
    }
  }
)

watch(page, (pageNo) => {
  const params = new URLSearchParams(window.location.search)
  if (pageNo > 1) params.set('page', String(pageNo))
  else params.delete('page')
  const search = params.toString()
  const nextUrl = `${window.location.pathname}${search ? `?${search}` : ''}`
  window.history.replaceState(null, '', nextUrl)
})

// ─── 分页切片（卡片只展示静态截图，不加载、不编译任何游戏源码） ────────
type GameCard = LocalGame

const games = computed<GameCard[]>(() => {
  const start = (page.value - 1) * limit
  return filteredGames.value.slice(start, start + limit)
})

/** 卡片预览图：public/games/{id}.webp，由脚本批量截取游戏真实画面生成 */
function coverUrl(id: string): string {
  return `/games/${id}.webp`
}

/** 封面加载失败（如新游戏尚未生成截图）时回退到分类色渐变占位 */
const brokenCovers = ref<Record<string, boolean>>({})
function onCoverError(id: string) {
  brokenCovers.value = { ...brokenCovers.value, [id]: true }
}

function categoryName(id: string): string {
  return localGameCategoryMap.get(id as GameCategory)?.name ?? ''
}

function categoryColor(id: string): string {
  return localGameCategoryMap.get(id as GameCategory)?.color ?? 'rgb(var(--color-primary-rgb))'
}

function handleGameClick(game: GameCard) {
  const { href } = router.resolve({ name: 'GameDetail', params: { id: game.id } })
  window.open(href, '_blank', 'noopener,noreferrer')
}

const filterBarRef = ref<InstanceType<typeof SearchFilterBar> | null>(null)

const { activeIndex: keyboardActiveIndex } = useListShortcuts<GameCard>({
  items: games,
  onOpen: handleGameClick,
  searchRef: filterBarRef,
})

// 筛选条件变化时重置到第 1 页
watch([() => filters.category, () => filters.sort, () => debouncedFilters.value.search], () => {
  if (page.value !== 1) {
    page.value = 1
  }
})

const displayCategories = computed<FilterOption[]>(() => [
  { id: 'all', name: '全部类型', count: localGames.length },
  ...categories.value,
])

const sidebarItems = computed(() => [
  {
    id: 'all',
    label: '全部游戏',
    count: localGames.length,
    icon: 'ms:sports_esports',
  },
  ...categories.value.map((cat) => ({
    id: cat.id,
    label: cat.name,
    count: cat.count,
    icon: localGameCategoryMap.get(cat.id as GameCategory)?.icon,
  })),
])

/** 页头描述：选中具体分类时展示该分类说明，否则展示总览简介 */
const pageDescription = computed(() => {
  if (filters.category !== 'all') {
    const meta = localGameCategoryMap.get(filters.category)
    const count = total.value
    return `${meta?.description ?? ''}共 ${count} 款游戏。`
  }
  return `收录 ${localGames.length} 款可试玩的 HTML5 小游戏，涵盖益智、棋牌、动作与休闲四大类，点击卡片进入游戏页即可开玩。桌面与触屏均可操作。`
})

function handlePageChange(targetPage: number) {
  setPage(targetPage)
}

// 深链超范围页码 clamp，避免 ?page=999 出现空屏
watch(
  totalPages,
  (tp) => {
    if (page.value > tp) page.value = tp
    else if (page.value < 1) page.value = 1
  },
  { immediate: true }
)
</script>

<template>
  <div class="games-page">
    <!-- ─── 页头 ─── -->
    <header class="games-page__header">
      <div class="games-page__heading">
        <p class="games-page__eyebrow">
          <span class="games-page__eyebrow-dot" aria-hidden="true"></span>
          HTML5 ARCADE
        </p>
        <h1 class="games-page__title">游戏大厅</h1>
        <p class="games-page__desc">{{ pageDescription }}</p>
      </div>
    </header>

    <!-- ─── 筛选工具栏 ─── -->
    <SearchFilterBar
      ref="filterBarRef"
      v-model:search="filters.search"
      class="games-page__toolbar"
      placeholder="搜索游戏、标签..."
      @clear="filters.search = ''"
    >
      <template #left>
        <span class="sort-label">排序</span>
        <CategoryChips
          v-model="sortKey"
          :items="
            sortOptions.map((opt) => ({
              value: opt.id,
              label: opt.name,
              accent: 'primary' as const,
            }))
          "
          size="sm"
        />
      </template>

      <template #center>
        <CategoryChips v-model="categoryKey" :items="categoryChipItems" size="sm" />
      </template>
    </SearchFilterBar>

    <!-- ─── 主体：侧栏 + 卡片网格 ─── -->
    <div class="games-page__layout">
      <CategorySidebar
        :items="sidebarItems"
        :active-id="filters.category"
        title="游戏类型"
        @select="(id) => (filters.category = id as CategoryOption)"
      />

      <div class="games-page__main">
        <!-- 空态 -->
        <div v-if="games.length === 0" class="games-page__empty">
          <AppIcon icon="ms:search_off" :size="36" />
          <h2 class="games-page__empty-title">没有找到匹配的游戏</h2>
          <p class="games-page__empty-desc">换个关键词试试，或清除筛选条件浏览全部游戏。</p>
          <button
            type="button"
            class="games-page__empty-reset"
            @click="
              () => {
                filters.search = ''
                filters.category = 'all'
              }
            "
          >
            清除筛选
          </button>
        </div>

        <div v-else class="games-grid">
          <article
            v-for="(item, index) in games"
            :key="item.id"
            class="game-card"
            :class="{ 'is-keyboard-active': keyboardActiveIndex === index }"
            :style="{ '--cat-color': categoryColor(item.category) }"
            :data-card-index="index"
            tabindex="0"
            role="link"
            :aria-label="`打开游戏：${item.title}`"
            @click="handleGameClick(item)"
            @keydown.enter="handleGameClick(item)"
          >
            <div class="game-card__preview">
              <img
                v-if="!brokenCovers[item.id]"
                class="game-card__image"
                :src="coverUrl(item.id)"
                :alt="`${item.title} 游戏截图`"
                loading="lazy"
                decoding="async"
                @error="onCoverError(item.id)"
              />
              <div v-else class="game-card__fallback">
                <span class="game-card__fallback-emoji">🎮</span>
                <span class="game-card__fallback-title">{{ item.title }}</span>
              </div>
            </div>
            <div class="game-card__info">
              <div class="game-card__meta">
                <h2 class="game-card__title">{{ item.title }}</h2>
                <span class="game-card__category">{{ categoryName(item.category) }}</span>
              </div>
            </div>
          </article>
        </div>

        <Pagination
          :page="page"
          :total-pages="totalPages"
          :total="total"
          :page-size="limit"
          @update:page="handlePageChange"
        />
      </div>
    </div>

    <SiteFooter />
  </div>
</template>

<style scoped>
.games-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-8) var(--page-padding-x) var(--space-10);
}

/* ─── 页头 ─── */
.games-page__header {
  margin-bottom: var(--space-5);
}

.games-page__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 0 var(--space-2);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
}

.games-page__eyebrow-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 8px rgb(var(--color-primary-rgb) / 0.6);
}

.games-page__title {
  margin: 0 0 var(--space-2);
  font-family: var(--font-heading);
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.2;
  color: rgb(var(--color-text-rgb));
}

.games-page__desc {
  margin: 0;
  max-width: 640px;
  font-size: 0.9375rem;
  line-height: 1.6;
  color: rgb(var(--color-text-secondary-rgb));
}

/* ─── 布局 ─── */
.games-page__toolbar {
  margin-bottom: var(--space-5);
}

.games-page__layout {
  display: flex;
  gap: var(--space-5);
  align-items: flex-start;
}

.games-page__main {
  flex: 1;
  min-width: 0;
}

/* ─── 卡片网格 ─── */
.games-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: var(--space-5) var(--space-4);
}

/* ─── 空态 ─── */
.games-page__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-16) var(--space-4);
  text-align: center;
  color: rgb(var(--color-text-secondary-rgb));
}

.games-page__empty-title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: 1.125rem;
  font-weight: 600;
  color: rgb(var(--color-text-rgb));
}

.games-page__empty-desc {
  margin: 0;
  font-size: 0.875rem;
}

.games-page__empty-reset {
  min-height: 44px;
  margin-top: var(--space-2);
  padding: 0 20px;
  border-radius: 999px;
  border: 1px solid rgb(var(--color-primary-rgb) / 0.35);
  background: rgb(var(--color-primary-rgb) / 0.12);
  color: rgb(var(--color-primary-rgb));
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);
}

.games-page__empty-reset:hover {
  background: rgb(var(--color-primary-rgb) / 0.2);
  border-color: rgb(var(--color-primary-rgb) / 0.55);
}

/* ─── Sort label inside SearchFilterBar ─── */
.sort-label {
  display: inline-flex;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
  margin-right: var(--space-1);
}

/* ─── Game Card（紧凑风格：深色底 + 分类色 hover 边框 + 上移阴影） ─── */
.game-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  cursor: pointer;
  position: relative;
}

.game-card__preview {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: rgb(var(--color-surface-dim-rgb));
  border: 1px solid rgb(var(--color-text-rgb) / 0.06);
  box-shadow:
    0 1px 4px rgb(var(--color-shadow-rgb) / 0.04),
    0 4px 12px rgb(var(--color-shadow-rgb) / 0.04);
  contain: layout style;
  transition:
    transform var(--duration-base) var(--ease-out),
    border-color var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out);
}

.game-card:hover .game-card__preview,
.game-card:focus-visible .game-card__preview,
.game-card.is-keyboard-active .game-card__preview {
  border-color: color-mix(
    in srgb,
    var(--cat-color, rgb(var(--color-primary-rgb))) 40%,
    transparent
  );
  transform: translateY(-4px);
  box-shadow:
    0 8px 24px rgb(var(--color-shadow-rgb) / 0.08),
    0 2px 8px color-mix(in srgb, var(--cat-color) 12%, transparent);
}

.game-card__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--duration-base) var(--ease-out);
}

/* ─── 封面加载失败回退（渐变 + 游戏名） ─── */
.game-card__fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  height: 100%;
  background:
    radial-gradient(
      60% 60% at 50% 30%,
      color-mix(in srgb, var(--cat-color) 24%, transparent),
      transparent 70%
    ),
    linear-gradient(160deg, rgb(var(--color-surface-rgb)), rgb(var(--color-surface-dim-rgb)));
}

.game-card__fallback-emoji {
  font-size: 2rem;
  filter: drop-shadow(0 0 12px color-mix(in srgb, var(--cat-color) 50%, transparent));
}

.game-card__fallback-title {
  font-size: 0.8125rem;
  font-weight: 600;
  color: rgb(var(--color-text-secondary-rgb));
}

.game-card:hover .game-card__image,
.game-card:focus-visible .game-card__image,
.game-card.is-keyboard-active .game-card__image {
  transform: scale(1.05);
}

.game-card__info {
  padding: 0 4px;
}

.game-card__meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.game-card__title {
  margin: 0;
  flex: 1;
  min-width: 0;
  font-size: 0.95rem;
  font-weight: 600;
  letter-spacing: -0.006em;
  line-height: 1.35;
  color: rgb(var(--color-text-rgb));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color var(--duration-base) var(--ease-out);
}

.game-card:hover .game-card__title,
.game-card:focus-visible .game-card__title,
.game-card.is-keyboard-active .game-card__title {
  color: var(--cat-color, rgb(var(--color-primary-rgb)));
}

.game-card__category {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 12%, transparent);
  color: color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 90%, transparent);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.6;
}

/* ─── Keyboard Active（键盘导航选中态） ─── */
.game-card.is-keyboard-active {
  outline: 3px solid
    color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 60%, transparent);
  outline-offset: 6px;
  border-radius: var(--radius-lg);
}

/* ─── Responsive ─── */
/* 平板：侧栏收起，chips 承担分类筛选 */
@media (max-width: 1279px) {
  .games-page__layout {
    display: block;
  }

  .games-page__layout > :first-child {
    display: none;
  }
}

/* 窄屏：单列/双列网格，页头与边距收紧 */
@media (max-width: 767px) {
  .games-page {
    padding: var(--space-5) var(--space-4) var(--space-8);
  }

  .games-page__title {
    font-size: 1.5rem;
  }

  .games-grid {
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: var(--space-4) var(--space-3);
  }
}

/* ─── Reduced Motion（关闭上移/放大动效） ─── */
@media (prefers-reduced-motion: reduce) {
  .game-card:hover .game-card__preview,
  .game-card:focus-visible .game-card__preview,
  .game-card.is-keyboard-active .game-card__preview {
    transform: none;
  }

  .game-card:hover .game-card__image,
  .game-card:focus-visible .game-card__image,
  .game-card.is-keyboard-active .game-card__image {
    transform: none;
  }
}
</style>
