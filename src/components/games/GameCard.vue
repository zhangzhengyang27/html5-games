<script setup lang="ts">
/**
 * GameCard - 游戏卡片（「图即卡」形态，对齐主流游戏门户模式）
 *
 * 调研结论（CrazyGames / Poki 类门户）：
 * - 封面占卡片 100%，标题 + 分类压在底部渐变 scrim 上，无图下文字区
 * - 文字量降到最低（标题 + 分类 pill + 精选角标）
 * - hover / 触屏按压浮出播放浮层；键盘选中分类色 outline
 *
 * 分类色经 --cat-color 注入；attrs（含 data-card-index）透传根元素。
 */
import { computed, ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { localGameCategoryMap } from '@/config/games'
import type { LocalGame } from '@/config/games'

const props = withDefaults(
  defineProps<{
    game: LocalGame
    /** 键盘导航选中态 */
    active?: boolean
  }>(),
  {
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
const isFeatured = computed(() => props.game.group === '核心精选')
</script>

<template>
  <article
    class="game-card"
    :class="{ 'is-keyboard-active': active }"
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

      <!-- 精选角标：卡片上唯一的附加信息（门户惯例） -->
      <span v-if="isFeatured" class="game-card__badge" aria-label="核心精选">★ 精选</span>

      <!-- 底部 scrim：标题 + 分类压图 -->
      <div class="game-card__scrim">
        <h2 class="game-card__title">{{ game.title }}</h2>
        <span class="game-card__category">{{ categoryName }}</span>
      </div>

      <!-- 播放浮层：hover / 键盘选中 / 触屏按压；不拦截卡片点击 -->
      <div class="game-card__play" aria-hidden="true">
        <span class="game-card__play-btn">
          <AppIcon icon="ms:play_arrow" :size="28" />
        </span>
        <span class="game-card__play-text">开玩</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.game-card {
  cursor: pointer;
  position: relative;
}

.game-card__preview {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: rgb(var(--color-surface-dim-rgb));
  border: 1px solid rgb(var(--color-text-rgb) / 0.07);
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
    var(--cat-color, rgb(var(--color-primary-rgb))) 45%,
    transparent
  );
  transform: translateY(-3px);
  box-shadow:
    0 10px 28px rgb(var(--color-shadow-rgb) / 0.4),
    0 0 20px color-mix(in srgb, var(--cat-color) 18%, transparent);
}

/* 封面：深底展台策略——截图做轻度饱和/对比增强，让图成为页面最亮的元素 */
.game-card__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(1.12) contrast(1.05);
  transition: transform var(--duration-base) var(--ease-out);
}

.game-card:hover .game-card__image,
.game-card:focus-visible .game-card__image,
.game-card.is-keyboard-active .game-card__image {
  transform: scale(1.06);
}

/* ─── 封面加载失败回退 ─── */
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
      color-mix(in srgb, var(--cat-color) 26%, transparent),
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
  color: rgb(var(--color-text-rgb));
}

/* ─── 精选角标 ─── */
.game-card__badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 3;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 88%, black 12%);
  color: rgb(12 12 18);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.5;
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.35);
}

/* ─── 底部 scrim（标题压图） ─── */
.game-card__scrim {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-8) var(--space-3) var(--space-2);
  background: linear-gradient(
    to top,
    rgb(4 4 8 / 0.88) 0%,
    rgb(4 4 8 / 0.45) 65%,
    transparent 100%
  );
}

.game-card__title {
  margin: 0;
  flex: 1;
  min-width: 0;
  font-size: 0.9375rem;
  font-weight: 600;
  letter-spacing: -0.005em;
  line-height: 1.3;
  color: rgb(var(--color-text-rgb));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.6);
}

.game-card__category {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(
    in srgb,
    var(--cat-color, rgb(var(--color-primary-rgb))) 24%,
    rgb(8 8 14 / 0.6)
  );
  color: color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 85%, white 15%);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.6;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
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
  background: rgb(4 4 8 / 0.5);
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
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: rgb(var(--color-surface-rgb) / 0.94);
  border: 2px solid color-mix(in srgb, var(--cat-color) 70%, transparent);
  color: var(--cat-color, rgb(var(--color-primary-rgb)));
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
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

/* ─── Keyboard Active ─── */
.game-card.is-keyboard-active {
  outline: 3px solid
    color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 60%, transparent);
  outline-offset: 4px;
  border-radius: var(--radius-lg);
}

/* ─── Reduced Motion ─── */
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
