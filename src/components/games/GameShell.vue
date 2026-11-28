<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, useSlots, watch } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { KEYBOARD_ONLY_GAME } from '@/config/games'
import { useGameAudio } from '@/composables/useGameAudio'
import { useGameBgm } from '@/composables/useGameBgm'
import { createFullscreenController } from '@/composables/useFullscreen'

/**
 * GameShell — 统一的游戏舞台外壳。
 *
 * 解决「游戏在整屏详情页里显得空、内容过少」的问题：
 * - 氛围化背景（主色光晕 + 网格），让全屏看起来是有意为之的「游戏机台」布局；
 * - 顶栏：标题 + HUD 插槽（分数/生命/关卡等）+ 控制按钮（音效 / 重开 / 暂停）；
 * - 用容器查询单位（cqw/cqh）把舞台按给定宽高比最大化铺满可用区域；
 * - info 侧栏插槽（玩法说明 / 操作 / 最高分等），把多余空间变成有用信息；
 * - overlay 浮层插槽（开始 / 暂停 / 结束画面）。
 *
 * 游戏自身只负责画布与玩法逻辑，通过 props/slots/events 与外壳协作。
 */

const props = withDefaults(
  defineProps<{
    title: string
    /** 舞台宽高比（宽 / 高），默认 1（正方形） */
    ratio?: number
    /** 底部一句话操作提示 */
    instructions?: string
    showRestart?: boolean
    showPause?: boolean
    paused?: boolean
    /** 强调色（CSS 颜色），默认取主色 */
    accent?: string
    /** 是否显示右侧 info 栏（不传内容时可关闭） */
    showInfo?: boolean
  }>(),
  {
    ratio: 1,
    instructions: '',
    showRestart: true,
    showPause: false,
    paused: false,
    accent: '',
    showInfo: true,
  }
)

const emit = defineEmits<{
  restart: []
  togglePause: []
}>()

const slots = useSlots()
/** 当前游戏是否仅键盘可玩（由 GameDetailPage 经 KEYBOARD_ONLY_GAME 提供） */
const keyboardOnly = inject(KEYBOARD_ONLY_GAME, computed(() => false))
const { muted, toggleMute, unlock } = useGameAudio()
const bgm = useGameBgm()
const { enabled: bgmEnabled } = bgm

/** 背景音：首次用户手势后启动（规避自动播放策略），卸载即停；静音/暂停时哑音或压低。 */
function onFirstGesture(): void {
  unlock()
  bgm.start(props.title)
  bgm.applyConditions(muted.value, props.paused)
  window.removeEventListener('pointerdown', onFirstGesture)
  window.removeEventListener('keydown', onFirstGesture)
}
onMounted(() => {
  window.addEventListener('pointerdown', onFirstGesture)
  window.addEventListener('keydown', onFirstGesture)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onFirstGesture)
  window.removeEventListener('keydown', onFirstGesture)
  bgm.stop()
})
watch([muted, () => props.paused], ([m, p]) => bgm.applyConditions(m, p))

function toggleBgm(): void {
  bgm.toggle()
  if (bgmEnabled.value) {
    bgm.start(props.title) // 点击本身即用户手势，可直接启动
    bgm.applyConditions(muted.value, props.paused)
  }
}

const hasInfo = computed(() => props.showInfo && !!slots.info)
const accentStyle = computed(() => ({
  '--gaccent': props.accent || 'rgb(var(--color-primary-rgb))',
  '--gratio': String(props.ratio),
}))

/** 窄屏下 info 栏默认折叠，点击标题行展开 */
const infoOpen = ref(false)

function onRestart() {
  emit('restart')
}
function onPause() {
  emit('togglePause')
}

/** 全屏：整壳（含 HUD 与 info 栏）进入全屏；不支持的环境（iOS Safari）按钮不渲染 */
const shellRoot = ref<HTMLElement | null>(null)
const {
  isSupported: fullscreenSupported,
  isFullscreen: fullscreenActive,
  toggle: toggleFullscreen,
  sync: syncFullscreen,
} = createFullscreenController(document)
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen))
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', syncFullscreen))
</script>

