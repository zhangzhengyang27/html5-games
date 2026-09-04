<template>
  <GameShell
    title="泡泡风暴"
    :ratio="1.35"
    :show-restart="true"
    :show-pause="state === 'running' || state === 'paused'"
    :paused="state === 'paused'"
    accent="#38bdf8"
    instructions="点击彩色泡泡爆破得分 · 别点红色炸弹 · 泡泡堆到顶会丢命"
    @restart="reset"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip"
        >分数 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--combo" :class="{ 'is-on': combo > 1 }"
        >连击 <b>×{{ combo > 1 ? combo : 1 }}</b></span
      >
      <span class="gs-chip"
        >等级 <b>{{ level }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '❤'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>泡泡不断落下并堆积，点掉它们保持空间。堆到危险线（顶部）会失去一条命，共 3 条命。</p>
        <h3>计分</h3>
        <ul>
          <li>普通泡泡 +10，快速连点触发连击加成</li>
          <li>金色泡泡 +50</li>
          <li>红色炸弹：千万别点，误点 -1 命并引爆周围</li>
        </ul>
        <h3>节奏</h3>
        <p>每爆破 15 个升一级，落得更快。</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="state === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🫧</div>
          <h2 class="gs-title">泡泡风暴</h2>
          <p class="gs-sub">物理弹球 · 点击爆破</p>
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
import { ref, watch, onBeforeUnmount } from 'vue'
import { useCanvasStage } from '@/composables/useCanvas'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:shot-ball-physics-best'
const MAX_BALLS = 46
const GRAVITY = 900
const REST = 0.72

const { canvasRef, ctxRef, size, startLoop, registerTargetEvent } = useCanvasStage({
  pauseWhenHidden: true,
})

const state = ref('idle') // idle | running | paused | over
const score = ref(0)
const lives = ref(3)
const level = ref(1)
const combo = ref(0)
const best = ref(readBest())
const newRecord = ref(false)

let balls = []
let particles = []
let spawnAcc = 0
let popped = 0
let lastCombo = 0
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

function radius() {
  return Math.max(12, Math.min(size.width, size.height) / 16)
}
function spawnInterval() {
  return Math.max(360, 950 - (level.value - 1) * 60)
}
const rand = (a, b) => Math.random() * (b - a) + a

function spawnBall() {
  const r = radius()
  const roll = Math.random()
  const type = roll < 0.08 ? 'bomb' : roll < 0.16 ? 'gold' : 'normal'
  const hue = Math.floor(rand(0, 360))
  balls.push({
    x: rand(r, size.width - r),
    y: -r,
    vx: rand(-40, 40),
    vy: rand(20, 80),
    r,
    type,
    hue,
    born: performance.now(),
  })
}

function reset() {
  balls = []
  particles = []
  score.value = 0
  lives.value = 3
  level.value = 1
  combo.value = 0
  popped = 0
  spawnAcc = spawnInterval()
  newRecord.value = false
  state.value = 'running'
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
  }
}
function togglePause() {
  if (state.value === 'running') state.value = 'paused'
  else if (state.value === 'paused') resume()
}

function endGame() {
  state.value = 'over'
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function loseLife() {
  lives.value -= 1
  play('explode')
  if (lives.value <= 0) endGame()
}

function burst(x, y, hue, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2)
    const s = rand(60, 320)
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: rand(0.4, 0.8),
      age: 0,
      hue,
    })
  }
}

function popBall(idx) {
  const b = balls[idx]
  balls.splice(idx, 1)
  if (b.type === 'bomb') {
    // 误点炸弹：引爆周围并扣命
    burst(b.x, b.y, 0, 26)
    balls = balls.filter((o) => {
      if (Math.hypot(o.x - b.x, o.y - b.y) < b.r * 4) {
        burst(o.x, o.y, o.hue, 6)
        return false
      }
      return true
    })
    combo.value = 0
    loseLife()
    return
  }
  popped += 1
  const now = performance.now()
  combo.value = now - lastCombo < 700 ? combo.value + 1 : 1
  lastCombo = now
  const base = b.type === 'gold' ? 50 : 10
  score.value += base * Math.max(1, combo.value)
  burst(b.x, b.y, b.hue, b.type === 'gold' ? 20 : 12)
  play(b.type === 'gold' ? 'coin' : 'pop')
  // 冲击波推挤邻近球
  for (const o of balls) {
    const dx = o.x - b.x
    const dy = o.y - b.y
    const d = Math.hypot(dx, dy) || 1
    if (d < b.r * 3) {
      o.vx += (dx / d) * 160
      o.vy += (dy / d) * 160
    }
  }
  if (popped % 15 === 0) level.value += 1
}

