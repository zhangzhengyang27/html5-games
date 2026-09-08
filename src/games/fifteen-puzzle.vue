<script setup>
/**
 * 数字滑块（15-Puzzle）
 * NxN 网格，点击与空格相邻的数字滑动，目标按顺序排列。
 * 通过从已解状态随机合法移动打乱，保证可解。
 * 支持 3x3 / 4x4 / 5x5 三档。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:fifteen-puzzle-best'
const W = 480
const H = 480

const SIZES = [
  { name: '3x3', n: 3 },
  { name: '4x4', n: 4 },
  { name: '5x5', n: 5 },
]

const canvasRef = ref(null)
const sizeIndex = ref(1)
const status = ref('idle') // idle | running | won
const moves = ref(0)
const elapsed = ref(0)
const best = ref(readBest())
const newRecord = ref(false)

let ctx = null
let board = [] // 一维数组，0 表示空格
let timer = null
let startTime = 0
let winAnim = 0 // 完成动画进度 0~1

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

function currentSize() {
  return SIZES[sizeIndex.value]
}

function bestForSize() {
  const s = currentSize()
  return best.value[s.name] || 0
}

function n() {
  return currentSize().n
}

function solvedBoard() {
  const total = n() * n()
  return Array.from({ length: total }, (_, i) => (i + 1) % total)
}

function blankPos() {
  return board.indexOf(0)
}

function neighbors(idx) {
  const size = n()
  const r = Math.floor(idx / size)
  const c = idx % size
  const result = []
  if (r > 0) result.push(idx - size)
  if (r < size - 1) result.push(idx + size)
  if (c > 0) result.push(idx - 1)
  if (c < size - 1) result.push(idx + 1)
  return result
}

function shuffle() {
  board = solvedBoard()
  const shuffleMoves = n() * n() * 20
  let lastBlank = -1
  for (let i = 0; i < shuffleMoves; i++) {
    const bp = blankPos()
    const nbrs = neighbors(bp).filter((nb) => nb !== lastBlank)
    const pick = nbrs[Math.floor(Math.random() * nbrs.length)]
    ;[board[bp], board[pick]] = [board[pick], board[bp]]
    lastBlank = bp
  }
  // 确保不是已解状态
  if (isSolved()) {
    const bp = blankPos()
    const nbrs = neighbors(bp)
    const pick = nbrs[0]
    ;[board[bp], board[pick]] = [board[pick], board[bp]]
  }
}

function isSolved() {
  const target = solvedBoard()
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== target[i]) return false
  }
  return true
}

function start() {
  unlock()
  shuffle()
  moves.value = 0
  elapsed.value = 0
  newRecord.value = false
  winAnim = 0
  status.value = 'running'
  startTime = Date.now()
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    elapsed.value = Math.floor((Date.now() - startTime) / 1000)
  }, 500)
  play('start')
  draw()
}

function restart() {
  if (timer) clearInterval(timer)
  start()
}

function finish() {
  status.value = 'won'
  if (timer) clearInterval(timer)
  elapsed.value = Math.floor((Date.now() - startTime) / 1000)
  const s = currentSize()
  const prev = best.value[s.name]
  if (!prev || moves.value < prev.moves || (moves.value === prev.moves && elapsed.value < prev.time)) {
    best.value = { ...best.value, [s.name]: { moves: moves.value, time: elapsed.value } }
    newRecord.value = true
    writeBest(best.value)
  }
  play('win')
  // 完成动画
  winAnim = 0
  const animStart = performance.now()
  function anim(ts) {
    winAnim = Math.min(1, (ts - animStart) / 600)
    draw()
    if (winAnim < 1) requestAnimationFrame(anim)
  }
  requestAnimationFrame(anim)
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  const size = n()
  const pad = 24
  const cell = (W - pad * 2) / size
  const gx = pad
  const gy = (H - cell * size) / 2

  if (x < gx || x >= gx + cell * size || y < gy || y >= gy + cell * size) return

  const col = Math.floor((x - gx) / cell)
  const row = Math.floor((y - gy) / cell)
  const idx = row * size + col
  if (idx < 0 || idx >= board.length) return
  if (board[idx] === 0) return

  const bp = blankPos()
  if (neighbors(bp).includes(idx)) {
    ;[board[bp], board[idx]] = [board[idx], board[bp]]
    moves.value++
    play('move')
    if (isSolved()) {
      finish()
    } else {
      draw()
    }
  } else {
    play('error')
  }
}

function formatTime(s) {
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const size = n()
  const pad = 24
  const cell = (W - pad * 2) / size
  const gx = pad
  const gy = (H - cell * size) / 2
  const accent = '#a78bfa'
  const gap = cell * 0.06

  // 空格背景
  ctx.fillStyle = 'rgba(255,255,255,0.03)'
  roundRect(gx, gy, cell * size, cell * size, cell * 0.1)
  ctx.fill()

  for (let i = 0; i < board.length; i++) {
    const val = board[i]
    if (val === 0) continue
    const r = Math.floor(i / size)
    const c = i % size
    const x = gx + c * cell + gap / 2
    const y = gy + r * cell + gap / 2
    const s = cell - gap

    // 完成动画：波纹高亮
    let glow = 0
    if (status.value === 'won' && winAnim > 0) {
      const dist = Math.abs(r - size / 2) + Math.abs(c - size / 2)
      const wave = winAnim * (size * 1.2) - dist
      glow = Math.max(0, Math.min(1, wave)) * 0.6
    }

    ctx.save()
    ctx.shadowColor = accent
    ctx.shadowBlur = 8 + glow * 20
    ctx.fillStyle = glow > 0 ? `rgba(167,139,250,${0.5 + glow * 0.5})` : 'rgba(167,139,250,0.18)'
    roundRect(x, y, s, s, cell * 0.12)
    ctx.fill()
    ctx.strokeStyle = `rgba(167,139,250,${0.4 + glow * 0.6})`
    ctx.lineWidth = 1.5
    roundRect(x, y, s, s, cell * 0.12)
    ctx.stroke()

    // 数字
    ctx.fillStyle = glow > 0 ? '#fff' : 'rgba(255,255,255,0.9)'
    ctx.font = `bold ${cell * 0.42}px var(--font-mono, monospace)`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(val), x + s / 2, y + s / 2)
    ctx.restore()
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
  board = solvedBoard()
  draw()
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="数字滑块"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#a78bfa"
    instructions="点击与空格相邻的数字滑动 · 按顺序排列即过关"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">规格 <b>{{ currentSize().name }}</b></span>
      <span class="gs-chip">步数 <b>{{ moves }}</b></span>
      <span class="gs-chip">用时 <b>{{ formatTime(elapsed) }}</b></span>
      <span class="gs-chip gs-chip--accent">最佳 <b>{{ bestForSize() ? bestForSize().moves + '步' : '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointerDown" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>将数字按从小到大顺序排列（空格在右下角）。每次只能点击与空格相邻的数字，它会滑入空格。</p>
        <h3>规格</h3>
        <ul>
          <li><b>3x3</b>：8 个数字，经典入门</li>
          <li><b>4x4</b>：15 个数字，标准挑战</li>
          <li><b>5x5</b>：24 个数字，高阶难度</li>
        </ul>
        <h3>最佳纪录（{{ currentSize().name }}）</h3>
        <p class="gs-best">{{ bestForSize() ? bestForSize().moves + ' 步 / ' + formatTime(bestForSize().time) : '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔢</div>
          <h2 class="gs-title">数字滑块</h2>
          <p class="gs-sub">15-Puzzle · 还原数字顺序</p>
          <div class="gs-btns">
            <select v-model="sizeIndex" class="fp-select" @change="play('click')">
              <option v-for="(s, i) in SIZES" :key="i" :value="i">{{ s.name }}</option>
            </select>
          </div>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎊</div>
          <h2 class="gs-title gs-title--win">还原完成！</h2>
          <p class="gs-score">{{ moves }} 步 · {{ formatTime(elapsed) }}</p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : '挑战更快的自己吧' }}</p>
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
.fp-select {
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