<template>
  <div ref="shellRoot" class="gshell" :style="accentStyle">
    <div class="gshell__bg" aria-hidden="true"></div>

    <!-- 顶栏 -->
    <header class="gshell__bar">
      <div class="gshell__brand">
        <span class="gshell__dot"></span>
        <h1 class="gshell__title">{{ title }}</h1>
      </div>

      <div class="gshell__hud">
        <slot name="hud" />
      </div>

      <div class="gshell__ctrls">
        <slot name="actions" />
        <button
          class="gshell__btn"
          type="button"
          :title="bgmEnabled ? '关闭背景音' : '开启背景音'"
          :aria-pressed="bgmEnabled"
          @click="toggleBgm"
        >
          <AppIcon :icon="bgmEnabled ? 'ms:music_note' : 'ms:music_off'" :size="18" />
        </button>
        <button
          class="gshell__btn"
          type="button"
          :title="muted ? '取消静音' : '静音'"
          :aria-pressed="muted"
          @click="toggleMute"
        >
          <AppIcon :icon="muted ? 'ms:volume_off' : 'ms:volume_up'" :size="18" />
        </button>
        <button
          v-if="showPause"
          class="gshell__btn"
          type="button"
          :title="paused ? '继续' : '暂停'"
          @click="onPause"
        >
          <AppIcon :icon="paused ? 'ms:play_arrow' : 'ms:pause'" :size="18" />
        </button>
        <button
          v-if="showRestart"
          class="gshell__btn"
          type="button"
          title="重新开始"
          @click="onRestart"
        >
          <AppIcon icon="ms:restart_alt" :size="18" />
        </button>
        <button
          v-if="fullscreenSupported"
          class="gshell__btn"
          type="button"
          :title="fullscreenActive ? '退出全屏' : '全屏'"
          :aria-pressed="fullscreenActive"
          @click="toggleFullscreen(shellRoot!)"
        >
          <AppIcon
            :icon="fullscreenActive ? 'ms:close_fullscreen' : 'ms:expand_content'"
            :size="18"
          />
        </button>
      </div>
    </header>

    <!-- 主体：舞台 + 信息栏 -->
    <main class="gshell__body">
      <div class="gshell__stagewrap">
        <div class="gshell__stage" role="application" :aria-label="`${title} 游戏舞台`">
          <slot />
        </div>
        <!-- 浮层置于舞台之外：舞台按 ratio 缩放后可能很扁（横版手游），
             浮层放 wrap 层可避免被 stage 的 overflow:hidden 裁切 -->
        <div class="gshell__overlay">
          <slot name="overlay" />
        </div>
      </div>

      <aside v-if="hasInfo" class="gshell__info" :class="{ 'is-open': infoOpen }">
        <!-- 桌面常驻信息栏头行（窄屏隐藏，由下方 toggle 承担标题） -->
        <header class="gshell__info-head">
          <span class="gshell__info-head-dot" aria-hidden="true"></span>
          <AppIcon icon="ms:info" :size="14" />
          <span>玩法说明</span>
          <span class="gshell__info-head-rule" aria-hidden="true"></span>
        </header>
        <button
          class="gshell__info-toggle"
          type="button"
          :aria-expanded="infoOpen"
          @click="infoOpen = !infoOpen"
        >
          <AppIcon icon="ms:info" :size="16" />
          <span>玩法说明</span>
          <AppIcon
            :icon="infoOpen ? 'ms:expand_less' : 'ms:expand_more'"
            :size="18"
            class="gshell__info-toggle-arrow"
          />
        </button>
        <div class="gshell__info-body">
          <p v-if="keyboardOnly" class="gshell__kb-note">
            <AppIcon icon="ms:keyboard" :size="14" />
            本游戏需要实体键盘操作，触屏设备暂无法游玩
          </p>
          <slot name="info" />
        </div>
      </aside>
    </main>

    <footer v-if="instructions" class="gshell__foot">
      <AppIcon icon="ms:keyboard" :size="15" />
      <span>{{ instructions }}</span>
    </footer>
  </div>
</template>

<style scoped>
.gshell {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: rgb(var(--color-text-rgb));
  font-family: var(--font-body);
}

/* ─── 氛围背景 ─── */
.gshell__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  background:
    radial-gradient(
      45% 40% at 82% 8%,
      color-mix(in srgb, var(--gaccent) 20%, transparent),
      transparent 70%
    ),
    radial-gradient(60% 55% at 18% 0%, rgb(var(--color-primary-rgb) / 0.12), transparent 70%),
    radial-gradient(55% 50% at 100% 100%, rgb(var(--color-secondary-rgb) / 0.12), transparent 70%),
    linear-gradient(180deg, rgb(var(--color-surface-rgb)), rgb(var(--color-surface-dim-rgb)));
}
.gshell__bg::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgb(var(--color-text-rgb) / 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgb(var(--color-text-rgb) / 0.035) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(120% 120% at 50% 40%, #000 40%, transparent 90%);
  -webkit-mask-image: radial-gradient(120% 120% at 50% 40%, #000 40%, transparent 90%);
}

/* ─── 顶栏 ─── */
.gshell__bar {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6) var(--space-4) 76px;
  flex-shrink: 0;
}
.gshell__brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}
.gshell__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--gaccent);
  box-shadow: 0 0 12px var(--gaccent);
  flex-shrink: 0;
}
.gshell__title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: 1.25rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.gshell__hud {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.gshell__ctrls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}
.gshell__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  background: rgb(var(--color-text-rgb) / 0.04);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.18);
  color: rgb(var(--color-text-rgb) / 0.82);
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);
}
.gshell__btn:hover {
  background: rgb(var(--color-primary-rgb) / 0.12);
  border-color: rgb(var(--color-primary-rgb) / 0.4);
  color: var(--gaccent);
}

