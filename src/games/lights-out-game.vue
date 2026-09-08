<script setup>
/**
 * 点灯（Lights Out）
 * 5x5 网格，点击一格切换自身及上下左右四格的亮灭，目标全部熄灭。
 * 从全灭状态随机点击 N 次生成可解关卡，3 档难度。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:lights-out-game-best'
const W = 480
const H = 480
const SIZE = 5

const DIFFICULTIES = [
  { name: '简单', clicks: 5 },
  { name: '中等', clicks: 15 },
  { name: '困难', clicks: 25 },
]

const canvasRef = ref(null)
const diffIndex = ref(1)
const status = ref('idle') // idle | running | won
const moves = ref(0)
const best = ref(readBest())
const newRecord = ref(false)

let ctx = null
let grid = [] // true=亮 false=灭

function readBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

function currentDiff() {
  return DIFFICULTIES[diffIndex.value]
}

function bestForDiff() {
  const d = currentDiff()
  return best.value[d.name] || 0
}

function toggleCell(r, c) {
  if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
    grid[r][c] = !grid[r][c]
  }
}

function clickAt(r, c) {
  toggleCell(r, c)
  toggleCell(r - 1, c)
  toggleCell(r + 1, c)
  toggleCell(r, c - 1)
  toggleCell(r, c + 1)
}

function generatePuzzle() {
  grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(false))
  const n = currentDiff().clicks
  let last = -1
  for (let i = 0; i < n; i++) {
    let idx
    do {
      idx = Math.floor(Math.random() * SIZE * SIZE)
    } while (idx === last)
    last = idx
    clickAt(Math.floor(idx / SIZE), idx % SIZE)
  }
  // 确保不是已经全灭
  if (isAllOff()) {
    clickAt(Math.floor(Math.random() * SIZE), Math.floor(Math.random() * SIZE))
  }
}

function isAllOff() {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c]) return false
    }
  }
  return true
}

function start() {
  unlock()
  generatePuzzle()
  moves.value = 0
  newRecord.value = false
  status.value = 'running'
  play('start')
  draw()
}

function restart() {
  start()
}

function finish() {
  status.value = 'won'
  const d = currentDiff()
  const prev = best.value[d.name] || 0
  if (prev === 0 || moves.value < prev) {
    best.value = { ...best.value, [d.name]: moves.value }
    newRecord.value = true
    writeBest(best.value)
  }
  play('win')
  draw()
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  const pad = 30
  const cell = (W - pad * 2) / SIZE
  const gx = pad
  const gy = (H - cell * SIZE) / 2

  if (x < gx || x >= gx + cell * SIZE || y < gy || y >= gy + cell * SIZE) return

  const col = Math.floor((x - gx) / cell)
  const row = Math.floor((y - gy) / cell)
  if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return

  clickAt(row, col)
  moves.value++
  play('click')

  if (isAllOff()) {
    finish()
  } else {
    draw()
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const pad = 30
  const cell = (W - pad * 2) / SIZE
  const gx = pad
  const gy = (H - cell * SIZE) / 2
  const accent = '#fbbf24'
  const gap = cell * 0.08

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const x = gx + c * cell + gap / 2
      const y = gy + r * cell + gap / 2
      const s = cell - gap
      const on = grid[r]?.[c]

      if (on) {
        ctx.save()
        ctx.shadowColor = accent
        ctx.shadowBlur = 18
        ctx.fillStyle = accent
        roundRect(x, y, s, s, cell * 0.15)
        ctx.fill()
        // 内部高光
        ctx.fillStyle = 'rgba(255,255,255,0.25)'
        roundRect(x + s * 0.15, y + s * 0.12, s * 0.7, s * 0.25, s * 0.1)
        ctx.fill()
        ctx.restore()
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.05)'
        roundRect(x, y, s, s, cell * 0.15)
        ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.1)'
        ctx.lineWidth = 1
        roundRect(x, y, s, s, cell * 0.15)
        ctx.stroke()
      }
    }
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(false))
  draw()
})

onBeforeUnmount(() => {
  // 无定时器需要清理
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="点灯"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#fbbf24"
    instructions="点击格子切换自身及上下左右的亮灭 · 全部熄灭即过关"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">难度 <b>{{ currentDiff().name }}</b></span>
      <span class="gs-chip">步数 <b>{{ moves }}</b></span>
      <span class="gs-chip gs-chip--accent">最佳 <b>{{ bestForDiff() || '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointerDown" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>点击任意格子会切换该格及其上下左右四格的亮灭状态。通过策略性点击，让所有 25 格全部熄灭。</p>
        <h3>难度</h3>
        <ul>
          <li><b>简单</b>：从全灭随机点击 5 次生成</li>
          <li><b>中等</b>：随机点击 15 次</li>
          <li><b>困难</b>：随机点击 25 次</li>
        </ul>
        <h3>最佳步数（{{ currentDiff().name }}）</h3>
        <p class="gs-best">{{ bestForDiff() || '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">💡</div>
          <h2 class="gs-title">点灯</h2>
          <p class="gs-sub">Lights Out · 熄灭所有灯</p>
          <div class="gs-btns">
            <select v-model="diffIndex" class="lo-select" @change="play('click')">
              <option v-for="(d, i) in DIFFICULTIES" :key="i" :value="i">{{ d.name }}（{{ d.clicks }}步）</option>
            </select>
          </div>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🌟</div>
          <h2 class="gs-title gs-title--win">全部熄灭！</h2>
          <p class="gs-score">用了 <b>{{ moves }}</b> 步</p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : `最佳纪录 ${bestForDiff()} 步` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
  touch-action: none;
}
.lo-select {
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.18);
  color: rgb(var(--color-text-rgb));
  font-size: 0.875rem;
  cursor: pointer;
  outline: none;
}
</style>
