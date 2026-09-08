<script setup>
/**
 * 叠叠乐 — Tower Stack
 * 方块左右来回移动，点击/空格放下，超出部分被削掉，完美对齐额外加分。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:stack-game-best'
const W = 360
const H = 640
const BLOCK_H = 24
const BASE_W = 160
const PERFECT_THRESHOLD = 2
const CAMERA_LINE = H * 0.4

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const combo = ref(0)

let ctx = null
let raf = 0
let lastTs = 0
let layers = []
let current = null
let cameraY = 0
let perfectFlash = 0
let particles = []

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

function layerColor(i) {
  const hue = (260 + i * 18) % 360
  return `hsl(${hue}, 75%, 62%)`
}

function fullReset() {
  score.value = 0
  combo.value = 0
  newRecord.value = false
  cameraY = 0
  perfectFlash = 0
  particles = []
  layers = [
    { x: (W - BASE_W) / 2, w: BASE_W, color: layerColor(0) },
  ]
  spawnNext()
}

function spawnNext() {
  const prev = layers[layers.length - 1]
  const speed = Math.min(2.2 + layers.length * 0.06, 6)
  const fromLeft = layers.length % 2 === 1
  current = {
    x: fromLeft ? -prev.w : W,
    w: prev.w,
    dir: fromLeft ? 1 : -1,
    speed,
    color: layerColor(layers.length),
  }
}

function drop() {
  if (status.value !== 'running' || !current) return
  const prev = layers[layers.length - 1]
  const overlapLeft = Math.max(current.x, prev.x)
  const overlapRight = Math.min(current.x + current.w, prev.x + prev.w)
  const overlapW = overlapRight - overlapLeft

  if (overlapW <= 0) {
    // 完全落空
    play('hit')
    gameOver()
    return
  }

  const offset = Math.abs(current.x - prev.x)
  const isPerfect = offset < PERFECT_THRESHOLD

  if (isPerfect) {
    // 完美对齐：吸附到上一层位置，宽度不变
    current.x = prev.x
    combo.value++
    score.value += 1 + 5
    perfectFlash = 1
    play('coin')
    spawnParticles(current.x + current.w / 2, topY() - BLOCK_H / 2, current.color)
  } else {
    combo.value = 0
    score.value += 1
    current.x = overlapLeft
    current.w = overlapW
    play('pop')
  }

  layers.push({ x: current.x, w: current.w, color: current.color })
  current = null

  // 相机跟随
  const top = topY()
  if (top < CAMERA_LINE + cameraY) {
    cameraY = top - CAMERA_LINE
  }

  spawnNext()
}

function topY() {
  return H - 60 - layers.length * BLOCK_H
}

function spawnParticles(x, y, color) {
  for (let i = 0; i < 14; i++) {
    const a = (Math.PI * 2 * i) / 14
    particles.push({
      x,
      y,
      vx: Math.cos(a) * (1.5 + Math.random() * 2),
      vy: Math.sin(a) * (1.5 + Math.random() * 2) - 1,
      life: 1,
      color,
      size: 2 + Math.random() * 3,
    })
  }
}

function gameOver() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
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

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  if (current) {
    current.x += current.dir * current.speed * dt
    if (current.x < -current.w) {
      current.x = -current.w
      current.dir = 1
    }
    if (current.x > W) {
      current.x = W
      current.dir = -1
    }
  }
  if (perfectFlash > 0) perfectFlash = Math.max(0, perfectFlash - 0.04 * dt)
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 0.15 * dt
    p.life -= 0.025 * dt
    if (p.life <= 0) particles.splice(i, 1)
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#120a1f')
  bg.addColorStop(1, '#070410')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 完美对齐闪光
  if (perfectFlash > 0) {
    ctx.save()
    ctx.globalAlpha = perfectFlash * 0.25
    ctx.fillStyle = '#c084fc'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }

  ctx.save()
  ctx.translate(0, -cameraY)

  // 底座
  ctx.fillStyle = '#1e1430'
  ctx.fillRect(0, H - 60 + BLOCK_H, W, 60)

  // 已放好的层
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i]
    const y = H - 60 - i * BLOCK_H
    drawBlock(l.x, y, l.w, BLOCK_H, l.color, i === layers.length - 1)
  }

  // 当前移动块
  if (current) {
    const y = topY() - BLOCK_H
    drawBlock(current.x, y, current.w, BLOCK_H, current.color, true)
  }

  // 粒子
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = p.life
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  ctx.restore()
}

function drawBlock(x, y, w, h, color, glow) {
  ctx.save()
  if (glow) {
    ctx.shadowColor = color
    ctx.shadowBlur = 14
  }
  const grad = ctx.createLinearGradient(x, y, x, y + h)
  grad.addColorStop(0, lighten(color, 15))
  grad.addColorStop(1, color)
  ctx.fillStyle = grad
  ctx.fillRect(x, y, w, h)
  // 顶部高光
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(x, y, w, 3)
  ctx.restore()
}

function lighten(hex, _amount) {
  // hex 是 hsl 字符串，直接返回
  return hex
}

function onPointer() {
  unlock()
  if (status.value === 'idle' || status.value === 'over') {
    start()
  } else if (status.value === 'running') {
    drop()
  }
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else if (status.value === 'running') drop()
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
    title="叠叠乐"
    :ratio="360 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#c084fc"
    instructions="点击画布或按空格放下方块 · 完美对齐额外 +5 分"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">层数 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span v-if="combo > 1" class="gs-chip">连击 <b>x{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>方块左右来回移动，点击放下与下方对齐堆叠。超出部分被削掉，下一块宽度变为重叠宽度。堆得越高分数越高。</p>
        <h3>操作</h3>
        <ul>
          <li>点击画布或 <kbd>空格</kbd> 放下方块</li>
          <li>完美对齐（误差 &lt; 2px）额外 +5 分并触发特效</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🗼</div>
          <h2 class="gs-title">叠叠乐</h2>
          <p class="gs-sub">Tower Stack · 看你能堆多高</p>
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
          <p class="gs-score">层数 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 层` }}</p>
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
