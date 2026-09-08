<script setup>
/**
 * 打鸭子 — 第一人称射击画廊
 * 鸭子从屏幕边缘以直线/波浪/Z字轨迹飞入，3发子弹轮换，回合制命中率晋级，难度递增。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:duck-hunt-game-best'
const W = 540
const H = 360
const MAX_AMMO = 3
const RELOAD_TIME = 80 // frames at 60fps

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const ammo = ref(MAX_AMMO)
const round = ref(1)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let ducks = []
let particles = []
let crosshair = { x: W / 2, y: H / 2, recoil: 0, flash: 0 }
let reloadTimer = 0
let combo = 0
let roundState = { total: 0, hits: 0, spawned: 0, spawnTimer: 0, ending: false, endTimer: 0 }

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

function roundConfig(r) {
  return {
    total: 4 + r,
    maxSimul: Math.min(1 + Math.floor(r / 2), 4),
    speedMin: 1.2 + r * 0.15,
    speedMax: 2.2 + r * 0.2,
    spawnMin: Math.max(30, 70 - r * 5),
    spawnMax: Math.max(60, 110 - r * 5),
  }
}

function spawnDuck() {
  const cfg = roundConfig(round.value)
  const fromLeft = Math.random() < 0.5
  const types = ['straight', 'wave', 'zigzag']
  const type = types[Math.floor(Math.random() * types.length)]
  const speed = cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin)
  const y = 50 + Math.random() * (H - 140)
  ducks.push({
    x: fromLeft ? -40 : W + 40,
    y,
    vx: fromLeft ? speed : -speed,
    vy: (Math.random() - 0.5) * 0.8,
    type,
    t: 0,
    phase: Math.random() * Math.PI * 2,
    alive: true,
    hit: false,
    fallVy: 0,
    size: 1 + Math.random() * 0.2,
  })
}

function fullReset() {
  score.value = 0
  round.value = 1
  ammo.value = MAX_AMMO
  newRecord.value = false
  ducks = []
  particles = []
  combo = 0
  reloadTimer = 0
  crosshair = { x: W / 2, y: H / 2, recoil: 0, flash: 0 }
  roundState = { total: roundConfig(1).total, hits: 0, spawned: 0, spawnTimer: 30, ending: false, endTimer: 0 }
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

function shoot() {
  if (status.value !== 'running') return
  if (ammo.value <= 0) {
    play('error')
    return
  }
  ammo.value--
  crosshair.recoil = 1
  crosshair.flash = 1
  play('shoot')

  let hitDuck = null
  let hitDist = 35
  for (const d of ducks) {
    if (!d.alive) continue
    const dist = Math.hypot(crosshair.x - d.x, crosshair.y - d.y)
    if (dist < hitDist) {
      hitDist = dist
      hitDuck = d
    }
  }

  if (hitDuck) {
    hitDuck.alive = false
    hitDuck.hit = true
    hitDuck.fallVy = -3
    combo++
    const mult = Math.min(1 + combo * 0.1, 3)
    score.value += Math.round(100 * mult)
    roundState.hits++
    play('score')
    for (let i = 0; i < 8; i++) {
      particles.push({
        x: hitDuck.x,
        y: hitDuck.y,
        vx: (Math.random() - 0.5) * 5,
        vy: (Math.random() - 0.5) * 5 - 2,
        life: 30,
        color: '#60a5fa',
      })
    }
  } else {
    combo = 0
    play('pop')
  }

  if (ammo.value <= 0) {
    reloadTimer = RELOAD_TIME
  }
}

function update(dt) {
  if (crosshair.recoil > 0) crosshair.recoil = Math.max(0, crosshair.recoil - 0.12 * dt)
  if (crosshair.flash > 0) crosshair.flash = Math.max(0, crosshair.flash - 0.15 * dt)

  if (reloadTimer > 0) {
    reloadTimer -= dt
    if (reloadTimer <= 0) {
      ammo.value = MAX_AMMO
      play('select')
    }
  }

  const cfg = roundConfig(round.value)

  if (!roundState.ending) {
    if (roundState.spawned < roundState.total) {
      roundState.spawnTimer -= dt
      const activeCount = ducks.filter((d) => d.alive).length
      if (roundState.spawnTimer <= 0 && activeCount < cfg.maxSimul) {
        spawnDuck()
        roundState.spawned++
        roundState.spawnTimer = cfg.spawnMin + Math.random() * (cfg.spawnMax - cfg.spawnMin)
      }
    }
    if (roundState.spawned >= roundState.total && ducks.filter((d) => d.alive).length === 0) {
      roundState.ending = true
      roundState.endTimer = 40
    }
  } else {
    roundState.endTimer -= dt
    if (roundState.endTimer <= 0) {
      const rate = roundState.hits / roundState.total
      if (rate >= 0.6) {
        round.value++
        play('coin')
        roundState = { total: roundConfig(round.value).total, hits: 0, spawned: 0, spawnTimer: 30, ending: false, endTimer: 0 }
      } else {
        finish(false)
        return
      }
    }
  }

  for (const d of ducks) {
    d.t += dt
    if (d.hit) {
      d.fallVy += 0.4 * dt
      d.y += d.fallVy * dt
      d.x += d.vx * 0.3 * dt
      continue
    }
    if (!d.alive) continue
    if (d.type === 'wave') {
      d.y += (d.vy + Math.sin(d.t * 0.08 + d.phase) * 1.5) * dt
    } else if (d.type === 'zigzag') {
      if (Math.floor(d.t / 40) % 2 === 0) d.y += 1.2 * dt
      else d.y -= 1.2 * dt
    } else {
      d.y += d.vy * dt
    }
    d.x += d.vx * dt
    d.y = Math.max(30, Math.min(H - 80, d.y))
    if (d.x < -60 || d.x > W + 60) {
      d.alive = false
    }
  }
  ducks = ducks.filter((d) => d.y < H + 60 && (d.alive || d.hit))

  for (const p of particles) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 0.2 * dt
    p.life -= dt
  }
  particles = particles.filter((p) => p.life > 0)
}

function drawDuck(d) {
  ctx.save()
  ctx.translate(d.x, d.y)
  const dir = d.vx >= 0 ? 1 : -1
  ctx.scale(dir * d.size, d.size)
  if (d.hit) ctx.rotate(d.t * 0.2)

  const flap = Math.sin(d.t * 0.3) * 0.4
  ctx.fillStyle = '#4ade80'
  ctx.beginPath()
  ctx.ellipse(0, 0, 16, 11, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#22c55e'
  ctx.beginPath()
  ctx.moveTo(-4, -2)
  ctx.lineTo(-14, -10 - flap * 8)
  ctx.lineTo(-8, 2)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#4ade80'
  ctx.beginPath()
  ctx.arc(13, -6, 7, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#f97316'
  ctx.beginPath()
  ctx.moveTo(19, -6)
  ctx.lineTo(26, -4)
  ctx.lineTo(19, -2)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.arc(15, -8, 1.5, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#0c1929')
  sky.addColorStop(0.6, '#163a5f')
  sky.addColorStop(1, '#1a4a3a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  for (let i = 0; i < 12; i++) {
    const sx = ((i * 97 + Date.now() / 80) % (W + 120)) - 60
    ctx.beginPath()
    ctx.ellipse(sx, 40 + (i % 4) * 35, 30, 10, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.fillStyle = '#14532d'
  ctx.beginPath()
  ctx.moveTo(0, H - 50)
  for (let x = 0; x <= W; x += 30) {
    ctx.lineTo(x, H - 50 - Math.sin(x * 0.05) * 12)
  }
  ctx.lineTo(W, H)
  ctx.lineTo(0, H)
  ctx.closePath()
  ctx.fill()

  for (const d of ducks) drawDuck(d)

  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = p.life / 30
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const cx = crosshair.x
  const cy = crosshair.y
  const r = 14 + crosshair.recoil * 12
  ctx.save()
  ctx.strokeStyle = crosshair.flash > 0 ? '#fff' : '#60a5fa'
  ctx.lineWidth = 2
  ctx.shadowColor = '#60a5fa'
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - r - 6, cy)
  ctx.lineTo(cx - r + 2, cy)
  ctx.moveTo(cx + r - 2, cy)
  ctx.lineTo(cx + r + 6, cy)
  ctx.moveTo(cx, cy - r - 6)
  ctx.lineTo(cx, cy - r + 2)
  ctx.moveTo(cx, cy + r - 2)
  ctx.lineTo(cx, cy + r + 6)
  ctx.stroke()
  if (crosshair.flash > 0) {
    ctx.globalAlpha = crosshair.flash
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(cx, cy, 6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  if (reloadTimer > 0) {
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(W / 2 - 50, H - 35, 100, 20)
    ctx.fillStyle = '#60a5fa'
    const prog = 1 - reloadTimer / RELOAD_TIME
    ctx.fillRect(W / 2 - 48, H - 33, 96 * prog, 16)
    ctx.fillStyle = '#fff'
    ctx.font = '11px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('换弹中...', W / 2, H - 21)
    ctx.restore()
  }

  if (roundState.ending) {
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(0, H / 2 - 30, W, 60)
    ctx.fillStyle = '#60a5fa'
    ctx.font = 'bold 20px sans-serif'
    ctx.textAlign = 'center'
    const rate = Math.round((roundState.hits / roundState.total) * 100)
    ctx.fillText(`回合 ${round.value} 结束 · 命中率 ${rate}%`, W / 2, H / 2 + 7)
    ctx.restore()
  }
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function onPointerMove(e) {
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  crosshair.x = ((e.clientX - rect.left) / rect.width) * W
  crosshair.y = ((e.clientY - rect.top) / rect.height) * H
}

function onPointerDown(e) {
  unlock()
  onPointerMove(e)
  shoot()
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
    title="打鸭子"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#60a5fa"
    instructions="鼠标/手指移动准星 · 点击射击 · 每轮3发子弹自动换弹 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">子弹 <b>{{ '●'.repeat(ammo) }}{{ '○'.repeat(MAX_AMMO - ammo) }}</b></span>
      <span class="gs-chip">回合 <b>{{ round }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointermove="onPointerMove"
      @pointerdown="onPointerDown"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>射击飞入屏幕的鸭子，每回合命中率达到 60% 即可晋级下一轮，难度逐轮递增。</p>
        <h3>规则</h3>
        <ul>
          <li>每轮 3 发子弹，打完自动换弹</li>
          <li>击中 +100 分，连击有倍率加成（最高 3×）</li>
          <li>鸭子有直线、波浪、Z字三种飞行轨迹</li>
          <li>命中率不足 60% 游戏结束</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>移动鼠标 / 手指控制准星</li>
          <li>点击 / 触摸射击</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🦆</div>
          <h2 class="gs-title">打鸭子</h2>
          <p class="gs-sub">射击画廊 · 回合制难度递增</p>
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
  cursor: none;
  touch-action: none;
}
</style>
