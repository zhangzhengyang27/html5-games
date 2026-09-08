<script setup>
/**
 * 围住神经猫 — 11×11 六边形网格围堵
 * 玩家点击空格放障碍，猫用 BFS 找最近边界路径走一步；猫到边界则输，被完全围住则赢。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:catch-cat-game-best'
const W = 480
const H = 480
const GRID = 11
const SIZE = 24
const MX = 36
const MY = 11
const SQRT3 = Math.sqrt(3)
const PRESET = 8

const canvasRef = ref(null)
const steps = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let grid = []
let cat = { col: 5, row: 5 }
let catPulse = 0
let hoverCell = null

function readBest() {
  try {
    const v = Number(localStorage.getItem(BEST_KEY))
    return v > 0 ? v : 999
  } catch {
    return 999
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v))
  } catch {
    /* ignore */
  }
}

function cellCenter(col, row) {
  return {
    x: MX + SIZE + col * 1.5 * SIZE + (row % 2) * 0.75 * SIZE,
    y: MY + (SQRT3 / 2) * SIZE + row * SQRT3 * SIZE,
  }
}

function neighbors(col, row) {
  if (row % 2 === 0) {
    return [
      [col - 1, row - 1], [col, row - 1],
      [col - 1, row], [col + 1, row],
      [col - 1, row + 1], [col, row + 1],
    ]
  }
  return [
    [col, row - 1], [col + 1, row - 1],
    [col - 1, row], [col + 1, row],
    [col, row + 1], [col + 1, row + 1],
  ]
}

function isBoundary(col, row) {
  return col === 0 || col === GRID - 1 || row === 0 || row === GRID - 1
}

function bfsEscape() {
  const visited = new Set()
  const queue = [{ col: cat.col, row: cat.row, path: [] }]
  visited.add(`${cat.col},${cat.row}`)
  while (queue.length > 0) {
    const cur = queue.shift()
    if (isBoundary(cur.col, cur.row) && (cur.col !== cat.col || cur.row !== cat.row)) {
      return cur.path
    }
    for (const [nc, nr] of neighbors(cur.col, cur.row)) {
      if (nc < 0 || nc >= GRID || nr < 0 || nr >= GRID) continue
      const key = `${nc},${nr}`
      if (visited.has(key)) continue
      if (grid[nr][nc] === 1) continue
      visited.add(key)
      queue.push({ col: nc, row: nr, path: [...cur.path, [nc, nr]] })
    }
  }
  return null
}

function initGrid() {
  grid = []
  for (let r = 0; r < GRID; r++) {
    grid.push(new Array(GRID).fill(0))
  }
  let placed = 0
  while (placed < PRESET) {
    const c = Math.floor(Math.random() * GRID)
    const r = Math.floor(Math.random() * GRID)
    if (c === 5 && r === 5) continue
    if (grid[r][c] === 1) continue
    grid[r][c] = 1
    placed++
  }
  cat = { col: 5, row: 5 }
}

function fullReset() {
  steps.value = 0
  newRecord.value = false
  initGrid()
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}
function resume() {
  if (status.value === 'paused') {
    status.value = 'running'
    lastTs = 0
    loop()
  }
}
function pause() {
  if (status.value === 'running') {
    status.value = 'paused'
    cancelAnimationFrame(raf)
  }
}
function togglePause() {
  if (status.value === 'running') pause()
  else if (status.value === 'paused') resume()
}
function restart() {
  cancelAnimationFrame(raf)
  start()
}

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (win && steps.value < best.value) {
    best.value = steps.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(win ? 'win' : 'gameover')
}

function catMove() {
  const path = bfsEscape()
  if (!path) {
    finish(true)
    return
  }
  const [nc, nr] = path[0]
  cat.col = nc
  cat.row = nr
  catPulse = 1
  play('move')
  if (isBoundary(cat.col, cat.row)) {
    finish(false)
  }
}

