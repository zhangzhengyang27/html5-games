<script setup>
/**
 * 水果忍者 — Fruit Ninja
 * 滑动切割抛出的水果，连击加分，避开炸弹，3 条命无尽挑战。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:fruit-ninja-game-best'
const W = 480
const H = 640
const GRAVITY = 0.35

const FRUIT_TYPES = [
  { name: 'watermelon', color: '#16a34a', inner: '#dc2626', r: 32, score: 10 },
  { name: 'apple', color: '#dc2626', inner: '#fef3c7', r: 24, score: 10 },
  { name: 'orange', color: '#f97316', inner: '#fbbf24', r: 26, score: 10 },
  { name: 'kiwi', color: '#65a30d', inner: '#84cc16', r: 22, score: 10 },
  { name: 'pineapple', color: '#eab308', inner: '#fde047', r: 28, score: 15 },
  { name: 'grape', color: '#7c3aed', inner: '#a78bfa', r: 20, score: 10 },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const combo = ref(0)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0

let fruits = []
let halves = []
let particles = []
let trail = []
let bombs = []
let spawnTimer = 0
let comboTimer = 0
let missedCount = 0
let slowMoTimer = 0
let isSlicing = false
let lastPointer = null

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function fullReset() {
  score.value = 0
  lives.value = 3
  combo.value = 0
  newRecord.value = false
  fruits = []
  halves = []
  particles = []
  trail = []
  bombs = []
  spawnTimer = 60
  comboTimer = 0
  missedCount = 0
  slowMoTimer = 0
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
function finish() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

/* ─── 生成水果 ─── */
function spawnWave() {
  const count = 1 + Math.floor(Math.random() * 3)
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      if (status.value !== 'running') return
      const isBomb = Math.random() < 0.12
      const isGolden = !isBomb && Math.random() < 0.04
      if (isBomb) {
        spawnBomb()
      } else {
        spawnFruit(isGolden)
      }
    }, i * 150)
  }
}

function spawnFruit(golden) {
  const type = golden
    ? { name: 'golden', color: '#fbbf24', inner: '#fef3c7', r: 26, score: 50 }
    : FRUIT_TYPES[Math.floor(Math.random() * FRUIT_TYPES.length)]
  const x = 60 + Math.random() * (W - 120)
  const targetX = x + (Math.random() - 0.5) * 200
  const vy = -(11 + Math.random() * 3)
  const vx = (targetX - x) / 60
  fruits.push({
    x, y: H + 40,
    vx, vy,
    r: type.r,
    color: type.color,
    inner: type.inner,
    score: type.score,
    golden,
    rotation: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.1,
    sliced: false,
  })
}

function spawnBomb() {
  const x = 80 + Math.random() * (W - 160)
  const vy = -(10 + Math.random() * 2)
  const vx = (Math.random() - 0.5) * 3
  bombs.push({
    x, y: H + 40,
    vx, vy,
    r: 24,
    rotation: 0,
    rotSpeed: 0.05,
  })
}

/* ─── 切割检测 ─── */
function lineCircleIntersect(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1
  const dy = y2 - y1
  const fx = x1 - cx
  const fy = y1 - cy
  const a = dx * dx + dy * dy
  const b = 2 * (fx * dx + fy * dy)
  const c = fx * fx + fy * fy - r * r
  let disc = b * b - 4 * a * c
  if (disc < 0) return false
  disc = Math.sqrt(disc)
  const t1 = (-b - disc) / (2 * a)
  const t2 = (-b + disc) / (2 * a)
  return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1)
}

function sliceFruit(fruit, sliceAngle) {
  fruit.sliced = true
  score.value += fruit.score

  // 连击
  combo.value++
  comboTimer = 40
  if (combo.value >= 3) {
    const bonus = combo.value >= 5 ? 30 : 10
    score.value += bonus
  }

  // 金色水果慢动作
  if (fruit.golden) {
    slowMoTimer = 120
    play('coin')
  } else {
    play('pop')
  }

  // 分成两半
  const perpX = Math.sin(sliceAngle)
  const perpY = -Math.cos(sliceAngle)
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1
    halves.push({
      x: fruit.x + perpX * side * 4,
      y: fruit.y + perpY * side * 4,
      vx: fruit.vx + perpX * side * 2,
      vy: fruit.vy + perpY * side * 2 - 1,
      r: fruit.r,
      color: fruit.color,
      inner: fruit.inner,
      rotation: fruit.rotation,
      rotSpeed: fruit.rotSpeed + side * 0.05,
      side,
      sliceAngle,
      life: 120,
    })
  }

  // 果汁粒子
  for (let i = 0; i < 12; i++) {
    const angle = Math.random() * Math.PI * 2
    const speed = 2 + Math.random() * 4
    particles.push({
      x: fruit.x,
      y: fruit.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      r: 3 + Math.random() * 4,
      color: fruit.inner,
      life: 30 + Math.random() * 20,
    })
  }
}

