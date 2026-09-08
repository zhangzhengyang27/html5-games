<script setup>
/**
 * 记忆翻牌 — Memory Match
 * 翻开卡牌配对：两两匹配消除，考验记忆力。
 * DOM + CSS 3D 翻转动画，支持 4×4 / 4×6 两档棋盘，记录最少步数。
 * 经典记忆游戏交互（借鉴常见 vanilla 实现：两步翻开、不匹配延迟翻回）。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const EMOJIS = ['🚀', '🌈', '🎮', '🎧', '🍕', '🍦', '⚽', '🎲', '🎨', '🦄', '🍀', '🔥']

const SIZES = {
  small: { cols: 4, rows: 4, label: '4×4 简单' },
  large: { cols: 6, rows: 4, label: '4×6 挑战' },
}

const boardRef = ref(null)
const size = ref('small')
const moves = ref(0)
const pairsLeft = ref(0)
const best = ref(readBest())
const status = ref('idle') // idle | running | over
const newRecord = ref(false)
const cards = ref([])
const firstPick = ref(null)
const lockBoard = ref(false)

const boardStyle = computed(() => ({
  gridTemplateColumns: `repeat(${SIZES[size.value].cols}, minmax(0, 1fr))`,
}))

let acc = 0
let time = 0
let raf = 0
let lastTs = 0

function bestKey() {
  return `h5g:memory-match-best-${size.value}`
}
function readBest() {
  try {
    return Number(localStorage.getItem(bestKey())) || 0
  } catch {
    return 0
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(bestKey(), String(v))
  } catch {
    /* ignore */
  }
}

function buildDeck() {
  const { cols, rows } = SIZES[size.value]
  const pairCount = (cols * rows) / 2
  const pool = EMOJIS.slice(0, pairCount)
  const deck = [...pool, ...pool]
  // Fisher–Yates
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  cards.value = deck.map((emoji, i) => ({
    id: i,
    emoji,
    flipped: false,
    matched: false,
  }))
  pairsLeft.value = pairCount
}

function start() {
  unlock()
  cancelAnimationFrame(raf)
  buildDeck()
  moves.value = 0
  time = 0
  acc = 0
  newRecord.value = false
  firstPick.value = null
  lockBoard.value = false
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}

function finish() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (moves.value < best.value || best.value === 0) {
    best.value = moves.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('win')
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 100) / 16.67 : 1
  lastTs = ts
  acc += dt
  if (acc >= 60) {
    acc = 0
    time++
  }
  raf = requestAnimationFrame(loop)
}

function onPick(card) {
  unlock()
  if (status.value !== 'running' || lockBoard.value || card.flipped || card.matched) return
  card.flipped = true
  play('select')
  if (!firstPick.value) {
    firstPick.value = card
    return
  }
  moves.value++
  const a = firstPick.value
  const b = card
  firstPick.value = null
  if (a.emoji === b.emoji) {
    a.matched = true
    b.matched = true
    pairsLeft.value--
    play('score')
    if (pairsLeft.value === 0) finish()
  } else {
    lockBoard.value = true
    play('error')
    setTimeout(() => {
      a.flipped = false
      b.flipped = false
      lockBoard.value = false
    }, 520)
  }
}

onMounted(() => {
  buildDeck()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
})

watch(muted, (m) => {
  if (!m) unlock()
})
watch(size, () => {
  best.value = readBest()
  start()
})
</script>

<template>
  <GameShell
    title="记忆翻牌"
    :ratio="1"
    :show-restart="status !== 'idle'"
    accent="#38bdf8"
    instructions="点击翻开卡牌 · 找到两张相同的图案 · 用最少步数清空棋盘"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >步数 <b>{{ moves }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >剩余 <b>{{ pairsLeft }} 对</b></span
      >
      <span class="gs-chip"
        >用时 <b>{{ time }}s</b></span
      >
      <span class="gs-chip"
        >最少 <b>{{ best || '—' }}</b></span
      >
    </template>

    <div ref="boardRef" class="mm-board" :style="boardStyle">
      <button
        v-for="card in cards"
        :key="card.id"
        type="button"
        class="mm-card"
        :class="{ 'is-flipped': card.flipped || card.matched, 'is-matched': card.matched }"
        :disabled="card.matched"
        @click="onPick(card)"
      >
        <span class="mm-face mm-face--back" aria-hidden="true">?</span>
        <span class="mm-face mm-face--front">{{ card.emoji }}</span>
      </button>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>所有卡牌背面朝上，每次翻开两张，图案相同则配对消除，全部配完获胜。步数越少越好。</p>
        <h3>操作</h3>
        <ul>
          <li>点击卡牌翻开</li>
          <li>配对失败会翻回，记住位置</li>
        </ul>
        <h3>棋盘</h3>
        <p>
          <label class="gs-radio">
            <input type="radio" value="small" v-model="size" />
            <span>4×4 简单</span>
          </label>
          <label class="gs-radio">
            <input type="radio" value="large" v-model="size" />
            <span>4×6 挑战</span>
          </label>
        </p>
        <h3>最少步数纪录</h3>
        <p class="gs-best">{{ best || '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🧠</div>
          <h2 class="gs-title">记忆翻牌</h2>
          <p class="gs-sub">考验记忆力 · 最少步数清空棋盘</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">全部配对成功！</h2>
          <p class="gs-score">
            <b>{{ moves }}</b> 步 · {{ time }}s
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最少步数纪录 ${best}` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<style scoped>
.mm-board {
  display: grid;
  gap: 10px;
  width: 100%;
  height: 100%;
  padding: 14px;
  box-sizing: border-box;
  align-content: center;
  justify-content: center;
  perspective: 900px;
  user-select: none;
  -webkit-user-select: none;
}
.mm-card {
  position: relative;
  width: min(100%, 84px);
  aspect-ratio: 1;
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
  transform-style: preserve-3d;
  transition: transform 0.35s cubic-bezier(0.2, 0.7, 0.3, 1.4);
}
.mm-card.is-flipped {
  transform: rotateY(180deg);
}
.mm-face {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: var(--radius-md);
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  font-size: 1.9rem;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.18);
}
.mm-face--back {
  background: rgb(var(--color-text-rgb) / 0.06);
  color: rgb(var(--color-text-secondary-rgb));
  font-family: var(--font-mono);
  font-weight: 700;
}
.mm-face--back:hover {
  border-color: rgb(56 189 248 / 0.6);
}
.mm-face--front {
  background: rgb(var(--color-surface-bright-rgb));
  transform: rotateY(180deg);
}
.mm-card.is-matched .mm-face--front {
  border-color: rgb(52 211 153 / 0.55);
  box-shadow: 0 0 18px rgb(52 211 153 / 0.25);
}
.mm-card.is-matched {
  cursor: default;
}
@media (max-width: 560px) {
  .mm-face {
    font-size: 1.4rem;
  }
  .mm-board {
    gap: 7px;
    padding: 10px;
  }
}
</style>
