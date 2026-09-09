<script setup lang="ts">
/**
 * HallHero - 大厅首屏区（v2 替代原 HeroSection 轮播）
 *
 * 决策 5B：取消大图轮播，改为「欢迎区 + 主搜索 + 核心精选静态横带」。
 * - 主搜索上提为首屏焦点（v-model 与父级 useListFilter 同一状态，防抖/URL 同步在父级）；
 * - 精选带取「核心精选」分组，横向 snap 滚动，无自动轮播、无定时器；
 * - expose focus() 供 useListShortcuts 的「/」快捷键聚焦。
 */
import { ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import GameCard from '@/components/games/GameCard.vue'
import type { LocalGame } from '@/config/games'

defineProps<{
  /** 精选游戏（建议 4 款） */
  featured: LocalGame[]
  /** 游戏总数 */
  total: number
}>()

const emit = defineEmits<{
  open: [game: LocalGame]
  random: []
}>()

const search = defineModel<string>('search', { default: '' })
const inputRef = ref<HTMLInputElement | null>(null)

function focus() {
  inputRef.value?.focus()
}
defineExpose({ focus })

function clearSearch() {
  search.value = ''
  inputRef.value?.focus()
}
</script>

<template>
  <section class="hall-hero">
    <div class="hall-hero__glow" aria-hidden="true"></div>

    <div class="hall-hero__main">
      <p class="hall-hero__eyebrow">
        <span class="hall-hero__eyebrow-dot" aria-hidden="true"></span>
        HTML5 ARCADE
      </p>
      <h1 class="hall-hero__title">{{ total }} 款小游戏，打开就玩</h1>
      <p class="hall-hero__desc">益智 · 棋牌 · 动作 · 休闲，支持键盘、鼠标与触屏；无需加载安装，最高分自动保存在本机。</p>

      <div class="hall-hero__searchrow">
        <div class="hall-hero__search">
          <AppIcon class="hall-hero__search-icon" icon="ms:search" :size="19" />
          <input
            ref="inputRef"
            v-model="search"
            class="hall-hero__input"
            type="search"
            placeholder="搜索游戏名或标签…"
            aria-label="搜索游戏"
          />
          <button
            v-if="search"
            type="button"
            class="hall-hero__clear"
            aria-label="清空搜索"
            @click="clearSearch"
          >
            <AppIcon icon="ms:close" :size="14" />
          </button>
          <kbd v-else class="hall-hero__kbd" aria-hidden="true">/</kbd>
        </div>
        <button type="button" class="hall-hero__random" @click="emit('random')">
          <AppIcon icon="ms:casino" :size="18" />
          <span>随机开玩</span>
        </button>
      </div>
    </div>

    <div v-if="featured.length" class="hall-hero__featured">
      <div class="hall-hero__featured-head">
        <h2 class="hall-hero__featured-title">
          <AppIcon icon="ms:workspace_premium" :size="16" />
          核心精选
        </h2>
        <span class="hall-hero__featured-meta">编辑挑过，开局不踩雷</span>
      </div>
      <div class="hall-hero__strip" role="list">
        <div v-for="game in featured" :key="game.id" class="hall-hero__strip-item" role="listitem">
          <GameCard :game="game" @open="emit('open', game)" />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hall-hero {
  position: relative;
  overflow: hidden;
  margin-bottom: var(--space-6);
  padding: var(--space-7) var(--space-6) var(--space-6);
  border-radius: var(--radius-card);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.1);
  background: linear-gradient(
    165deg,
    rgb(var(--color-surface-rgb) / 0.92),
    rgb(var(--color-surface-dim-rgb) / 0.96)
  );
}

.hall-hero__glow {
  position: absolute;
  pointer-events: none;
  width: 640px;
  height: 440px;
  top: -240px;
  right: -130px;
  /* 柔边直接由渐变色标承担，不用 filter: blur(70px)：
     按需出帧的环境里每个合成帧都要为高斯模糊付绘制税 */
  background: radial-gradient(
    closest-side,
    rgb(var(--color-primary-rgb) / 0.15),
    rgb(var(--color-primary-rgb) / 0.05) 55%,
    transparent 78%
  );
}

.hall-hero__main {
  position: relative;
  max-width: 640px;
}

.hall-hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
}

.hall-hero__eyebrow-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 8px rgb(var(--color-primary-rgb) / 0.7);
}