/* ─── 主体 ─── */
.gshell__body {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: stretch;
  gap: var(--space-5);
  flex: 1;
  min-height: 0;
  padding: 0 var(--space-6);
}
.gshell__stagewrap {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: grid;
  place-items: center;
  container-type: size;
}
.gshell__stage {
  position: relative;
  width: min(100cqw, calc(100cqh * var(--gratio, 1)));
  height: min(100cqh, calc(100cqw / var(--gratio, 1)));
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: rgb(var(--color-surface-dim-rgb));
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.22);
  box-shadow:
    0 24px 60px rgb(0 0 0 / 0.35),
    0 0 0 1px rgb(var(--color-text-rgb) / 0.02),
    0 0 44px rgb(var(--color-primary-rgb) / 0.1);
}
.gshell__overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: grid;
  place-items: center;
  pointer-events: none;
}

/* ─── 信息栏（桌面常驻玻璃卡：头行 + 内容滚动区） ─── */
.gshell__info {
  display: flex;
  flex-direction: column;
  align-self: flex-start;
  width: 260px;
  max-height: 100%;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: rgb(var(--color-surface-bright-rgb) / 0.42);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.16);
}

/* 头行：mono 标签 + 强调色圆点 + 分隔线，窄屏隐藏 */
.gshell__info-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid rgb(var(--color-border-glass-rgb) / 0.12);
  background: rgb(var(--color-text-rgb) / 0.03);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgb(var(--color-text-secondary-rgb) / 0.78);
}

.gshell__info-head :deep(.app-icon) {
  width: 15px;
  height: 15px;
  color: var(--gaccent);
}

.gshell__info-head-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--gaccent);
  box-shadow: 0 0 8px var(--gaccent);
}

.gshell__info-head-rule {
  flex: 1;
  height: 1px;
  background: rgb(var(--color-border-glass-rgb) / 0.1);
}

/* 内容滚动区：超高内容（如多段攻略）独立滚动，头行保持可见 */
.gshell__info-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  padding: var(--space-4) var(--space-5) var(--space-5);
}

/* 仅键盘可玩提示（amber 弱底色，置于 info 内容最上方） */
.gshell__kb-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: rgb(var(--color-accent-amber-rgb) / 0.08);
  border: 1px solid rgb(var(--color-accent-amber-rgb) / 0.3);
  color: rgb(var(--color-accent-amber-rgb));
  font-size: 0.8125rem;
  line-height: 1.5;
}
.gshell__kb-note .app-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

/* 窄屏折叠开关：桌面隐藏，仅 <1024px 显示 */
.gshell__info-toggle {
  display: none;
}

/* ─── 底部提示 ─── */
.gshell__foot {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-6) calc(var(--space-4) + var(--safe-bottom));
  flex-shrink: 0;
  color: rgb(var(--color-text-secondary-rgb));
  font-size: 0.8125rem;
}

@media (prefers-reduced-motion: reduce) {
  .gshell__btn {
    transition: none;
  }
}

/* ─── Responsive：窄屏（<1024px）info 栏移到舞台下方，默认折叠 ─── */
@media (max-width: 1023px) {
  .gshell__bar {
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3) var(--space-4) var(--space-3) 64px;
  }

  /* HUD 独占第二行且保持单行，内容过多时横向滑动而非折成三行 */
  .gshell__hud {
    order: 3;
    flex-basis: 100%;
    margin-left: 0; /* 覆盖桌面端 auto，避免横滑起点被推到右侧、首个 chip 被裁 */
    justify-content: flex-start; /* 覆盖桌面端 flex-end，溢出时首项不被顶出左边界 */
    flex-wrap: nowrap;
    gap: var(--space-2);
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }
  .gshell__hud::-webkit-scrollbar {
    display: none;
  }

  .gshell__body {
    flex-direction: column;
    gap: var(--space-4);
    padding: 0 var(--space-4);
  }

  .gshell__stagewrap {
    width: 100%;
  }

  .gshell__info {
    align-self: stretch;
    width: 100%;
    max-height: 42vh;
    padding: 0;
  }

  .gshell__info-head {
    display: none;
  }

  .gshell__info-toggle {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
    width: 100%;
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: none;
    border-radius: var(--radius-lg);
    background: rgb(var(--color-text-rgb) / 0.04);
    color: rgb(var(--color-text-secondary-rgb));
    font-family: var(--font-body);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .gshell__info-toggle-arrow {
    margin-left: auto;
  }

  .gshell__info-body {
    display: none;
    padding: var(--space-3) var(--space-4) var(--space-4);
  }

  .gshell__info.is-open .gshell__info-body {
    display: block;
    max-height: calc(42vh - 44px);
    overflow-y: auto;
  }

  .gshell__foot {
    padding: var(--space-3) var(--space-4);
  }
}