function hitBomb() {
  lives.value--
  missedCount = 0
  combo.value = 0
  play('explode')
  // 清屏
  for (const f of fruits) {
    if (!f.sliced) {
      for (let i = 0; i < 6; i++) {
        particles.push({
          x: f.x, y: f.y,
          vx: (Math.random() - 0.5) * 6,
          vy: (Math.random() - 0.5) * 6,
          r: 3, color: f.inner, life: 25,
        })
      }
    }
  }
  fruits = []
  bombs = []
  // 爆炸粒子
  for (let i = 0; i < 30; i++) {
    const angle = Math.random() * Math.PI * 2
    const speed = 3 + Math.random() * 6
    particles.push({
      x: W / 2, y: H / 2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: 4 + Math.random() * 5,
      color: Math.random() > 0.5 ? '#f97316' : '#fbbf24',
      life: 40,
    })
  }
  if (lives.value <= 0) finish()
}

/* ─── 更新 ─── */
function update(dt) {
  const timeScale = slowMoTimer > 0 ? 0.3 : 1
  if (slowMoTimer > 0) slowMoTimer -= dt

  // 生成
  spawnTimer -= dt * timeScale
  if (spawnTimer <= 0) {
    spawnWave()
    spawnTimer = 70 + Math.random() * 50
  }

  // 连击计时
  if (comboTimer > 0) {
    comboTimer -= dt
    if (comboTimer <= 0) combo.value = 0
  }

  // 水果物理
  for (let i = fruits.length - 1; i >= 0; i--) {
    const f = fruits[i]
    f.x += f.vx * dt * timeScale
    f.y += f.vy * dt * timeScale
    f.vy += GRAVITY * dt * timeScale
    f.rotation += f.rotSpeed * dt * timeScale

    // 掉出屏幕
    if (f.y > H + 60) {
      if (!f.sliced) {
        missedCount++
        combo.value = 0
        if (missedCount >= 3) {
          lives.value--
          missedCount = 0
          play('hit')
          if (lives.value <= 0) { finish(); return }
        }
      }
      fruits.splice(i, 1)
    }
  }

  // 炸弹物理
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i]
    b.x += b.vx * dt * timeScale
    b.y += b.vy * dt * timeScale
    b.vy += GRAVITY * dt * timeScale
    b.rotation += b.rotSpeed * dt * timeScale
    if (b.y > H + 60) bombs.splice(i, 1)
  }

  // 半果物理
  for (let i = halves.length - 1; i >= 0; i--) {
    const h = halves[i]
    h.x += h.vx * dt * timeScale
    h.y += h.vy * dt * timeScale
    h.vy += GRAVITY * dt * timeScale
    h.rotation += h.rotSpeed * dt * timeScale
    h.life -= dt
    if (h.life <= 0 || h.y > H + 60) halves.splice(i, 1)
  }

  // 粒子
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.x += p.vx * dt * timeScale
    p.y += p.vy * dt * timeScale
    p.vy += GRAVITY * 0.5 * dt * timeScale
    p.life -= dt
    if (p.life <= 0) particles.splice(i, 1)
  }

  // 刀光轨迹衰减
  for (let i = trail.length - 1; i >= 0; i--) {
    trail[i].life -= dt
    if (trail[i].life <= 0) trail.splice(i, 1)
  }

  // 切割检测
  if (isSlicing && lastPointer && trail.length >= 2) {
    const p1 = trail[trail.length - 2]
    const p2 = trail[trail.length - 1]
    const sliceAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x)

    for (const f of fruits) {
      if (f.sliced) continue
      if (lineCircleIntersect(p1.x, p1.y, p2.x, p2.y, f.x, f.y, f.r)) {
        sliceFruit(f, sliceAngle)
      }
    }
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i]
      if (lineCircleIntersect(p1.x, p1.y, p2.x, p2.y, b.x, b.y, b.r)) {
        bombs.splice(i, 1)
        hitBomb()
        return
      }
    }
  }
}

/* ─── 主循环 ─── */
function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

