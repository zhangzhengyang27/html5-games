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
import HeroSection from '@/components/games/HeroSection.vue'
import GameCard from '@/components/games/GameCard.vue'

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

// ─── 分页切片 ───
const games = computed<LocalGame[]>(() => {
  const start = (page.value - 1) * limit
  return filteredGames.value.slice(start, start + limit)
})

function openGame(game: LocalGame) {
  const { href } = router.resolve({ name: 'GameDetail', params: { id: game.id } })
  window.open(href, '_blank', 'noopener,noreferrer')
}

/** 随机开玩：从全部游戏中随机一款，新标签页打开 */
function openRandomGame() {
  const game = localGames[Math.floor(Math.random() * localGames.length)]
  if (game) openGame(game)
}

// ─── 精选推荐（核心精选分组，sortOrder 前 4；仅无筛选第 1 页展示） ───
const spotlightGames = computed<LocalGame[]>(() =>
  localGames
    .filter((g) => g.group === '核心精选')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 4)
)

const showSpotlight = computed(
  () =>
    filters.category === 'all' &&
    filters.sort === 'latest' &&
    !debouncedFilters.value.search.trim() &&
    page.value === 1
)

const filterBarRef = ref<InstanceType<typeof SearchFilterBar> | null>(null)

const { activeIndex: keyboardActiveIndex } = useListShortcuts<LocalGame>({
  items: games,
  onOpen: openGame,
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

/** 当前分类显示名（全部游戏区块标题的计数后缀） */
const activeCategoryName = computed(() =>
  filters.category === 'all' ? '全部分类' : (localGameCategoryMap.get(filters.category)?.name ?? '')
)

/** Hero 描述：选中具体分类时展示该分类说明，否则展示总览简介 */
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

function clearFilters() {
  filters.search = ''
  filters.category = 'all'
}
</script>

<template>
  <div class="games-page">
    <!-- ─── 门户 Hero ─── -->
    <HeroSection
      :total="localGames.length"
      :category-count="localGameCategories.length"
      :description="pageDescription"
      @random="openRandomGame"
    />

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

    <!-- ─── 主体：侧栏 + 内容列 ─── -->
    <div class="games-page__layout">
      <CategorySidebar
        :items="sidebarItems"
        :active-id="filters.category"
        title="游戏类型"
        @select="(id) => (filters.category = id as CategoryOption)"
      />

      <div class="games-page__main">
        <!-- 精选推荐：仅默认视图（全部分类 / 默认排序 / 无搜索词 / 第 1 页）展示 -->
        <section v-if="showSpotlight" class="games-page__spotlight" aria-label="精选推荐">
          <header class="section-head">
            <h2 class="section-head__title"><span class="section-head__star">★</span> 精选推荐</h2>
            <span class="section-head__meta">{{ spotlightGames.length }} 款核心精选</span>
          </header>
          <div class="spotlight-grid">
            <GameCard
              v-for="game in spotlightGames"
              :key="game.id"
              :game="game"
              featured
              @open="openGame"
            />
          </div>
        </section>

        <!-- 全部游戏 -->
        <section class="games-page__all" aria-label="全部游戏">
          <header class="section-head">
            <h2 class="section-head__title">全部游戏</h2>
            <span class="section-head__meta">{{ total }} 款 · {{ activeCategoryName }}</span>
          </header>

          <!-- 空态 -->
          <div v-if="games.length === 0" class="games-page__empty">
            <AppIcon icon="ms:search_off" :size="36" />
            <h3 class="games-page__empty-title">没有找到匹配的游戏</h3>
            <p class="games-page__empty-desc">换个关键词试试，或清除筛选条件浏览全部游戏。</p>
            <button type="button" class="games-page__empty-reset" @click="clearFilters">
              清除筛选
            </button>
          </div>

          <div v-else class="games-grid">
            <GameCard
              v-for="(game, index) in games"
              :key="game.id"
              :game="game"
              :active="keyboardActiveIndex === index"
              :data-card-index="index"
              @open="openGame"
            />
          </div>

          <Pagination
            :page="page"
            :total-pages="totalPages"
            :total="total"
            :page-size="limit"
            @update:page="handlePageChange"
          />
        </section>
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

/* ─── 区块标题（mono 小标签风） ─── */
.section-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.section-head__title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgb(var(--color-text-rgb) / 0.9);
}

.section-head__star {
  color: rgb(var(--color-primary-rgb));
  font-size: 0.875rem;
}

.section-head__meta {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  color: rgb(var(--color-text-secondary-rgb) / 0.6);
}

/* ─── 精选推荐 ─── */
.games-page__spotlight {
  margin-bottom: var(--space-8);
}

.spotlight-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-5) var(--space-4);
}

/* ─── 全部游戏网格 ─── */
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

/* 窄屏：精选 2 列、网格收紧、页边距压缩 */
@media (max-width: 1023px) {
  .spotlight-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .games-page {
    padding: var(--space-5) var(--space-4) var(--space-8);
  }

  .games-grid {
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: var(--space-4) var(--space-3);
  }

  .games-page__spotlight {
    margin-bottom: var(--space-6);
  }
}
</style>
