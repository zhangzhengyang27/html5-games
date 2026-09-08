<script setup>
/**
 * 忍者跳跃 — Ninja Jump
 * 忍者在左右墙之间跳跃爬升，点击/空格切换墙面，避开墙上尖刺，收集金币。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:ninja-jump-game-best'
const W = 360
const H = 640
const WALL_W = 28
const NINJA_W = 26
const NINJA_H = 28
const NINJA_Y = H * 0.62
const LEFT_X = WALL_W + 2
const RIGHT_X = W - WALL_W - NINJA_W - 2
const JUMP_FRAMES = 26
const SPIKE_W = 22
const SPIKE_H = 16

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let side = 'left' // 'left' | 'right' | 'jumping'
let jumpFrom = 'left'
let jumpProgress = 0
let scrollSpeed = 1.2
let height = 0
let spikes = []
let coins = []
let nextSpikeY = -100
let nextCoinY = -200
let deathFlash = 0
let coinFlash = 0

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

function fullReset() {
  score.value = 0
  newRecord.value = false
  side = 'left'
  jumpFrom = 'left'
  jumpProgress = 0
  scrollSpeed = 1.2
  height = 0
  spikes = []
  coins = []
  nextSpikeY = -80
  nextCoinY = -300
  deathFlash = 0
  coinFlash = 0
  // 预生成尖刺
  for (let i = 0; i < 8; i++) spawnSpike()
}

function spawnSpike() {
  const spikeSide = Math.random() < 0.5 ? 'left' : 'right'
  spikes.push({
    side: spikeSide,
    y: nextSpikeY,
  })
  nextSpikeY -= 70 + Math.random() * 80
}

function spawnCoin() {
  coins.push({
    x: W / 2 + (Math.random() - 0.5) * 80,
    y: nextCoinY,
    collected: false,
  })
  nextCoinY -= 150 + Math.random() * 200
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'idle') fullReset()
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

function gameOver() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  deathFlash = 1
  const finalScore = Math.floor(height / 10)
  score.value = finalScore
  if (finalScore > best.value) {
    best.value = finalScore
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function jump() {
  if (status.value !== 'running') return
  if (side === 'jumping') return
  jumpFrom = side
  side = 'jumping'
  jumpProgress = 0
  play('jump')
}

function ninjaX() {
  if (side === 'left') return LEFT_X
  if (side === 'right') return RIGHT_X
  // jumping
  const t = jumpProgress / JUMP_FRAMES
  const fromX = jumpFrom === 'left' ? LEFT_X : RIGHT_X
  const toX = jumpFrom === 'left' ? RIGHT_X : LEFT_X
  return fromX + (toX - fromX) * t
}

function ninjaDrawY() {
  if (side !== 'jumping') return NINJA_Y
  const t = jumpProgress / JUMP_FRAMES
  const arc = Math.sin(t * Math.PI) * 36
  return NINJA_Y - arc
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  // 自动滚动（世界向下移动）
  const spd = scrollSpeed * dt
  height += spd
  for (const s of spikes) s.y += spd
  for (const c of coins) c.y += spd

  // 跳跃进度
  if (side === 'jumping') {
    jumpProgress += dt
    if (jumpProgress >= JUMP_FRAMES) {
      side = jumpFrom === 'left' ? 'right' : 'left'
      jumpProgress = 0
    }
  }

  // 生成新尖刺
  while (nextSpikeY + spd * 10 > -H) {
    spawnSpike()
  }
  // 生成金币
  while (nextCoinY + spd * 10 > -H) {
    spawnCoin()
  }

  // 移除离开屏幕的
  spikes = spikes.filter((s) => s.y < H + 60)
  coins = coins.filter((c) => c.y < H + 60 && !c.collected)

  // 提速
  scrollSpeed = Math.min(1.2 + height / 1200, 4.2)
  score.value = Math.floor(height / 10)

  // 碰撞检测：尖刺
  if (side !== 'jumping') {
    for (const s of spikes) {
      if (s.side !== side) continue
      if (
        s.y + SPIKE_H > NINJA_Y &&
        s.y < NINJA_Y + NINJA_H
      ) {
        gameOver()
        return
      }
    }
  }

  // 金币收集（跳跃中经过）
  if (side === 'jumping') {
    const nx = ninjaX() + NINJA_W / 2
    const ny = ninjaDrawY() + NINJA_H / 2
    for (const c of coins) {
      if (c.collected) continue
      const dx = c.x - nx
      const dy = c.y - ny
      if (dx * dx + dy * dy < 30 * 30) {
        c.collected = true
        score.value += 50
        height += 500 // 等价分数
        coinFlash = 1
        play('coin')
      }
    }
  }

  if (deathFlash > 0) deathFlash = Math.max(0, deathFlash - 0.03 * dt)
  if (coinFlash > 0) coinFlash = Math.max(0, coinFlash - 0.05 * dt)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#041410')
  bg.addColorStop(1, '#020a08')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 墙面
  drawWall('left')
  drawWall('right')

  // 尖刺
  for (const s of spikes) drawSpike(s)

  // 金币
  for (const c of coins) {
    if (c.collected) continue
    ctx.save()
    ctx.font = '20px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 8
    ctx.fillText('🪙', c.x, c.y)
    ctx.restore()
  }

  // 忍者
  drawNinja()

  // 闪光
  if (coinFlash > 0) {
    ctx.save()
    ctx.globalAlpha = coinFlash * 0.15
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  if (deathFlash > 0) {
    ctx.save()
    ctx.globalAlpha = deathFlash * 0.3
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
}

function drawWall(sideWall) {
  const x = sideWall === 'left' ? 0 : W - WALL_W
  ctx.save()
  const grad = ctx.createLinearGradient(x, 0, x + WALL_W, 0)
  if (sideWall === 'left') {
    grad.addColorStop(0, '#1a3a30')
    grad.addColorStop(1, '#0d2019')
  } else {
    grad.addColorStop(0, '#0d2019')
    grad.addColorStop(1, '#1a3a30')
  }
  ctx.fillStyle = grad
  ctx.fillRect(x, 0, WALL_W, H)
  // 纹理线
  ctx.strokeStyle = 'rgba(16,185,129,0.08)'
  ctx.lineWidth = 1
  const offset = (height * 0.5) % 40
  for (let y = -40 + offset; y < H; y += 40) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + WALL_W, y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawSpike(s) {
  ctx.save()
  ctx.fillStyle = '#94a3b8'
  ctx.shadowColor = '#10b981'
  ctx.shadowBlur = 6
  if (s.side === 'left') {
    // 从左墙向右突出
    ctx.beginPath()
    ctx.moveTo(WALL_W, s.y)
    ctx.lineTo(WALL_W + SPIKE_W, s.y + SPIKE_H / 2)
    ctx.lineTo(WALL_W, s.y + SPIKE_H)
    ctx.closePath()
    ctx.fill()
  } else {
    // 从右墙向左突出
    ctx.beginPath()
    ctx.moveTo(W - WALL_W, s.y)
    ctx.lineTo(W - WALL_W - SPIKE_W, s.y + SPIKE_H / 2)
    ctx.lineTo(W - WALL_W, s.y + SPIKE_H)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

function drawNinja() {
  const x = ninjaX()
  const y = ninjaDrawY()
  ctx.save()
  ctx.shadowColor = '#10b981'
  ctx.shadowBlur = 14
  ctx.font = '26px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // 翻转方向
  const facing = side === 'right' || (side === 'jumping' && jumpFrom === 'left') ? 1 : -1
  ctx.translate(x + NINJA_W / 2, y + NINJA_H / 2)
  ctx.scale(facing, 1)
  ctx.fillText('🥷', 0, 0)
  ctx.restore()
}

function onPointer() {
  unlock()
  if (status.value === 'idle' || status.value === 'over') {
    start()
    return
  }
  if (status.value === 'running') jump()
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else if (status.value === 'running') jump()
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
    title="忍者跳跃"
    :ratio="360 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#10b981"
    instructions="点击画布或按空格在左右墙之间跳跃 · 避开尖刺 · 收集金币 +50"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">高度 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>忍者贴在墙面上自动爬升，点击跳跃到对面墙。墙上有尖刺障碍，碰到即死。跳跃过程中可收集金币 +50 分。爬升高度即得分。</p>
        <h3>操作</h3>
        <ul>
          <li>点击画布或 <kbd>空格</kbd> 跳跃到对面墙</li>
          <li>跳跃中经过中间区域可收集 🪙 金币</li>
        </ul>
        <h3>提示</h3>
        <p>尖刺只在墙面上，跳跃经过中间时是安全的。看准当前墙面的尖刺位置，及时跳走。</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🥷</div>
          <h2 class="gs-title">忍者跳跃</h2>
          <p class="gs-sub">Ninja Jump · 左右墙之间穿梭</p>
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
          <p class="gs-score">高度 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best}` }}</p>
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
  cursor: pointer;
}
</style>
