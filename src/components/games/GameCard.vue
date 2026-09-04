<script setup lang="ts">
/**
 * GameCard - 游戏卡片（普通 / featured 精选两档）
 *
 * 从 GamesPage 抽出并富化：
 * - 封面（缺图回退分类色渐变占位，组件内部管理）
 * - hover / 触屏 :active 播放浮层（▶ 圆钮 + 开玩）
 * - 标题 + 分类 pill + 描述（普通 1 行 / featured 2 行）+ 标签 chips（≤2）
 * - 键盘导航选中态（active 时分类色 outline）
 *
 * 分类色经 --cat-color 注入；attrs（含 data-card-index）透传根元素，
 * 供 useListShortcuts 的 scrollIntoView 定位。
 */
import { computed, ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { localGameCategoryMap } from '@/config/games'
import type { LocalGame } from '@/config/games'

const props = withDefaults(
  defineProps<{
    game: LocalGame
    /** 精选变体：描述 2 行、卡体更大气 */
    featured?: boolean
    /** 键盘导航选中态 */
    active?: boolean
  }>(),
  {
    featured: false,
    active: false,
  }
)

const emit = defineEmits<{
  open: [game: LocalGame]
}>()

/** 封面加载失败时回退分类色渐变占位 */
const broken = ref(false)

const categoryName = computed(() => localGameCategoryMap.get(props.game.category)?.name ?? '')
const categoryColor = computed(
  () => localGameCategoryMap.get(props.game.category)?.color ?? 'rgb(var(--color-primary-rgb))'
)
const cardStyle = computed(() => ({ '--cat-color': categoryColor.value }))
const visibleTags = computed(() => props.game.tags.slice(0, 2))
</script>

<template>
  <article
    class="game-card"
    :class="{ 'is-keyboard-active': active, 'game-card--featured': featured }"
    :style="cardStyle"
    tabindex="0"
    role="link"
    :aria-label="`打开游戏：${game.title}`"
    @click="emit('open', game)"
    @keydown.enter="emit('open', game)"
  >
    <div class="game-card__preview">
      <img
        v-if="!broken"
        class="game-card__image"
        :src="`/games/${game.id}.webp`"
        :alt="`${game.title} 游戏截图`"
        loading="lazy"
        decoding="async"
        @error="broken = true"
      />
      <div v-else class="game-card__fallback">
        <span class="game-card__fallback-emoji">🎮</span>
        <span class="game-card__fallback-title">{{ game.title }}</span>
      </div>

      <!-- 播放浮层：hover / 键盘选中 / 触屏按压均可见；不拦截卡片点击 -->
      <div class="game-card__play" aria-hidden="true">
        <span class="game-card__play-btn">
          <AppIcon icon="ms:play_arrow" :size="26" />
        </span>
        <span class="game-card__play-text">开玩</span>
      </div>
    </div>

    <div class="game-card__info">
      <div class="game-card__meta">
        <h2 class="game-card__title">{{ game.title }}</h2>
        <span class="game-card__category">{{ categoryName }}</span>
      </div>
      <p class="game-card__desc">{{ game.description }}</p>
      <div v-if="visibleTags.length" class="game-card__tags">
        <span v-for="tag in visibleTags" :key="tag" class="game-card__tag">{{ tag }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.game-card {
  display: flex;
  flex-direction: column;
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

/* ─── 播放浮层 ─── */
.game-card__play {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  background: rgb(0 0 0 / 0.45);
  opacity: 0;
  transition: opacity var(--duration-fast) var(--ease-out);
  pointer-events: none;
}

.game-card:hover .game-card__play,
.game-card:focus-visible .game-card__play,
.game-card:active .game-card__play,
.game-card.is-keyboard-active .game-card__play {
  opacity: 1;
}

.game-card__play-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgb(var(--color-surface-rgb) / 0.92);
  border: 2px solid color-mix(in srgb, var(--cat-color) 70%, transparent);
  color: var(--cat-color, rgb(var(--color-primary-rgb)));
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
  transform: scale(0.9);
  transition: transform var(--duration-base) var(--ease-out);
}

.game-card:hover .game-card__play-btn,
.game-card:focus-visible .game-card__play-btn,
.game-card:active .game-card__play-btn,
.game-card.is-keyboard-active .game-card__play-btn {
  transform: scale(1);
}

.game-card__play-text {
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  color: rgb(var(--color-text-rgb));
}

/* ─── 信息区 ─── */
.game-card__info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 4px;
  margin-top: 10px;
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

.game-card__desc {
  margin: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  overflow: hidden;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: rgb(var(--color-text-secondary-rgb) / 0.85);
}

.game-card--featured .game-card__desc {
  -webkit-line-clamp: 2;
  min-height: calc(2 * 1.5 * 0.8125rem);
}

.game-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.game-card__tag {
  padding: 1px 8px;
  border-radius: 999px;
  background: rgb(var(--color-text-rgb) / 0.05);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.14);
  color: rgb(var(--color-text-secondary-rgb) / 0.8);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  line-height: 1.5;
  white-space: nowrap;
}

/* ─── Keyboard Active（键盘导航选中态） ─── */
.game-card.is-keyboard-active {
  outline: 3px solid
    color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 60%, transparent);
  outline-offset: 6px;
  border-radius: var(--radius-lg);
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

  .game-card__play,
  .game-card__play-btn {
    transition: none;
  }
}
</style>
