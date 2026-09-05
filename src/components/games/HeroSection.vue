<script setup lang="ts">
/**
 * HeroSection - 门户 Hero：核心精选轮播大图（「Hero 即游戏」）
 *
 * 调研结论：游戏门户首屏的大视觉应是游戏画面本身，而非文字统计块。
 * 本组件轮播传入的精选游戏池：
 * - 6s 自动切换，hover 暂停，dots 手动切换
 * - 背景光晕颜色跟随当前游戏分类色
 * - prefers-reduced-motion 时关闭自动轮播
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { localGameCategoryMap } from '@/config/games'
import type { LocalGame } from '@/config/games'

const props = defineProps<{
  /** 轮播池（1-4 款，按展示优先级排序；空则组件不渲染） */
  games: LocalGame[]
}>()

const emit = defineEmits<{
  open: [game: LocalGame]
  random: []
}>()

const index = ref(0)
const hovered = ref(false)
const current = computed(() => props.games[index.value] ?? null)

const categoryColor = computed(
  () =>
    localGameCategoryMap.get(current.value?.category ?? '')?.color ??
    'rgb(var(--color-primary-rgb))'
)
const categoryName = computed(
  () => localGameCategoryMap.get(current.value?.category ?? '')?.name ?? ''
)
const heroStyle = computed(() => ({
  '--haccent': categoryColor.value,
}))

const coverBroken = ref(false)
function switchTo(i: number) {
  if (i === index.value) return
  index.value = i
  coverBroken.value = false
}

let timer = 0

onMounted(() => {
  if (props.games.length <= 1) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  timer = window.setInterval(() => {
    if (!hovered.value && props.games.length > 1) {
      switchTo((index.value + 1) % props.games.length)
    }
  }, 6000)
})

onBeforeUnmount(() => window.clearInterval(timer))
</script>

<template>
  <section
    v-if="current"
    class="hero"
    :style="heroStyle"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <div class="hero__glow hero__glow--accent" aria-hidden="true"></div>
    <div class="hero__glow hero__glow--primary" aria-hidden="true"></div>

    <div class="hero__content">
      <!-- 左：当前游戏信息 -->
      <div class="hero__info">
        <p class="hero__eyebrow">
          <span class="hero__eyebrow-dot" aria-hidden="true"></span>
          HTML5 ARCADE
        </p>
        <h1 class="hero__title">{{ current.title }}</h1>
        <p class="hero__desc">{{ current.description }}</p>

        <div class="hero__actions">
          <button type="button" class="hero__cta" @click="emit('open', current)">
            <AppIcon icon="ms:play_arrow" :size="20" />
            立即开玩
          </button>
          <button type="button" class="hero__ghost" @click="emit('random')">
            <AppIcon icon="ms:casino" :size="18" />
            随机开玩
          </button>
        </div>

        <!-- 轮播 dots -->
        <div v-if="games.length > 1" class="hero__dots" role="tablist" aria-label="精选轮播">
          <button
            v-for="(game, i) in games"
            :key="game.id"
            type="button"
            class="hero__dot"
            :class="{ 'is-active': i === index }"
            role="tab"
            :aria-selected="i === index"
            :aria-label="`精选：${game.title}`"
            @click="switchTo(i)"
          ></button>
        </div>
      </div>

      <!-- 右：当前游戏大封面 -->
      <div class="hero__art">
        <img
          v-if="!coverBroken"
          :key="current.id"
          class="hero__image"
          :src="`/games/${current.id}.webp`"
          :alt="`${current.title} 游戏截图`"
          @error="coverBroken = true"
        />
        <div v-else class="hero__image-fallback">
          <span class="hero__image-emoji">🎮</span>
        </div>
        <span class="hero__art-category">{{ categoryName }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  margin-bottom: var(--space-5);
  padding: var(--space-7) var(--space-6);
  border-radius: var(--radius-xl);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.1);
  background: linear-gradient(
    165deg,
    rgb(var(--color-surface-rgb) / 0.9),
    rgb(var(--color-surface-dim-rgb) / 0.95)
  );
  box-shadow: 0 18px 48px rgb(var(--color-shadow-rgb) / 0.18);
}

/* ─── 氛围光晕：颜色跟随当前游戏分类色 ─── */
.hero__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(70px);
  pointer-events: none;
  transition: background var(--duration-page) ease;
}

.hero__glow--accent {
  width: 480px;
  height: 480px;
  top: -220px;
  right: -80px;
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--haccent) 30%, transparent),
    transparent 70%
  );
}

.hero__glow--primary {
  width: 380px;
  height: 380px;
  bottom: -220px;
  left: -110px;
  background: radial-gradient(circle, rgb(var(--color-primary-rgb) / 0.14), transparent 70%);
}

