<template>
  <GameShell
    title="看你有多色"
    :ratio="1"
    :show-restart="state !== 'idle'"
    :show-pause="state === 'running' || state === 'paused'"
    :paused="state === 'paused'"
    accent="#f472b6"
    instructions="点击颜色不同的色块 · 越快越准分越高 · 空格 暂停/继续"
    @restart="reset"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip"
        >关卡 <b>{{ level }}</b></span
      >
      <span class="gs-chip"
        >得分 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--combo" :class="{ 'is-on': combo > 1 }"
        >连击 <b>×{{ combo > 1 ? combo : 1 }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '❤'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <div class="stage">
      <div class="timer">
        <div
          class="timer__bar"
          :class="{ 'is-low': timeRatio < 0.3 }"
          :style="{ width: timePct }"
        />
      </div>
      <div class="board" :style="boardStyle" :class="{ 'is-shake': shake }">
        <button
          v-for="(c, i) in cells"
          :key="i"
          type="button"
          class="cell"
          :class="{
            'is-hit': flash.index === i && flash.type === 'ok',
            'is-miss': flash.index === i && flash.type === 'bad',
          }"
          :style="{ background: c }"
          @click="pick(i)"
        />
      </div>
      <p class="tip">{{ tip }}</p>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>每关有一块颜色略有不同，越快点中它得分越高。答错或超时都会失去一条生命。</p>
        <h3>难度曲线</h3>
        <ul>
          <li>关卡越高，网格越大、色差越小</li>
          <li>连续答对触发连击加成</li>
          <li>答对可回补少量时间</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="state === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎨</div>
          <h2 class="gs-title">看你有多色</h2>
          <p class="gs-sub">找出那块不一样的颜色</p>
          <button class="gs-btn" type="button" @click="start">开始挑战</button>
        </div>
      </div>
      <div v-else-if="state === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="state === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">挑战结束</h2>
          <p class="gs-score">
            本局 <b>{{ score }}</b> 分 · 到达第 {{ level }} 关
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="reset">再来一次</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:special-look-def-color-best'
const START_LIVES = 3

const state = ref('idle') // idle | running | paused | over
const level = ref(1)
const score = ref(0)
const lives = ref(START_LIVES)
const combo = ref(0)
const best = ref(readBest())
const newRecord = ref(false)
const cells = ref([])
const oddIndex = ref(0)
const timeLeft = ref(12)
const totalTime = ref(12)
const tip = ref('找出颜色不同的那块')
const shake = ref(false)
const flash = ref({ index: -1, type: '' })

let raf = 0
let last = 0

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0
  } catch {
    return 0
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v))
  } catch {
    /* ignore */
  }
}

const gridSize = computed(() => Math.min(2 + Math.floor((level.value - 1) / 2), 7))
const boardStyle = computed(() => ({
  gridTemplateColumns: `repeat(${gridSize.value}, 1fr)`,
  gridTemplateRows: `repeat(${gridSize.value}, 1fr)`,
}))
const timeRatio = computed(() => (totalTime.value ? timeLeft.value / totalTime.value : 0))
const timePct = computed(() => `${Math.max(0, Math.min(1, timeRatio.value)) * 100}%`)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function buildLevel() {
  const hue = Math.floor(Math.random() * 360)
  const sat = 68
  const light = 52
  const delta = clamp(16 - (level.value - 1) * 1.1, 3, 16)
  const dir = Math.random() < 0.5 ? 1 : -1
  const total = gridSize.value * gridSize.value
  oddIndex.value = Math.floor(Math.random() * total)
  const base = `hsl(${hue} ${sat}% ${light}%)`
  const odd = `hsl(${hue} ${sat}% ${clamp(light + dir * delta, 8, 92)}%)`
  cells.value = Array.from({ length: total }, (_, i) => (i === oddIndex.value ? odd : base))
  totalTime.value = clamp(12 - (level.value - 1) * 0.4, 5, 12)
  timeLeft.value = totalTime.value
}