.hall-hero__title {
  margin: 0 0 var(--space-2);
  font-family: var(--font-heading);
  font-size: clamp(1.625rem, 3.4vw, 2.25rem);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.18;
  color: rgb(var(--color-text-rgb));
}

.hall-hero__desc {
  margin: 0 0 var(--space-5);
  font-size: 0.9375rem;
  line-height: 1.65;
  color: rgb(var(--color-text-secondary-rgb));
}

/* ─── 搜索行 ─── */
.hall-hero__searchrow {
  display: flex;
  gap: var(--space-3);
  align-items: stretch;
}

.hall-hero__search {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
}

.hall-hero__search-icon {
  position: absolute;
  left: var(--space-4);
  color: rgb(var(--color-text-secondary-rgb) / 0.55);
  pointer-events: none;
}

.hall-hero__input {
  width: 100%;
  height: 48px;
  padding: 0 44px 0 46px;
  border-radius: var(--radius-card);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.22);
  background: rgb(var(--color-background-rgb) / 0.6);
  color: rgb(var(--color-text-rgb));
  font-family: var(--font-body);
  font-size: 0.9375rem;
  transition:
    border-color var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out),
    background var(--duration-base) var(--ease-out);
}

.hall-hero__input::placeholder {
  color: rgb(var(--color-text-secondary-rgb) / 0.5);
}

.hall-hero__input:focus {
  outline: none;
  background: rgb(var(--color-background-rgb) / 0.9);
  border-color: rgb(var(--color-primary-rgb) / 0.55);
  box-shadow: 0 0 0 3px rgb(var(--color-primary-rgb) / 0.12);
}

.hall-hero__input[type='search']::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

.hall-hero__clear {
  position: absolute;
  right: var(--space-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: rgb(var(--color-text-secondary-rgb) / 0.16);
  color: rgb(var(--color-text-rgb));
  cursor: pointer;
  transition: background var(--duration-fast) var(--ease-out);
}

.hall-hero__clear:hover {
  background: rgb(var(--color-primary-rgb) / 0.25);
  color: rgb(var(--color-primary-rgb));
}

.hall-hero__kbd {
  position: absolute;
  right: var(--space-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.25);
  background: rgb(var(--color-text-rgb) / 0.05);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
}

.hall-hero__random {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
  height: 48px;
  padding: 0 var(--space-5);
  border-radius: var(--radius-card);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.25);
  background: rgb(var(--color-text-rgb) / 0.04);
  color: rgb(var(--color-text-rgb) / 0.9);
  font-family: var(--font-body);
  font-size: 0.9375rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    transform var(--duration-fast) var(--ease-out);
}

.hall-hero__random:hover {
  background: rgb(var(--color-primary-rgb) / 0.1);
  border-color: rgb(var(--color-primary-rgb) / 0.45);
  color: rgb(var(--color-primary-rgb));
}

.hall-hero__random:active {
  transform: scale(0.97);
}

/* ─── 精选横带 ─── */
.hall-hero__featured {
  position: relative;
  margin-top: var(--space-6);
  padding-top: var(--space-5);
  border-top: 1px solid rgb(var(--color-border-glass-rgb) / 0.08);
}

.hall-hero__featured-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.hall-hero__featured-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 700;
  color: rgb(var(--color-text-rgb));
}

.hall-hero__featured-title :deep(.material-symbols-outlined) {
  color: rgb(var(--color-accent-amber-rgb));
  font-size: 18px;
}

.hall-hero__featured-meta {
  font-size: 0.8125rem;
  color: rgb(var(--color-text-secondary-rgb) / 0.6);
}

.hall-hero__strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

/* ─── 响应式 ─── */
@media (max-width: 1023px) {
  .hall-hero__strip {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    gap: var(--space-3);
    padding-bottom: var(--space-1);
    scrollbar-width: none;
  }
  .hall-hero__strip::-webkit-scrollbar {
    display: none;
  }
  .hall-hero__strip-item {
    flex: 0 0 200px;
    scroll-snap-align: start;
  }
}

@media (max-width: 640px) {
  .hall-hero {
    padding: var(--space-5) var(--space-4) var(--space-5);
  }

  .hall-hero__searchrow {
    flex-direction: column;
  }

  .hall-hero__random {
    justify-content: center;
    width: 100%;
  }

  .hall-hero__strip-item {
    flex-basis: 158px;
  }
}
</style>