/* ─── Touch：触屏设备按钮触控区 ≥44px ─── */
@media (hover: none) {
  .gshell__btn {
    width: 44px;
    height: 44px;
  }

  .gshell .gs-action {
    width: 44px;
    height: 44px;
  }

  .gshell .gs-btn {
    min-height: 44px;
  }
}
</style>

<!-- 供游戏内容复用的工具类（非 scoped，靠 .gshell 前缀限定作用域） -->
<style>
.gshell .gs-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  font-size: 0.8125rem;
  white-space: nowrap;
  color: rgb(var(--color-text-secondary-rgb));
  background: rgb(var(--color-text-rgb) / 0.05);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.16);
}
.gshell .gs-chip b {
  color: rgb(var(--color-text-rgb));
  font-family: var(--font-mono);
  font-weight: 700;
}
.gshell .gs-chip--accent b {
  color: var(--gaccent);
}
.gshell .gs-chip--life b {
  color: rgb(var(--color-error-rgb));
  letter-spacing: 1px;
}
.gshell .gs-chip--combo {
  transition:
    color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);
}
.gshell .gs-chip--combo.is-on {
  border-color: color-mix(in srgb, var(--gaccent) 50%, transparent);
}
.gshell .gs-chip--combo.is-on b {
  color: var(--gaccent);
}

.gshell .gs-info {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.gshell .gs-info h3 {
  margin: var(--space-2) 0 0;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-text-secondary-rgb));
}
.gshell .gs-info p {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: rgb(var(--color-text-rgb) / 0.82);
}
.gshell .gs-info ul {
  margin: 0;
  padding-left: 1.1em;
  font-size: 0.8125rem;
  line-height: 1.9;
  color: rgb(var(--color-text-rgb) / 0.82);
}
.gshell .gs-info .gs-best {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--gaccent);
}
.gshell .gs-info kbd {
  display: inline-block;
  min-width: 20px;
  padding: 1px 6px;
  margin: 0 1px;
  border-radius: 6px;
  background: rgb(var(--color-text-rgb) / 0.06);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.2);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  text-align: center;
}

.gshell .gs-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 0.55);
  backdrop-filter: blur(4px);
  pointer-events: auto;
}
.gshell .gs-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: clamp(var(--space-5), 4cqw, var(--space-8)) clamp(var(--space-5), 5cqw, var(--space-10));
  text-align: center;
  width: min(420px, 92%);
  max-height: 94%;
  overflow-y: auto;
  background: rgb(var(--color-surface-rgb) / 0.82);
  backdrop-filter: blur(16px) saturate(150%);
  -webkit-backdrop-filter: blur(16px) saturate(150%);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.18);
  border-radius: var(--radius-xl);
  box-shadow: 0 24px 60px rgb(0 0 0 / 0.35);
}
.gshell .gs-emoji {
  font-size: clamp(2rem, 6cqh, 3rem);
}
.gshell .gs-title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: clamp(1.25rem, 4cqh, 1.75rem);
  font-weight: 700;
}
.gshell .gs-title--win {
  color: rgb(var(--color-success-rgb));
}
.gshell .gs-title--lose {
  color: rgb(var(--color-error-rgb));
}
.gshell .gs-sub {
  margin: 0;
  font-size: 0.875rem;
  color: rgb(var(--color-text-secondary-rgb));
}
.gshell .gs-score {
  margin: 0;
  font-size: 1.125rem;
}
.gshell .gs-score b {
  color: var(--gaccent);
  font-family: var(--font-mono);
}
.gshell .gs-btn {
  margin-top: var(--space-2);
  padding: 10px var(--space-6);
  border-radius: 999px;
  border: none;
  background: var(--gaccent);
  color: rgb(var(--color-on-accent-rgb));
  font-size: 0.9375rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform var(--duration-fast) var(--ease-out);
}
.gshell .gs-btn:hover {
  transform: translateY(-2px);
}
.gshell .gs-btn--ghost {
  background: transparent;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.3);
  color: rgb(var(--color-text-rgb) / 0.85);
}
.gshell .gs-btns {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
  justify-content: center;
}
.gshell .gs-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius);
  background: rgb(var(--color-text-rgb) / 0.04);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.18);
  color: rgb(var(--color-text-rgb) / 0.82);
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.gshell .gs-action:hover:not(:disabled) {
  background: rgb(var(--color-primary-rgb) / 0.12);
  color: rgb(var(--color-primary-rgb));
}
.gshell .gs-action:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
</style>
