<script setup>
/**
 * 弹跳球 — 自动弹跳平台跳跃
 * 红球落地即弹起，←→/AD 控制水平移动，普通/易碎/移动平台与尖刺，收集金币，3关递进。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:bounce-ball-game-best'
const W = 540
const H = 360
const GRAVITY = 0.5
const BOUNCE = -10.5
const ACCEL = 0.6
const MAX_SPEED = 4.5
const FRICTION = 0.88
const BALL_R = 10

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const level = ref(1)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let ball = { x: 60, y: 200, vx: 0, vy: 0, squash: 0 }
let levelData = null
let cameraX = 0
let keys = { left: false, right: false }
let grounded = false
let groundPlat = null
let deathFlash = 0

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

function buildLevel(n) {
  const platforms = []
  const spikes = []
  const coins = []
  let start = { x: 60, y: 200 }
  let goal = { x: 1340, y: 280 }

  if (n === 1) {
    platforms.push({ x: 0, y: 320, w: 300, h: 40, type: 'normal' })
    platforms.push({ x: 380, y: 320, w: 200, h: 40, type: 'normal' })
    platforms.push({ x: 660, y: 320, w: 250, h: 40, type: 'normal' })
    platforms.push({ x: 1000, y: 320, w: 400, h: 40, type: 'normal' })
    platforms.push({ x: 200, y: 240, w: 100, h: 16, type: 'normal' })
    platforms.push({ x: 450, y: 220, w: 100, h: 16, type: 'normal' })
    platforms.push({ x: 720, y: 230, w: 100, h: 16, type: 'normal' })
    coins.push({ x: 250, y: 210 }, { x: 500, y: 190 }, { x: 770, y: 200 }, { x: 1100, y: 280 })
    goal = { x: 1340, y: 280 }
  } else if (n === 2) {
    platforms.push({ x: 0, y: 320, w: 200, h: 40, type: 'normal' })
    platforms.push({ x: 300, y: 320, w: 120, h: 40, type: 'fragile' })
    platforms.push({ x: 500, y: 320, w: 150, h: 40, type: 'normal' })
    platforms.push({ x: 750, y: 320, w: 100, h: 40, type: 'fragile' })
    platforms.push({ x: 950, y: 320, w: 200, h: 40, type: 'normal' })
    platforms.push({ x: 1250, y: 320, w: 150, h: 40, type: 'normal' })
    platforms.push({ x: 180, y: 240, w: 80, h: 16, type: 'normal' })
    platforms.push({ x: 350, y: 210, w: 80, h: 16, type: 'fragile' })
    platforms.push({ x: 550, y: 230, w: 80, h: 16, type: 'normal' })
    platforms.push({ x: 800, y: 200, w: 100, h: 16, type: 'moving', startX: 800, endX: 950, speed: 1.5, dir: 1 })
    platforms.push({ x: 1050, y: 240, w: 80, h: 16, type: 'normal' })
    spikes.push({ x: 420, y: 304, w: 80, h: 16 })
    spikes.push({ x: 850, y: 304, w: 100, h: 16 })
    coins.push({ x: 220, y: 210 }, { x: 390, y: 180 }, { x: 590, y: 200 }, { x: 850, y: 170 }, { x: 1090, y: 210 }, { x: 1300, y: 280 })
    goal = { x: 1350, y: 280 }
  } else {
    platforms.push({ x: 0, y: 320, w: 150, h: 40, type: 'normal' })
    platforms.push({ x: 220, y: 320, w: 80, h: 40, type: 'fragile' })
    platforms.push({ x: 380, y: 320, w: 80, h: 40, type: 'fragile' })
    platforms.push({ x: 540, y: 320, w: 100, h: 40, type: 'normal' })
    platforms.push({ x: 720, y: 320, w: 80, h: 40, type: 'fragile' })
    platforms.push({ x: 880, y: 320, w: 120, h: 40, type: 'normal' })
    platforms.push({ x: 1080, y: 320, w: 80, h: 40, type: 'fragile' })
    platforms.push({ x: 1240, y: 320, w: 160, h: 40, type: 'normal' })
    platforms.push({ x: 130, y: 240, w: 70, h: 16, type: 'normal' })
    platforms.push({ x: 260, y: 200, w: 70, h: 16, type: 'fragile' })
    platforms.push({ x: 420, y: 220, w: 70, h: 16, type: 'moving', startX: 420, endX: 560, speed: 2, dir: 1 })
    platforms.push({ x: 620, y: 190, w: 70, h: 16, type: 'normal' })
    platforms.push({ x: 780, y: 220, w: 70, h: 16, type: 'fragile' })
    platforms.push({ x: 940, y: 190, w: 80, h: 16, type: 'moving', startX: 940, endX: 1080, speed: 1.8, dir: -1 })
    platforms.push({ x: 1140, y: 230, w: 70, h: 16, type: 'normal' })
    spikes.push({ x: 150, y: 304, w: 70, h: 16 })
    spikes.push({ x: 460, y: 304, w: 80, h: 16 })
    spikes.push({ x: 640, y: 304, w: 80, h: 16 })
    spikes.push({ x: 800, y: 304, w: 80, h: 16 })
    spikes.push({ x: 1000, y: 304, w: 80, h: 16 })
    spikes.push({ x: 1160, y: 304, w: 80, h: 16 })
    coins.push({ x: 165, y: 210 }, { x: 295, y: 170 }, { x: 490, y: 190 }, { x: 655, y: 160 }, { x: 815, y: 190 }, { x: 980, y: 160 }, { x: 1175, y: 200 }, { x: 1300, y: 280 })
    goal = { x: 1360, y: 280 }
  }

  for (const c of coins) c.collected = false
  for (const p of platforms) {
    if (p.type === 'fragile') { p.broken = false; p.breakTimer = 0 }
    if (p.type === 'moving') { p.x = p.startX; p.prevX = p.startX }
  }
  return { platforms, spikes, coins, start, goal, width: 1400 }
}

function loadLevel(n) {
  levelData = buildLevel(n)
  ball.x = levelData.start.x
  ball.y = levelData.start.y
  ball.vx = 0
  ball.vy = 0
  ball.squash = 0
  cameraX = 0
  grounded = false
  groundPlat = null
}

function fullReset() {
  score.value = 0
  lives.value = 3
  level.value = 1
  newRecord.value = false
  deathFlash = 0
  loadLevel(1)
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
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(win ? 'win' : 'gameover')
}

function die() {
  if (deathFlash > 0) return
  deathFlash = 20
  lives.value--
  play('hit')
  if (lives.value <= 0) {
    setTimeout(() => finish(false), 400)
    return
  }
  setTimeout(() => {
    if (status.value === 'running') {
      ball.x = levelData.start.x
      ball.y = levelData.start.y
      ball.vx = 0
      ball.vy = 0
      deathFlash = 0
    }
  }, 500)
}

function activePlatforms() {
  return levelData.platforms.filter((p) => !(p.type === 'fragile' && p.broken))
}

function update(dt) {
  if (deathFlash > 0) {
    deathFlash -= dt
    return
  }

  if (keys.left) ball.vx -= ACCEL * dt
  if (keys.right) ball.vx += ACCEL * dt
  ball.vx = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, ball.vx))
  if (!keys.left && !keys.right) ball.vx *= Math.pow(FRICTION, dt)

  ball.vy += GRAVITY * dt
  if (ball.vy > 14) ball.vy = 14

  for (const p of levelData.platforms) {
    if (p.type === 'moving') {
      p.prevX = p.x
      p.x += p.speed * p.dir * dt
      if (p.x >= p.endX) { p.x = p.endX; p.dir = -1 }
      if (p.x <= p.startX) { p.x = p.startX; p.dir = 1 }
    }
    if (p.type === 'fragile' && p.breakTimer > 0) {
      p.breakTimer -= dt
      if (p.breakTimer <= 0) p.broken = true
    }
  }

  if (grounded && groundPlat && groundPlat.type === 'moving') {
    ball.x += groundPlat.x - groundPlat.prevX
  }

  ball.x += ball.vx * dt
  for (const p of activePlatforms()) {
    if (
      ball.x + BALL_R > p.x &&
      ball.x - BALL_R < p.x + p.w &&
      ball.y + BALL_R > p.y + 2 &&
      ball.y - BALL_R < p.y + p.h - 2
    ) {
      if (ball.vx > 0) ball.x = p.x - BALL_R
      else if (ball.vx < 0) ball.x = p.x + p.w + BALL_R
      ball.vx *= -0.5
      play('block')
    }
  }

  ball.y += ball.vy * dt
  grounded = false
  groundPlat = null
  for (const p of activePlatforms()) {
    if (
      ball.x + BALL_R > p.x + 2 &&
      ball.x - BALL_R < p.x + p.w - 2 &&
      ball.y + BALL_R > p.y &&
      ball.y - BALL_R < p.y + p.h
    ) {
      if (ball.vy > 0) {
        ball.y = p.y - BALL_R
        ball.vy = BOUNCE
        ball.squash = 1
        grounded = true
        groundPlat = p
        play('jump')
        if (p.type === 'fragile' && p.breakTimer === 0) {
          p.breakTimer = 12
        }
      } else if (ball.vy < 0) {
        ball.y = p.y + p.h + BALL_R
        ball.vy = 0
      }
    }
  }

  if (ball.squash > 0) ball.squash = Math.max(0, ball.squash - 0.1 * dt)

  for (const s of levelData.spikes) {
    if (
      ball.x + BALL_R - 3 > s.x &&
      ball.x - BALL_R + 3 < s.x + s.w &&
      ball.y + BALL_R > s.y + 2 &&
      ball.y - BALL_R < s.y + s.h
    ) {
      die()
      return
    }
  }

  for (const c of levelData.coins) {
    if (c.collected) continue
    if (Math.hypot(ball.x - c.x, ball.y - c.y) < BALL_R + 10) {
      c.collected = true
      score.value += 50
      play('coin')
    }
  }

  const g = levelData.goal
  if (Math.abs(ball.x - g.x) < 24 && Math.abs(ball.y - g.y) < 40) {
    score.value += 200
    if (level.value >= 3) {
      finish(true)
      return
    }
    level.value++
    play('win')
    loadLevel(level.value)
    return
  }

  if (ball.y > H + 80) {
    die()
    return
  }

  ball.x = Math.max(BALL_R, Math.min(levelData.width - BALL_R, ball.x))
  cameraX += (ball.x - W / 2 - cameraX) * 0.1 * dt
  cameraX = Math.max(0, Math.min(levelData.width - W, cameraX))
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a1a14')
  bg.addColorStop(1, '#050d0a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.save()
  ctx.translate(-cameraX, 0)

  for (let i = 0; i < levelData.width / 80; i++) {
    ctx.fillStyle = 'rgba(52,211,153,0.03)'
    ctx.fillRect(i * 80, 0, 40, H)
  }

  for (const p of levelData.platforms) {
    if (p.type === 'fragile' && p.broken) continue
    let color = '#34d399'
    if (p.type === 'fragile') {
      color = p.breakTimer > 0 ? (Math.floor(p.breakTimer / 3) % 2 === 0 ? '#fbbf24' : '#92400e') : '#a78bfa'
    } else if (p.type === 'moving') {
      color = '#60a5fa'
    }
    ctx.save()
    ctx.shadowColor = color
    ctx.shadowBlur = 6
    ctx.fillStyle = color
    roundRect(p.x, p.y, p.w, p.h, p.h > 20 ? 6 : 4)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    roundRect(p.x + 2, p.y + 2, p.w - 4, 4, 2)
    ctx.fill()
    if (p.type === 'fragile') {
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(p.x + p.w * 0.3, p.y + 2)
      ctx.lineTo(p.x + p.w * 0.4, p.y + p.h - 2)
      ctx.moveTo(p.x + p.w * 0.7, p.y + 2)
      ctx.lineTo(p.x + p.w * 0.6, p.y + p.h - 2)
      ctx.stroke()
    }
    ctx.restore()
  }

  for (const s of levelData.spikes) {
    ctx.save()
    ctx.fillStyle = '#f87171'
    ctx.shadowColor = '#f87171'
    ctx.shadowBlur = 6
    const count = Math.floor(s.w / 12)
    const sw = s.w / count
    for (let i = 0; i < count; i++) {
      ctx.beginPath()
      ctx.moveTo(s.x + i * sw, s.y + s.h)
      ctx.lineTo(s.x + i * sw + sw / 2, s.y)
      ctx.lineTo(s.x + (i + 1) * sw, s.y + s.h)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  for (const c of levelData.coins) {
    if (c.collected) continue
    ctx.save()
    const pulse = 1 + Math.sin(Date.now() / 200 + c.x) * 0.1
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 10
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.arc(c.x, c.y, 8 * pulse, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fde68a'
    ctx.beginPath()
    ctx.arc(c.x - 2, c.y - 2, 3 * pulse, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const g = levelData.goal
  ctx.save()
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(g.x, g.y + 50)
  ctx.lineTo(g.x, g.y - 20)
  ctx.stroke()
  ctx.fillStyle = '#34d399'
  ctx.shadowColor = '#34d399'
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.moveTo(g.x, g.y - 20)
  ctx.lineTo(g.x + 28, g.y - 12)
  ctx.lineTo(g.x, g.y - 4)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  const sq = ball.squash
  ctx.save()
  ctx.translate(ball.x, ball.y)
  ctx.scale(1 + sq * 0.3, 1 - sq * 0.25)
  const grad = ctx.createRadialGradient(-3, -3, 1, 0, 0, BALL_R)
  grad.addColorStop(0, '#fca5a5')
  grad.addColorStop(0.5, '#ef4444')
  grad.addColorStop(1, '#991b1b')
  ctx.fillStyle = grad
  ctx.shadowColor = '#ef4444'
  ctx.shadowBlur = 12
  ctx.beginPath()
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.restore()

  if (deathFlash > 0) {
    ctx.fillStyle = `rgba(239,68,68,${deathFlash / 40})`
    ctx.fillRect(0, 0, W, H)
  }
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
    title="弹跳球"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#34d399"
    instructions="← → 或 A/D 控制水平移动 · 球自动弹跳 · 收集金币到达旗帜 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>操控红球在平台间弹跳前进，收集金币，到达终点旗帜。共 3 关，难度递增。</p>
        <h3>平台类型</h3>
        <ul>
          <li><b>绿色</b>：普通平台</li>
          <li><b>紫色</b>：易碎平台，踩一次后消失</li>
          <li><b>蓝色</b>：移动平台，左右往复</li>
          <li><b>红色尖刺</b>：碰到扣一条命</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> 或 <kbd>A</kbd><kbd>D</kbd> 控制水平移动</li>
          <li>球落地自动弹起，无需跳跃键</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔴</div>
          <h2 class="gs-title">弹跳球</h2>
          <p class="gs-sub">自动弹跳 · 3关平台挑战</p>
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
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关胜利！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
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
  touch-action: none;
}
</style>