function start() {
  unlock()
  reset()
}

function reset() {
  level.value = 1
  score.value = 0
  lives.value = START_LIVES
  combo.value = 0
  newRecord.value = false
  tip.value = '找出颜色不同的那块'
  buildLevel()
  state.value = 'running'
  last = 0
  ensureLoop()
  play('start')
}

function resume() {
  if (state.value === 'paused') {
    state.value = 'running'
    last = 0
    ensureLoop()
  }
}
function togglePause() {
  if (state.value === 'running') state.value = 'paused'
  else if (state.value === 'paused') resume()
}

function gameOver() {
  state.value = 'over'
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function setFlash(i, type) {
  flash.value = { index: i, type }
  window.setTimeout(() => {
    if (flash.value.index === i) flash.value = { index: -1, type: '' }
  }, 220)
}

function pick(i) {
  if (state.value !== 'running') return
  if (i === oddIndex.value) {
    combo.value += 1
    const gain = 10 * level.value + Math.max(0, combo.value - 1) * 5
    score.value += gain
    level.value += 1
    timeLeft.value = clamp(timeLeft.value + 1.4, 0, totalTime.value)
    tip.value = `命中 +${gain} 分`
    setFlash(i, 'ok')
    play('score')
    buildLevel()
  } else {
    combo.value = 0
    lives.value -= 1
    tip.value = '点错了，再看仔细点'
    shake.value = true
    setFlash(i, 'bad')
    play('error')
    window.setTimeout(() => (shake.value = false), 320)
    if (lives.value <= 0) gameOver()
  }
}

function loop(ts) {
  if (state.value !== 'running') {
    raf = 0
    return
  }
  const dt = last ? (ts - last) / 1000 : 0
  last = ts
  timeLeft.value -= dt
  if (timeLeft.value <= 0) {
    timeLeft.value = 0
    combo.value = 0
    lives.value -= 1
    play('error')
    if (lives.value <= 0) {
      gameOver()
    } else {
      tip.value = '超时！生命 -1'
      buildLevel()
    }
  }
  raf = requestAnimationFrame(loop)
}
function ensureLoop() {
  if (!raf) raf = requestAnimationFrame(loop)
}

function onKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (state.value === 'idle') start()
    else if (state.value === 'over') reset()
    else togglePause()
  }
}

onMounted(() => {
  buildLevel()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  raf = 0
  window.removeEventListener('keydown', onKey)
})
</script>

<style scoped>
.stage {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  height: 100%;
  padding: var(--space-5);
  box-sizing: border-box;
}
.timer {
  height: 10px;
  border-radius: 999px;
  background: rgb(var(--color-text-rgb) / 0.08);
  overflow: hidden;
  flex-shrink: 0;
}
.timer__bar {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #34d399, #a3e635);
  transition: width 0.1s linear;
}
.timer__bar.is-low {
  background: linear-gradient(90deg, #f87171, #fb923c);
}
.board {
  flex: 1;
  min-height: 0;
  display: grid;
  gap: 10px;
}
.cell {
  border: none;
  border-radius: 16px;
  cursor: pointer;
  transition:
    transform 0.12s var(--ease-out),
    box-shadow 0.12s var(--ease-out);
}
.cell:hover {
  transform: scale(0.98);
}
.cell.is-hit {
  box-shadow: inset 0 0 0 4px #34d399;
}
.cell.is-miss {
  box-shadow: inset 0 0 0 4px #f87171;
}
.board.is-shake {
  animation: shake 0.32s var(--ease-out);
}
@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-8px);
  }
  75% {
    transform: translateX(8px);
  }
}
.tip {
  margin: 0;
  text-align: center;
  font-size: 0.875rem;
  color: rgb(var(--color-text-secondary-rgb));
  flex-shrink: 0;
}
</style>
