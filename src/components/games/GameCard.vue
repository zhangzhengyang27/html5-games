<script setup lang="ts">
/**
 * GameCard - 游戏卡片（「图即卡」门户形态）
 *
 * v2 重构：封面统一由 GameCover 程序化生成，消除截图/占位混排的 demo 感；
 * 圆角、间距、描边全部走设计令牌；保留点击 / 键盘打开、精选角标、播放浮层。
 * 分类色经 --cat-color 注入；attrs（含 data-card-index）透传根元素。
 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/common/AppIcon.vue'
import GameCover from '@/components/games/GameCover.vue'
import { localGameCategoryMap } from '@/config/games'
import { prefetchGame } from '@/games/registry'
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

const router = useRouter()
const categoryColor = computed(
  () => localGameCategoryMap.get(props.game.category)?.color ?? 'rgb(var(--color-primary-rgb))'
)
const cardStyle = computed(() => ({ '--cat-color': categoryColor.value }))
const isFeatured = computed(() => props.game.group === '核心精选')

/** 真实链接语义：中键 / Cmd+点击 / 右键菜单由浏览器原生处理（新标签页打开） */
const gameHref = computed(
  () => router.resolve({ name: 'GameDetail', params: { id: props.game.id } }).href
)

function onCardClick(e: MouseEvent) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  emit('open', props.game)
}
</script>

<template>
  <a
    class="game-card"
    :class="{ 'is-keyboard-active': active }"
    :style="cardStyle"
    :href="gameHref"
    :aria-label="`打开游戏：${game.title}`"
    @click="onCardClick"
    @keydown.enter.prevent="emit('open', game)"
    @mouseenter="prefetchGame(game.id)"
    @focusin="prefetchGame(game.id)"
  >
    <div class="game-card__preview">
      <GameCover class="game-card__cover" :game="game" />

      <!-- 精选角标（右上，避开封面左上的分类 pill） -->
      <span v-if="isFeatured" class="game-card__badge">
        <AppIcon icon="ms:star" :size="11" />
        精选
      </span>

      <!-- 需键盘角标（左下，避开右上精选与左上分类 pill）：触屏用户点开前即知 -->
      <span v-if="game.keyboardOnly" class="game-card__badge game-card__badge--kb">
        <AppIcon icon="ms:keyboard" :size="11" />
        需键盘
      </span>

      <!-- 播放浮层：hover / 键盘选中 / 触屏按压（标题与分类由封面承载） -->
      <div class="game-card__play" aria-hidden="true">
        <span class="game-card__play-btn">
          <AppIcon icon="ms:play_arrow" :size="26" />
        </span>
      </div>
    </div>
  </a>
</template>

<style scoped>
.game-card {
  cursor: pointer;
  position: relative;
  outline: none;
}

.game-card__preview {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: rgb(var(--color-surface-dim-rgb));
  border: 1px solid rgb(var(--color-text-rgb) / 0.08);
  transition:
    transform var(--duration-base) var(--ease-out),
    border-color var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out);
}

.game-card__cover {
  transition: transform var(--duration-smooth) var(--ease-out);
}

.game-card:hover .game-card__preview,
.game-card:focus-visible .game-card__preview,
.game-card.is-keyboard-active .game-card__preview {
  transform: translateY(-3px);
  border-color: color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 55%, transparent);
  box-shadow:
    0 12px 28px rgb(var(--color-shadow-rgb) / 0.45),
    0 0 0 1px color-mix(in srgb, var(--cat-color) 22%, transparent),
    0 0 22px color-mix(in srgb, var(--cat-color) 16%, transparent);
}

.game-card:hover .game-card__cover,
.game-card:focus-visible .game-card__cover,
.game-card.is-keyboard-active .game-card__cover {
  transform: scale(1.05);
}

/* ─── 精选角标（右上，避开封面左上分类 pill） ─── */
.game-card__badge {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgb(8 8 14 / 0.62);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 45%, transparent);
  color: color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 80%, white 20%);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.5;
}

/* 需键盘角标：左下中性配色（与右上精选角标区分） */
.game-card__badge--kb {
  top: auto;
  right: auto;
  bottom: var(--space-2);
  left: var(--space-2);
  border-color: rgb(var(--color-text-rgb) / 0.22);
  color: rgb(var(--color-text-rgb) / 0.78);
}

/* ─── 播放浮层 ─── */
.game-card__play {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(4 4 8 / 0.42);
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
  background: rgb(var(--color-surface-rgb) / 0.95);
  border: 2px solid color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 70%, transparent);
  color: var(--cat-color, rgb(var(--color-primary-rgb)));
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
  transform: scale(0.88);
  transition: transform var(--duration-base) var(--ease-spring);
}

.game-card:hover .game-card__play-btn,
.game-card:focus-visible .game-card__play-btn,
.game-card.is-keyboard-active .game-card__play-btn {
  transform: scale(1);
}

/* ─── 键盘焦点 ─── */
.game-card.is-keyboard-active {
  outline: 2px solid
    color-mix(in srgb, var(--cat-color, rgb(var(--color-primary-rgb))) 65%, transparent);
  outline-offset: 3px;
  border-radius: var(--radius-card);
}

@media (prefers-reduced-motion: reduce) {
  .game-card__preview,
  .game-card__cover,
  .game-card__play,
  .game-card__play-btn {
    transition: none;
    transform: none;
  }
}
</style>
