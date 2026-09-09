<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useRouter, useRoute } from 'vue-router'
import { useListFilter } from '@/composables/useListFilter'
import { usePagination } from '@/composables/usePagination'
import { useListShortcuts } from '@/composables/useListShortcuts'
import { rememberLobbyScroll } from '@/router'
import { localGames, localGameCategories, localGameCategoryMap } from '@/config/games'
import type { GameCategory, LocalGame } from '@/config/games'
import type { ListFilterState } from '@/types'
import SiteFooter from '@/components/layout/SiteFooter.vue'
import CategoryChips from '@/components/common/CategoryChips.vue'
import Pagination from '@/components/layout/Pagination.vue'
import AppIcon from '@/components/common/AppIcon.vue'
import HallHero from '@/components/games/HallHero.vue'
import GameCard from '@/components/games/GameCard.vue'

defineOptions({ name: 'GamesPage' })

// 进入游戏前记住大厅滚动位置，返回时由 router scrollBehavior 恢复
onBeforeRouteLeave((to) => {
  if (to.name === 'GameDetail') rememberLobbyScroll(window.scrollY)
})

type CategoryOption = 'all' | GameCategory
type SortOption = 'latest' | 'random'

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

// ─── 分类导航（带图标与计数，全部前端计算） ─────────────────────────────
const categoryItems = computed(() => [
  {
    value: 'all' as const,
    label: '全部',
    count: localGames.length,
    icon: 'ms:apps',
  },
  ...localGameCategories.map((cat) => ({
    value: cat.id,
    label: cat.name,
    count: localGames.filter((g) => g.category === cat.id).length,
    icon: cat.icon,
  })),
])

const sortOptions: { value: SortOption; label: string }[] = [
  { value: 'latest', label: '默认' },
  { value: 'random', label: '随机' },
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
const searchKeyword = computed(() => debouncedFilters.value.search.trim())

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

const { page, totalPages, setPage } = usePagination({
  total,
  pageSize: limit,
  initialPage,
  resetOnTotalChange: false,
})

// URL 分页参数同步（page 走 history.replaceState，保持深链可分享）
watch(
  () => route.query.page,
  (pageQ) => {
    const parsed = Number(pageQ)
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

/** 打开游戏：应用内路由跳转（卡片为真实链接，中键 / Cmd+点击仍可开新标签） */
function openGame(game: LocalGame) {
  void router.push({ name: 'GameDetail', params: { id: game.id } })
}

/** 随机开玩：从全部游戏中随机一款 */
function openRandomGame() {
  const game = localGames[Math.floor(Math.random() * localGames.length)]
  if (game) openGame(game)
}

// ─── 核心精选横带：仅「全部 + 无搜索词」时展示（切分类/搜索词会收起） ───
const featuredGames = computed<LocalGame[]>(() => {
  if (searchKeyword.value || filters.category !== 'all') return []
  return localGames.filter((g) => g.group === '核心精选').slice(0, 4)
})

const heroRef = ref<InstanceType<typeof HallHero> | null>(null)

const { activeIndex: keyboardActiveIndex } = useListShortcuts<LocalGame>({
  items: games,
  onOpen: openGame,
  searchRef: heroRef,
})

// 筛选条件变化时重置到第 1 页
watch([() => filters.category, () => filters.sort, () => debouncedFilters.value.search], () => {
  if (page.value !== 1) {
    page.value = 1
  }
})

/** 结果区标题：搜索时显示搜索结果，否则显示当前分类名 */
const resultTitle = computed(() => {
  if (searchKeyword.value) return '搜索结果'
  if (filters.category === 'all') return '全部游戏'
  return localGameCategoryMap.get(filters.category)?.name ?? '全部游戏'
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
    <!-- ─── 首屏区：欢迎语 + 主搜索 + 核心精选横带（搜索词或非全部分类时自动收起精选） ─── -->
    <HallHero
      ref="heroRef"
      v-model:search="filters.search"
      :featured="featuredGames"
      :total="localGames.length"
      @open="openGame"
      @random="openRandomGame"
    />

    <!-- ─── 分类导航 ─── -->
    <nav class="games-page__cats" aria-label="游戏分类">
      <CategoryChips v-model="categoryKey" :items="categoryItems" aria-label="按分类筛选" />
    </nav>

    <!-- ─── 游戏结果区 ─── -->
    <section class="games-page__all" aria-label="游戏列表">
      <header class="result-head">
        <h2 class="result-head__title">{{ resultTitle }}</h2>
        <span class="result-head__count">{{ total }} 款</span>
        <div class="result-head__spacer"></div>
        <div class="result-head__sort">
          <span class="result-head__sort-label">排序</span>
          <CategoryChips v-model="sortKey" :items="sortOptions" size="sm" />
        </div>
      </header>

      <!-- 空态 -->
      <div v-if="games.length === 0" class="games-page__empty">
        <AppIcon icon="ms:search_off" :size="36" />
        <h3 class="games-page__empty-title">没有找到匹配的游戏</h3>
        <p class="games-page__empty-desc">
          「{{ searchKeyword }}」没有命中结果，换个关键词试试，或清除筛选浏览全部游戏。
        </p>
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

    <SiteFooter />
  </div>
</template>

<style scoped>
.games-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--page-max-width);
  margin: 0 auto;
  padding: var(--space-8) var(--page-padding-x) var(--space-10);
}

/* ─── 分类导航 ─── */
.games-page__cats {
  margin-bottom: var(--space-5);
}

/* ─── 结果区标题行 ─── */
.result-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.result-head__title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-heading);
  font-size: 1.0625rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: rgb(var(--color-text-rgb));
}

.result-head__title::before {
  content: '';
  width: 4px;
  height: 16px;
  border-radius: 999px;
  background: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 8px rgb(var(--color-primary-rgb) / 0.5);
}

.result-head__count {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-text-secondary-rgb) / 0.65);
}

.result-head__spacer {
  flex: 1;
}

.result-head__sort {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.result-head__sort-label {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
}

/* ─── 游戏网格：固定列数阶（替代 auto-fill 裸值） ─── */
.games-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--grid-gap);
}

@media (max-width: 1279px) {
  .games-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

@media (max-width: 1023px) {
  .games-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .games-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--grid-gap-compact);
  }
}

@media (max-width: 479px) {
  .games-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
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

/* ─── 响应式 ─── */
@media (max-width: 767px) {
  .games-page {
    padding: var(--space-5) var(--space-4) var(--space-8);
  }

  .result-head {
    flex-wrap: wrap;
    gap: var(--space-2);
  }
}
</style>
