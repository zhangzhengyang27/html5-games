<template>
  <GameShell
    title="贪吃蛇"
    :ratio="1"
    :show-restart="true"
    :show-pause="state !== 'idle' && state !== 'over'"
    :paused="state === 'paused'"
    accent="#34d399"
    instructions="方向键 / WASD 或手指滑动转向 · 空格 开始·暂停·重来"
    @restart="reset"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip"
        >分数 <b>{{ score }}</b></span
      >
      <span class="gs-chip"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >等级 <b>{{ level }}</b></span
      >
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      tabindex="0"
      @touchstart.passive="onTouchStart"
      @touchend.prevent="onTouchEnd"
    />

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>吃普通食物 +10 分；每吃 5 个升级一次，速度更快。随机出现限时金果，吃到 +50。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>、<kbd>WASD</kbd> 或手指滑动转向</li>
          <li><kbd>空格</kbd> 开始 / 暂停 / 重新开始</li>
        </ul>
        <h3>提示</h3>
        <p>撞墙或咬到自己即结束。贴着边缘绕圈更稳。</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="state === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐍</div>
          <h2 class="gs-title">贪吃蛇</h2>
          <p class="gs-sub">经典街机，越吃越快</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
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
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">
            本局 <b>{{ score }}</b> 分
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="reset">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useCanvasStage } from '@/composables/useCanvas'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const GRID = 21
const BEST_KEY = 'h5g:snake-best'

const { canvasRef, ctxRef, size, startLoop, stopLoop, registerTargetEvent } = useCanvasStage({
  pauseWhenHidden: true,
})

const state = ref('idle') // idle | running | paused | over
const score = ref(0)
const level = ref(1)
const best = ref(readBest())
const newRecord = ref(false)

let snake = []
let dir = { x: 1, y: 0 }
let nextDir = { x: 1, y: 0 }
let food = { x: 0, y: 0, type: 'normal', ttl: 0 }
let eaten = 0
let acc = 0
let last = 0
let cell = 20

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

function speedMs() {
  return Math.max(70, 150 - (level.value - 1) * 12)
}

function placeSnake() {
  const cy = Math.floor(GRID / 2)
  snake = [
    { x: 5, y: cy },
    { x: 4, y: cy },
    { x: 3, y: cy },
  ]
  dir = { x: 1, y: 0 }
  nextDir = { x: 1, y: 0 }
}

function freeCell() {
  let p
  do {
    p = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) }
  } while (snake.some((s) => s.x === p.x && s.y === p.y) || (p.x === food.x && p.y === food.y))
  return p
}

function spawnFood() {
  const gold = eaten > 0 && eaten % 5 === 0
  const p = freeCell()
  food = { x: p.x, y: p.y, type: gold ? 'gold' : 'normal', ttl: gold ? 6000 : 0 }
}

function reset() {
  score.value = 0
  level.value = 1
  eaten = 0
  newRecord.value = false
  acc = 0
  last = 0
  placeSnake()
  spawnFood()
  state.value = 'running'
  focusCanvas()
  play('start')
}

function start() {
  unlock()
  reset()
}
function resume() {
  if (state.value === 'paused') {
    state.value = 'running'
    last = 0
    focusCanvas()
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

function step() {
  dir = nextDir
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y }
  if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID) return gameOver()
  if (snake.some((s) => s.x === head.x && s.y === head.y)) return gameOver()

  snake.unshift(head)
  if (head.x === food.x && head.y === food.y) {
    const gain = food.type === 'gold' ? 50 : 10
    score.value += gain
    eaten += 1
    level.value = Math.floor(eaten / 5) + 1
    play(food.type === 'gold' ? 'coin' : 'eat')
    spawnFood()
  } else {
    snake.pop()
  }
}