.hero__content {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-8);
}

/* ─── 左侧信息 ─── */
.hero__info {
  flex: 1;
  min-width: 0;
}

.hero__eyebrow {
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

.hero__eyebrow-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--haccent);
  box-shadow: 0 0 8px var(--haccent);
}

.hero__title {
  margin: 0 0 var(--space-3);
  font-family: var(--font-heading);
  font-size: 2.25rem;
  font-weight: 700;
  letter-spacing: -0.015em;
  line-height: 1.15;
  color: rgb(var(--color-text-rgb));
}

.hero__desc {
  margin: 0 0 var(--space-5);
  max-width: 480px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  font-size: 0.9375rem;
  line-height: 1.6;
  color: rgb(var(--color-text-secondary-rgb));
}

.hero__actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.hero__cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 48px;
  padding: 0 var(--space-6);
  border: none;
  border-radius: 999px;
  background: linear-gradient(
    135deg,
    var(--haccent),
    color-mix(in srgb, var(--haccent) 70%, black)
  );
  color: rgb(12 12 18);
  font-family: var(--font-body);
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow:
    0 8px 24px color-mix(in srgb, var(--haccent) 40%, transparent),
    0 2px 6px rgb(0 0 0 / 0.3);
  transition:
    transform var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out);
}

.hero__cta:hover {
  transform: translateY(-2px);
  box-shadow:
    0 12px 32px color-mix(in srgb, var(--haccent) 50%, transparent),
    0 4px 10px rgb(0 0 0 / 0.3);
}

.hero__cta:active {
  transform: scale(0.97);
}

.hero__ghost {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 48px;
  padding: 0 var(--space-5);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.25);
  border-radius: 999px;
  background: rgb(var(--color-text-rgb) / 0.04);
  color: rgb(var(--color-text-rgb) / 0.9);
  font-family: var(--font-body);
  font-size: 0.9375rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}

.hero__ghost:hover {
  background: rgb(var(--color-primary-rgb) / 0.1);
  border-color: rgb(var(--color-primary-rgb) / 0.4);
  color: rgb(var(--color-primary-rgb));
}

/* ─── 轮播 dots ─── */
.hero__dots {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-6);
}

.hero__dot {
  width: 26px;
  height: 6px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: rgb(var(--color-text-rgb) / 0.14);
  cursor: pointer;
  transition:
    background var(--duration-base) var(--ease-out),
    width var(--duration-base) var(--ease-out);
}

.hero__dot:hover {
  background: rgb(var(--color-text-rgb) / 0.3);
}

.hero__dot.is-active {
  width: 40px;
  background: var(--haccent);
}

/* ─── 右侧大封面 ─── */
.hero__art {
  position: relative;
  flex-shrink: 0;
  width: min(46%, 480px);
}

.hero__image {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 10;
  object-fit: cover;
  border-radius: var(--radius-lg);
  filter: saturate(1.15) contrast(1.05);
  border: 1px solid rgb(var(--color-text-rgb) / 0.1);
  box-shadow:
    0 24px 56px rgb(0 0 0 / 0.5),
    0 0 40px color-mix(in srgb, var(--haccent) 22%, transparent);
}

.hero__image-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: var(--radius-lg);
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--haccent) 24%, rgb(var(--color-surface-rgb))),
    rgb(var(--color-surface-dim-rgb))
  );
  border: 1px solid rgb(var(--color-text-rgb) / 0.1);
}

.hero__image-emoji {
  font-size: 3rem;
  filter: drop-shadow(0 0 16px var(--haccent));
}

.hero__art-category {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgb(8 8 14 / 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: color-mix(in srgb, var(--haccent) 85%, white 15%);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

/* ─── Responsive ─── */
@media (max-width: 1023px) {
  .hero__art {
    width: min(42%, 400px);
  }
}

@media (max-width: 767px) {
  .hero {
    padding: var(--space-5) var(--space-4);
  }

  .hero__content {
    flex-direction: column-reverse;
    gap: var(--space-4);
  }

  .hero__art {
    width: 100%;
  }

  .hero__title {
    font-size: 1.625rem;
  }

  .hero__desc {
    margin-bottom: var(--space-4);
  }

  .hero__actions {
    width: 100%;
  }

  .hero__cta,
  .hero__ghost {
    flex: 1;
    justify-content: center;
  }

  .hero__dots {
    justify-content: center;
    margin-top: var(--space-4);
  }
}

/* ─── Reduced Motion ─── */
@media (prefers-reduced-motion: reduce) {
  .hero__cta,
  .hero__dot,
  .hero__glow {
    transition: none;
  }

  .hero__cta:hover {
    transform: none;
  }
}
</style>