function onPointer(e) {
  if (state.value !== 'running') return
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const x = (e.clientX - rect.left) * (size.width / rect.width)
  const y = (e.clientY - rect.top) * (size.height / rect.height)
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]
    if (Math.hypot(b.x - x, b.y - y) <= b.r + 4) {
      popBall(i)
      return
    }
  }
  play('click')
}

function collide() {
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i]
      const b = balls[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 0.01
      const min = a.r + b.r
      if (d >= min) continue
      const nx = dx / d
      const ny = dy / d
      const overlap = (min - d) / 2
      a.x -= nx * overlap
      a.y -= ny * overlap
      b.x += nx * overlap
      b.y += ny * overlap
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
      if (rel < 0) {
        const imp = (-(1 + REST) * rel) / 2
        a.vx -= imp * nx
        a.vy -= imp * ny
        b.vx += imp * nx
        b.vy += imp * ny
      }
    }
  }
}

function physics(dt) {
  const r = radius()
  for (const b of balls) {
    b.vy += GRAVITY * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.x < b.r) {
      b.x = b.r
      b.vx = -b.vx * REST
    } else if (b.x > size.width - b.r) {
      b.x = size.width - b.r
      b.vx = -b.vx * REST
    }
    if (b.y > size.height - b.r) {
      b.y = size.height - b.r
      b.vy = -b.vy * REST
      b.vx *= 0.98
    }
    b.r += (r - b.r) * 0.2 // 平滑跟随尺寸变化
  }
  collide()
  collide()

  // 危险线：有球堆到顶部附近且静止 → 溢出扣命
  const danger = r * 1.6
  const piled = balls.filter((b) => b.y < danger && Math.abs(b.vy) < 40).length
  if (balls.length >= MAX_BALLS || piled >= 3) {
    balls.splice(0, Math.max(8, Math.floor(balls.length * 0.3)))
    combo.value = 0
    loseLife()
  }
}

function updateParticles(dt) {
  for (const p of particles) {
    p.age += dt
    p.vy += GRAVITY * 0.4 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
  }
  particles = particles.filter((p) => p.age < p.life)
}

function draw() {
  const ctx = ctxRef.value
  if (!ctx) return
  const W = size.width
  const H = size.height
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a1626')
  bg.addColorStop(1, '#050a14')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 危险线
  const r = radius()
  ctx.strokeStyle = 'rgba(248,113,113,0.35)'
  ctx.setLineDash([8, 8])
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, r * 1.6)
  ctx.lineTo(W, r * 1.6)
  ctx.stroke()
  ctx.setLineDash([])

  for (const b of balls) {
    ctx.save()
    let fill
    if (b.type === 'bomb') {
      fill = '#1f2937'
      ctx.shadowColor = 'rgba(248,113,113,0.9)'
      ctx.shadowBlur = 16
    } else if (b.type === 'gold') {
      fill = '#fbbf24'
      ctx.shadowColor = 'rgba(251,191,36,0.9)'
      ctx.shadowBlur = 18
    } else {
      fill = `hsl(${b.hue}, 72%, 60%)`
      ctx.shadowColor = `hsl(${b.hue}, 72%, 60%)`
      ctx.shadowBlur = 10
    }
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r - 1, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.beginPath()
    ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.32, b.r * 0.26, 0, Math.PI * 2)
    ctx.fill()

    if (b.type === 'bomb') {
      ctx.fillStyle = '#f87171'
      ctx.font = `bold ${Math.floor(b.r)}px system-ui`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('✕', b.x, b.y + 1)
    }
  }

  for (const p of particles) {
    const a = 1 - p.age / p.life
    ctx.fillStyle = `hsla(${p.hue}, 85%, 62%, ${a})`
    ctx.beginPath()
    ctx.arc(p.x, p.y, 3 * a + 1, 0, Math.PI * 2)
    ctx.fill()
  }
}

function loop(ts) {
  const dt = last ? Math.min((ts - last) / 1000, 0.05) : 0
  last = ts
  if (state.value === 'running') {
    spawnAcc += dt * 1000
    while (spawnAcc >= spawnInterval()) {
      spawnAcc -= spawnInterval()
      spawnBall()
    }
    physics(dt)
    updateParticles(dt)
  }
  draw()
}

registerTargetEvent(window, 'keydown', (e) => {
  if (e.key === ' ') {
    e.preventDefault()
    if (state.value === 'idle') start()
    else if (state.value === 'over') reset()
    else togglePause()
  }
})

startLoop(loop)

watch(muted, (m) => {
  if (!m) unlock()
})

onBeforeUnmount(() => {
  /* useCanvasStage 负责清理循环与事件 */
})
</script>

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: pointer;
}
</style>
