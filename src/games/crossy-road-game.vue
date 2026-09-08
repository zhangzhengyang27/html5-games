<script setup>
/**
 * 过马路 — 俯视角无尽过马路
 * 格子化移动，草地/马路/河流/铁轨四种条带，汽车原木火车，相机跟随向上无限生成。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:crossy-road-game-best'
const W = 360
const H = 480
const CELL = 40
const START_Y = 420
const CAR_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7']

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let lanes = []
let char = { x: W / 2, y: START_Y, w: 26, h: 26, hop: 0, facing: 1 }
let cameraY = 0
let lastScoreRow = Math.floor(START_Y / CELL)
let keys = { up: false, down: false, left: false, right: false }
let moveCooldown = 0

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

function createLane(y) {
  if (y >= 320) {
    return { type: 'grass', y, seed: Math.random() }
  }
  const r = Math.random()
  if (r < 0.28) return { type: 'grass', y, seed: Math.random() }
  if (r < 0.58) {
    const direction = Math.random() < 0.5 ? -1 : 1
    const speed = 1.2 + Math.random() * 2.2
    const vehicles = []
    let x = direction > 0 ? -120 : W + 80
    while ((direction > 0 && x < W + 240) || (direction < 0 && x > -240)) {
      const w = 36 + Math.random() * 48
      vehicles.push({ x, w })
      x += direction * (w + 50 + Math.random() * 90)
    }
    return { type: 'road', y, direction, speed, vehicles, color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)] }
  }
  if (r < 0.85) {
    const direction = Math.random() < 0.5 ? -1 : 1
    const speed = 0.7 + Math.random() * 1.3
    const vehicles = []
    let x = direction > 0 ? -100 : W + 60
    while ((direction > 0 && x < W + 240) || (direction < 0 && x > -240)) {
      const w = 56 + Math.random() * 56
      vehicles.push({ x, w })
      x += direction * (w + 30 + Math.random() * 70)
    }
    return { type: 'river', y, direction, speed, vehicles }
  }
  return { type: 'rail', y, timer: 2.5 + Math.random() * 4, warning: false, trainActive: false, trainX: 0, trainDir: Math.random() < 0.5 ? -1 : 1, trainW: 180 + Math.random() * 80 }
}

function ensureLanes() {
  const minY = cameraY - 160
  const maxY = cameraY + H + 160
  const existing = new Set(lanes.map((l) => l.y))
  const startY = Math.floor(minY / CELL) * CELL
  for (let y = startY; y <= maxY; y += CELL) {
    if (!existing.has(y)) lanes.push(createLane(y))
  }
  lanes = lanes.filter((l) => l.y > cameraY - H * 2.5)
  lanes.sort((a, b) => a.y - b.y)
}

function laneAt(y) {
  const ly = Math.floor(y / CELL) * CELL
  return lanes.find((l) => l.y === ly)
}

function fullReset() {
  score.value = 0
  newRecord.value = false
  lanes = []
  char = { x: W / 2, y: START_Y, w: 26, h: 26, hop: 0, facing: 1 }
  cameraY = char.y - H * 0.65
  lastScoreRow = Math.floor(START_Y / CELL)
  moveCooldown = 0
  ensureLanes()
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

function die() {
  play('hit')
  setTimeout(() => {
    if (score.value > best.value) {
      best.value = score.value
      newRecord.value = true
      writeBest(best.value)
    }
    status.value = 'over'
    cancelAnimationFrame(raf)
    play('gameover')
  }, 300)
}

function tryMove(dx, dy) {
  if (moveCooldown > 0) return
  const nx = char.x + dx * CELL
  const ny = char.y + dy * CELL
  if (nx < CELL / 2 || nx > W - CELL / 2) return
  if (ny > START_Y + CELL) return
  char.x = nx
  char.y = ny
  char.hop = 1
  if (dx !== 0) char.facing = dx > 0 ? 1 : -1
  moveCooldown = 8
  play('jump')
  const row = Math.floor(char.y / CELL)
  if (row < lastScoreRow) {
    score.value += lastScoreRow - row
    lastScoreRow = row
    play('score')
  }
}

function update(dt) {
  if (moveCooldown > 0) moveCooldown -= dt
  if (char.hop > 0) char.hop = Math.max(0, char.hop - 0.08 * dt)

  if (keys.up) tryMove(0, -1)
  if (keys.down) tryMove(0, 1)
  if (keys.left) tryMove(-1, 0)
  if (keys.right) tryMove(1, 0)

  cameraY += (char.y - H * 0.65 - cameraY) * 0.12 * dt
  ensureLanes()

  for (const lane of lanes) {
    if (lane.type === 'road' || lane.type === 'river') {
      for (const v of lane.vehicles) {
        v.x += lane.direction * lane.speed * dt
        if (lane.direction > 0 && v.x > W + v.w + 40) v.x = -v.w - Math.random() * 60
        if (lane.direction < 0 && v.x < -v.w - 40) v.x = W + Math.random() * 60
      }
    }
    if (lane.type === 'rail') {
      lane.timer -= dt / 60
      lane.warning = lane.timer < 1.5 && !lane.trainActive
      if (lane.timer <= 0 && !lane.trainActive) {
        lane.trainActive = true
        lane.trainX = lane.trainDir > 0 ? -lane.trainW - 20 : W + 20
        play('shoot')
      }
      if (lane.trainActive) {
        lane.trainX += lane.trainDir * 14 * dt
        if ((lane.trainDir > 0 && lane.trainX > W + 40) || (lane.trainDir < 0 && lane.trainX < -lane.trainW - 40)) {
          lane.trainActive = false
          lane.timer = 3 + Math.random() * 4
        }
      }
    }
  }

  const lane = laneAt(char.y)
  if (!lane) return

  if (lane.type === 'river') {
    let onLog = null
    for (const log of lane.vehicles) {
      if (char.x > log.x - 4 && char.x < log.x + log.w + 4) {
        onLog = log
        break
      }
    }
    if (onLog) {
      char.x += lane.direction * lane.speed * dt
      if (char.x < 8 || char.x > W - 8) {
        die()
        return
      }
    } else {
      die()
      return
    }
  }

  if (lane.type === 'road') {
    for (const car of lane.vehicles) {
      if (
        char.x + char.w / 2 > car.x &&
        char.x - char.w / 2 < car.x + car.w &&
        char.y + char.h / 2 > lane.y + 4 &&
        char.y - char.h / 2 < lane.y + CELL - 4
      ) {
        die()
        return
      }
    }
  }

  if (lane.type === 'rail' && lane.trainActive) {
    if (
      char.x + char.w / 2 > lane.trainX &&
      char.x - char.w / 2 < lane.trainX + lane.trainW
    ) {
      die()
      return
    }
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#0a0f1a'
  ctx.fillRect(0, 0, W, H)

  ctx.save()
  ctx.translate(0, -cameraY)

  for (const lane of lanes) {
    if (lane.y + CELL < cameraY - 20 || lane.y > cameraY + H + 20) continue

    if (lane.type === 'grass') {
      ctx.fillStyle = '#14532d'
      ctx.fillRect(0, lane.y, W, CELL)
      ctx.fillStyle = '#166534'
      for (let i = 0; i < 5; i++) {
        const dx = ((lane.seed * 137 + i * 73) % 1) * W
        ctx.fillRect(dx, lane.y + 8 + (i % 3) * 10, 3, 6)
      }
    } else if (lane.type === 'road') {
      ctx.fillStyle = '#1f2937'
      ctx.fillRect(0, lane.y, W, CELL)
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'
      ctx.lineWidth = 2
      ctx.setLineDash([12, 10])
      ctx.beginPath()
      ctx.moveTo(0, lane.y + CELL / 2)
      ctx.lineTo(W, lane.y + CELL / 2)
      ctx.stroke()
      ctx.setLineDash([])
      for (const car of lane.vehicles) {
        if (car.x + car.w < -10 || car.x > W + 10) continue
        ctx.save()
        ctx.shadowColor = lane.color
        ctx.shadowBlur = 6
        ctx.fillStyle = lane.color
        roundRect(car.x, lane.y + 7, car.w, CELL - 14, 5)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.35)'
        roundRect(car.x + 4, lane.y + 10, car.w * 0.4, CELL - 20, 3)
        ctx.fill()
        ctx.restore()
      }
    } else if (lane.type === 'river') {
      ctx.fillStyle = '#0c4a6e'
      ctx.fillRect(0, lane.y, W, CELL)
      ctx.fillStyle = 'rgba(56,189,248,0.12)'
      const waveOffset = (Date.now() / 50) % 40
      for (let i = -1; i < W / 40 + 1; i++) {
        ctx.fillRect(i * 40 + waveOffset, lane.y + 10, 20, 2)
        ctx.fillRect(i * 40 + waveOffset + 10, lane.y + 26, 16, 2)
      }
      for (const log of lane.vehicles) {
        if (log.x + log.w < -10 || log.x > W + 10) continue
        ctx.save()
        ctx.fillStyle = '#92400e'
        roundRect(log.x, lane.y + 10, log.w, CELL - 20, 6)
        ctx.fill()
        ctx.fillStyle = '#78350f'
        ctx.fillRect(log.x + 4, lane.y + 14, log.w - 8, 3)
        ctx.fillRect(log.x + 4, lane.y + CELL - 17, log.w - 8, 3)
        ctx.restore()
      }
    } else if (lane.type === 'rail') {
      ctx.fillStyle = '#374151'
      ctx.fillRect(0, lane.y, W, CELL)
      ctx.strokeStyle = '#6b7280'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(0, lane.y + 12)
      ctx.lineTo(W, lane.y + 12)
      ctx.moveTo(0, lane.y + CELL - 12)
      ctx.lineTo(W, lane.y + CELL - 12)
      ctx.stroke()
      for (let i = 0; i < W; i += 20) {
        ctx.fillStyle = '#4b5563'
        ctx.fillRect(i, lane.y + CELL / 2 - 3, 12, 6)
      }
      if (lane.warning) {
        const flash = Math.sin(Date.now() / 80) > 0
        ctx.fillStyle = flash ? '#ef4444' : 'rgba(239,68,68,0.3)'
        ctx.fillRect(0, lane.y, W, 3)
        ctx.fillRect(0, lane.y + CELL - 3, W, 3)
      }
      if (lane.trainActive) {
        ctx.save()
        ctx.shadowColor = '#dc2626'
        ctx.shadowBlur = 10
        ctx.fillStyle = '#991b1b'
        roundRect(lane.trainX, lane.y + 4, lane.trainW, CELL - 8, 4)
        ctx.fill()
        ctx.fillStyle = '#fbbf24'
        for (let i = 0; i < lane.trainW; i += 30) {
          ctx.fillRect(lane.trainX + 8 + i, lane.y + 10, 14, 8)
        }
        ctx.restore()
      }
    }
  }

  const hopY = Math.sin(char.hop * Math.PI) * 10
  ctx.save()
  ctx.translate(char.x, char.y - hopY)
  ctx.scale(char.facing, 1)
  ctx.shadowColor = '#fbbf24'
  ctx.shadowBlur = 10
  ctx.font = '28px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('🐤', 0, 0)
  ctx.restore()

  ctx.restore()
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  if (status.value === 'running') draw()
  raf = requestAnimationFrame(loop)
}

function onKey(down, e) {
  const k = e.key.toLowerCase()
  if (k === 'arrowup' || k === 'w') { keys.up = down; e.preventDefault() }
  if (k === 'arrowdown' || k === 's') { keys.down = down; e.preventDefault() }
  if (k === 'arrowleft' || k === 'a') { keys.left = down; e.preventDefault() }
  if (k === 'arrowright' || k === 'd') { keys.right = down; e.preventDefault() }
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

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
  fullReset()
  draw()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('keydown', onGlobalKey)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="过马路"
    :ratio="0.75"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#fbbf24"
    instructions="↑↓←→ 或 WASD 移动一格 · 躲汽车踩原木避火车 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">状态 <b>{{ status === 'running' ? '前进中' : status === 'paused' ? '暂停' : status === 'over' ? '结束' : '待开始' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>操控小鸡尽可能多地向上跨越行带，躲避危险，挑战最高高度。</p>
        <h3>地形</h3>
        <ul>
          <li><b>草地</b>：安全区域</li>
          <li><b>马路</b>：汽车左右移动，碰到即死</li>
          <li><b>河流</b>：必须站在原木上，落水即死</li>
          <li><b>铁轨</b>：红灯警告后火车高速通过</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 或 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动一格</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐤</div>
          <h2 class="gs-title">过马路</h2>
          <p class="gs-sub">无尽穿越 · 汽车原木与火车</p>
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
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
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
  touch-action: none;
}
</style>