function update(dt) {
  if (state.value !== 'running') return
  if (food.type === 'gold') {
    food.ttl -= dt
    if (food.ttl <= 0) spawnFood()
  }
  acc += dt
  while (acc >= speedMs()) {
    acc -= speedMs()
    step()
    if (state.value !== 'running') break
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

function draw() {
  const ctx = ctxRef.value
  if (!ctx) return
  const W = size.width
  const H = size.height
  cell = Math.floor(Math.min(W, H) / GRID)
  const ox = Math.floor((W - cell * GRID) / 2)
  const oy = Math.floor((H - cell * GRID) / 2)

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#122029')
  bg.addColorStop(1, '#0b1620')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 棋盘
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      if ((i + j) % 2 === 0) {
        ctx.fillStyle = 'rgba(52,211,153,0.06)'
        ctx.fillRect(ox + i * cell, oy + j * cell, cell, cell)
      }
    }
  }
  ctx.strokeStyle = 'rgba(52,211,153,0.28)'
  ctx.lineWidth = 2
  ctx.strokeRect(ox, oy, cell * GRID, cell * GRID)

  // 食物
  const fx = ox + food.x * cell + cell / 2
  const fy = oy + food.y * cell + cell / 2
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 180)
  ctx.save()
  if (food.type === 'gold') {
    ctx.shadowColor = 'rgba(251,191,36,0.9)'
    ctx.shadowBlur = 18
    ctx.fillStyle = '#fbbf24'
  } else {
    ctx.shadowColor = 'rgba(248,113,113,0.8)'
    ctx.shadowBlur = 12
    ctx.fillStyle = '#f87171'
  }
  ctx.beginPath()
  ctx.arc(fx, fy, (cell / 2 - 3) * pulse, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 蛇身
  snake.forEach((s, idx) => {
    const t = idx / Math.max(1, snake.length - 1)
    const light = 62 - t * 26
    ctx.fillStyle = `hsl(152, 62%, ${light}%)`
    if (idx === 0) {
      ctx.shadowColor = 'rgba(52,211,153,0.7)'
      ctx.shadowBlur = 14
    }
    const pad = idx === 0 ? 1 : 2
    roundRect(ctx, ox + s.x * cell + pad, oy + s.y * cell + pad, cell - pad * 2, cell - pad * 2, 6)
    ctx.shadowBlur = 0
  })

  // 蛇眼
  if (snake.length) {
    const h = snake[0]
    ctx.fillStyle = '#0b1220'
    const ex = ox + h.x * cell + cell / 2
    const ey = oy + h.y * cell + cell / 2
    const off = cell * 0.18
    ctx.beginPath()
    ctx.arc(
      ex + dir.x * off - dir.y * off,
      ey + dir.y * off - dir.x * off,
      cell * 0.09,
      0,
      Math.PI * 2
    )
    ctx.arc(
      ex + dir.x * off + dir.y * off,
      ey + dir.y * off + dir.x * off,
      cell * 0.09,
      0,
      Math.PI * 2
    )
    ctx.fill()
  }
}

function loop(ts) {
  const dt = last ? ts - last : 0
  last = ts
  update(Math.min(dt, 100))
  draw()
}

function setDir(x, y) {
  if (snake.length > 1 && x === -dir.x && y === -dir.y) return
  nextDir = { x, y }
}

function onKey(e) {
  const k = e.key
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault()

  if (k === ' ') {
    if (state.value === 'idle') start()
    else if (state.value === 'over') reset()
    else togglePause()
    return
  }
  if (state.value === 'idle' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k))
    start()
  if (state.value === 'paused') {
    resume()
    return
  }
  switch (k) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      setDir(0, -1)
      break
    case 'ArrowDown':
    case 's':
    case 'S':
      setDir(0, 1)
      break
    case 'ArrowLeft':
    case 'a':
    case 'A':
      setDir(-1, 0)
      break
    case 'ArrowRight':
    case 'd':
    case 'D':
      setDir(1, 0)
      break
  }
}

function focusCanvas() {
  canvasRef.value?.focus()
}

// ─── 触屏：棋盘上滑动转向（tap 不触发） ───
let touchStart = null

function onTouchStart(e) {
  unlock()
  if (e.touches.length !== 1) {
    touchStart = null
    return
  }
  const t = e.touches[0]
  touchStart = { x: t.clientX, y: t.clientY }
}

function onTouchEnd(e) {
  if (!touchStart) return
  const t = e.changedTouches[0]
  const dx = t.clientX - touchStart.x
  const dy = t.clientY - touchStart.y
  touchStart = null
  if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return
  if (state.value === 'idle') {
    start()
    return
  }
  if (state.value === 'paused') {
    resume()
    return
  }
  if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0)
  else setDir(0, dy > 0 ? 1 : -1)
}

onMounted(() => {
  placeSnake()
  spawnFood()
  registerTargetEvent(window, 'keydown', onKey)
  startLoop(loop)
})

onBeforeUnmount(() => stopLoop())

// 静音偏好变化时解锁音频，避免取消静音后无声音
watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
  /* 触屏滑动转向时阻止页面滚动 */
  touch-action: none;
}
</style>