function onCanvasClick(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const px = ((e.clientX - rect.left) / rect.width) * W
  const py = ((e.clientY - rect.top) / rect.height) * H
  let bestDist = SIZE * 1.1
  let hit = null
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const { x, y } = cellCenter(c, r)
      const d = Math.hypot(px - x, py - y)
      if (d < bestDist) {
        bestDist = d
        hit = { c, r }
      }
    }
  }
  if (!hit) return
  if (grid[hit.r][hit.c] === 1) {
    play('error')
    return
  }
  if (hit.c === cat.col && hit.r === cat.row) {
    play('error')
    return
  }
  grid[hit.r][hit.c] = 1
  steps.value++
  play('pop')
  catMove()
}

function onCanvasMove(e) {
  if (status.value !== 'running') {
    hoverCell = null
    return
  }
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const px = ((e.clientX - rect.left) / rect.width) * W
  const py = ((e.clientY - rect.top) / rect.height) * H
  let bestDist = SIZE * 1.1
  let hit = null
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const { x, y } = cellCenter(c, r)
      const d = Math.hypot(px - x, py - y)
      if (d < bestDist) {
        bestDist = d
        hit = { c, r }
      }
    }
  }
  hoverCell = hit
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  if (catPulse > 0) catPulse = Math.max(0, catPulse - 0.06 * dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function drawHex(cx, cy, size) {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i
    const x = cx + size * Math.cos(a)
    const y = cy + size * Math.sin(a)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const { x, y } = cellCenter(c, r)
      const isObstacle = grid[r][c] === 1
      const isHover = hoverCell && hoverCell.c === c && hoverCell.r === r && !isObstacle
      const isCat = cat.col === c && cat.row === r

      ctx.save()
      if (isObstacle) {
        ctx.fillStyle = '#1e293b'
        ctx.strokeStyle = '#334155'
      } else if (isHover) {
        ctx.fillStyle = 'rgba(244, 114, 182, 0.18)'
        ctx.strokeStyle = '#f472b6'
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.03)'
        ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      }
      ctx.lineWidth = 1.5
      drawHex(x, y, SIZE - 1.5)
      ctx.fill()
      ctx.stroke()
      ctx.restore()

      if (isObstacle) {
        ctx.save()
        ctx.fillStyle = '#475569'
        ctx.beginPath()
        ctx.arc(x, y, 5, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      if (isCat) {
        const bob = Math.sin(Date.now() / 300) * 1.5
        const scale = 1 + catPulse * 0.25
        ctx.save()
        ctx.translate(x, y + bob)
        ctx.scale(scale, scale)
        ctx.shadowColor = '#f472b6'
        ctx.shadowBlur = 12
        ctx.font = `${SIZE * 1.4}px serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('🐱', 0, 0)
        ctx.restore()
      }
    }
  }
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  initGrid()
  draw()
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onGlobalKey)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="围住神经猫"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#f472b6"
    instructions="点击空格放置障碍 · 猫会寻找最近边界逃跑 · 用最少步数围住它 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">步数 <b>{{ steps }}</b></span>
      <span class="gs-chip gs-chip--accent">最佳 <b>{{ best === 999 ? '—' : best }}</b></span>
      <span class="gs-chip">状态 <b>{{ status === 'running' ? '进行中' : status === 'paused' ? '暂停' : status === 'won' ? '胜利' : status === 'over' ? '失败' : '待开始' }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onCanvasClick"
      @pointermove="onCanvasMove"
      @pointerleave="hoverCell = null"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在 11×11 六边形网格上放置障碍物，阻止猫逃到边界。猫被完全围住即获胜，步数越少越好。</p>
        <h3>规则</h3>
        <ul>
          <li>每回合点击一个空格放置障碍</li>
          <li>猫自动寻找通往边界的最短路径并走一步</li>
          <li>猫到达边界则游戏失败</li>
          <li>开局随机预填 8 个障碍</li>
        </ul>
        <h3>最佳步数</h3>
        <p class="gs-best">{{ best === 999 ? '—' : best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐱</div>
          <h2 class="gs-title">围住神经猫</h2>
          <p class="gs-sub">六边形围堵 · 最少步数挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">猫逃走了！</h2>
          <p class="gs-score">用了 <b>{{ steps }}</b> 步</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳纪录 ${best === 999 ? '—' : best} 步` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">围住了！</h2>
          <p class="gs-score">用了 <b>{{ steps }}</b> 步</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳纪录 ${best} 步` }}</p>
          <button class="gs-btn" type="button" @click="start">再玩一次</button>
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
</style>