/* ─── 绘制 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 慢动作滤镜
  if (slowMoTimer > 0) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.08)'
    ctx.fillRect(0, 0, W, H)
  }

  drawFruits()
  drawBombs()
  drawHalves()
  drawParticles()
  drawTrail()
  drawCombo()
}

function drawFruits() {
  for (const f of fruits) {
    if (f.sliced) continue
    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.rotate(f.rotation)
    if (f.golden) {
      ctx.shadowColor = '#fbbf24'
      ctx.shadowBlur = 20
    } else {
      ctx.shadowColor = f.color
      ctx.shadowBlur = 8
    }
    // 主体
    ctx.fillStyle = f.color
    ctx.beginPath()
    ctx.arc(0, 0, f.r, 0, Math.PI * 2)
    ctx.fill()
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.beginPath()
    ctx.arc(-f.r * 0.3, -f.r * 0.3, f.r * 0.35, 0, Math.PI * 2)
    ctx.fill()
    // 金色光芒
    if (f.golden) {
      ctx.strokeStyle = '#fef3c7'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Date.now() / 500
        ctx.moveTo(Math.cos(a) * (f.r + 4), Math.sin(a) * (f.r + 4))
        ctx.lineTo(Math.cos(a) * (f.r + 10), Math.sin(a) * (f.r + 10))
      }
      ctx.stroke()
    }
    ctx.restore()
  }
}

function drawBombs() {
  for (const b of bombs) {
    ctx.save()
    ctx.translate(b.x, b.y)
    ctx.rotate(b.rotation)
    ctx.shadowColor = '#1f2937'
    ctx.shadowBlur = 10
    // 球体
    ctx.fillStyle = '#1f2937'
    ctx.beginPath()
    ctx.arc(0, 0, b.r, 0, Math.PI * 2)
    ctx.fill()
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.beginPath()
    ctx.arc(-6, -6, 6, 0, Math.PI * 2)
    ctx.fill()
    // 引线
    ctx.strokeStyle = '#92400e'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, -b.r)
    ctx.quadraticCurveTo(8, -b.r - 8, 4, -b.r - 14)
    ctx.stroke()
    // 火花
    const spark = Math.sin(Date.now() / 80) > 0
    if (spark) {
      ctx.fillStyle = '#fbbf24'
      ctx.shadowColor = '#f97316'
      ctx.shadowBlur = 8
      ctx.beginPath()
      ctx.arc(4, -b.r - 14, 4, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}

function drawHalves() {
  for (const h of halves) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, h.life / 40)
    ctx.translate(h.x, h.y)
    ctx.rotate(h.rotation)
    ctx.shadowColor = h.color
    ctx.shadowBlur = 6
    // 半圆
    ctx.fillStyle = h.color
    ctx.beginPath()
    if (h.side > 0) {
      ctx.arc(0, 0, h.r, -Math.PI / 2, Math.PI / 2)
    } else {
      ctx.arc(0, 0, h.r, Math.PI / 2, -Math.PI / 2)
    }
    ctx.closePath()
    ctx.fill()
    // 果肉
    ctx.fillStyle = h.inner
    ctx.beginPath()
    if (h.side > 0) {
      ctx.arc(0, 0, h.r * 0.75, -Math.PI / 2, Math.PI / 2)
    } else {
      ctx.arc(0, 0, h.r * 0.75, Math.PI / 2, -Math.PI / 2)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, p.life / 20)
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

function drawTrail() {
  if (trail.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let i = 1; i < trail.length; i++) {
    const p1 = trail[i - 1]
    const p2 = trail[i]
    const alpha = (p1.life / 20) * 0.8
    ctx.strokeStyle = `rgba(132, 204, 22, ${alpha})`
    ctx.lineWidth = (p1.life / 20) * 8 + 2
    ctx.shadowColor = '#84cc16'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.moveTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawCombo() {
  if (combo.value >= 3 && comboTimer > 0) {
    ctx.save()
    ctx.textAlign = 'center'
    ctx.font = 'bold 28px monospace'
    ctx.shadowColor = '#84cc16'
    ctx.shadowBlur = 12
    ctx.fillStyle = '#84cc16'
    ctx.fillText(`${combo.value} COMBO!`, W / 2, 80)
    ctx.restore()
  }
}

/* ─── 输入 ─── */
function getCanvasPos(e) {
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  }
}

function onPointerDown(e) {
  unlock()
  isSlicing = true
  const pos = getCanvasPos(e)
  lastPointer = pos
  trail = [{ x: pos.x, y: pos.y, life: 20 }]
}
function onPointerMove(e) {
  if (!isSlicing) return
  const pos = getCanvasPos(e)
  if (lastPointer && Math.hypot(pos.x - lastPointer.x, pos.y - lastPointer.y) > 3) {
    trail.push({ x: pos.x, y: pos.y, life: 20 })
    if (trail.length > 20) trail.shift()
    lastPointer = pos
  }
}
function onPointerUp() {
  isSlicing = false
  lastPointer = null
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
    title="水果忍者"
    :ratio="480 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#84cc16"
    instructions="鼠标 / 手指滑动切割水果 · 空格 开始/暂停 · 避开炸弹"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
      <span v-if="combo >= 3" class="gs-chip gs-chip--combo is-on">连击 <b>{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>滑动切割抛出的水果得分，连续切割触发连击加分。漏掉 3 个水果或切到炸弹扣一条命，3 条命用尽结束。</p>
        <h3>特殊</h3>
        <ul>
          <li><span style="color:#fbbf24">★</span> 金色水果：+50 分，触发慢动作</li>
          <li><span style="color:#1f2937">●</span> 炸弹：切到扣一条命并清屏</li>
          <li>3 连击 +10 分，5 连击 +30 分</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>鼠标按住拖动 / 手指滑动切割</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🍉</div>
          <h2 class="gs-title">水果忍者</h2>
          <p class="gs-sub">滑动切水果 · 无尽挑战</p>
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
  cursor: crosshair;
  touch-action: none;
}
</style>
