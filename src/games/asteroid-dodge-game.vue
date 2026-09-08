<script setup>
/**
 * 躲避陨石 — Asteroid Dodge
 * 操控飞船左右移动，躲避从顶部落下的陨石，收集道具，存活越久分数越高。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:asteroid-dodge-game-best'
const W = 400
const H = 640
const SHIP_Y = H - 70
const SHIP_R = 14
const SHIP_W = 32
const SHIP_H = 36

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const status = ref('idle')
const newRecord = ref(false)
const shieldActive = ref(false)
const slowActive = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let ship = { x: W / 2 }
let asteroids = []
let powerups = []
let stars = []
let keys = { left: false, right: false }
let spawnTimer = 0
let powerupTimer = 0
let slowTimer = 0
let invulnTimer = 0
let elapsed = 0
let hitFlash = 0
let bombFlash = 0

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
  lives.value = 3
  newRecord.value = false
  shieldActive.value = false
  slowActive.value = false
  ship.x = W / 2
  asteroids = []
  powerups = []
  spawnTimer = 0
  powerupTimer = 300
  slowTimer = 0
  invulnTimer = 0
  elapsed = 0
  hitFlash = 0
  bombFlash = 0
  // 星空
  stars = []
  for (let i = 0; i < 80; i++) {
    stars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      speed: 0.3 + Math.random() * 1.2,
      size: Math.random() < 0.7 ? 1 : 2,
    })
  }
}

function spawnAsteroid() {
  const r = Math.random()
  let type, radius, vy
  if (r < 0.3) {
    type = 'large'
    radius = 26
    vy = 1.1 + Math.random() * 0.4
  } else if (r < 0.65) {
    type = 'medium'
    radius = 16
    vy = 1.8 + Math.random() * 0.6
  } else {
    type = 'small'
    radius = 9
    vy = 2.6 + Math.random() * 0.8
  }
  asteroids.push({
    x: radius + Math.random() * (W - radius * 2),
    y: -radius - 10,
    vx: (Math.random() - 0.5) * 0.8,
    vy,
    r: radius,
    type,
    split: false,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.05,
  })
}

function splitAsteroid(a) {
  const count = 2 + Math.floor(Math.random() * 2)
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5
    asteroids.push({
      x: a.x,
      y: a.y,
      vx: Math.cos(angle) * 1.5,
      vy: a.vy * 1.3,
      r: a.type === 'large' ? 14 : 8,
      type: a.type === 'large' ? 'medium' : 'small',
      split: true,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.08,
    })
  }
}

function spawnPowerup() {
  const types = ['shield', 'slow', 'bomb']
  const type = types[Math.floor(Math.random() * types.length)]
  powerups.push({
    x: 30 + Math.random() * (W - 60),
    y: -20,
    vy: 1.5,
    type,
    r: 14,
  })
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
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function hitShip() {
  if (invulnTimer > 0) return
  if (shieldActive.value) {
    shieldActive.value = false
    invulnTimer = 60
    hitFlash = 1
    play('block')
    return
  }
  lives.value--
  invulnTimer = 90
  hitFlash = 1
  play('hit')
  if (lives.value <= 0) {
    gameOver()
  }
}

function useBomb() {
  bombFlash = 1
  play('explode')
  // 清除所有陨石，每个给 5 分
  const count = asteroids.length
  score.value += count * 5
  asteroids = []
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
  elapsed += dt
  const timeScale = slowTimer > 0 ? 0.4 : 1

  // 飞船移动
  const moveSpeed = 5 * dt
  if (keys.left) ship.x -= moveSpeed
  if (keys.right) ship.x += moveSpeed
  ship.x = Math.max(SHIP_R, Math.min(W - SHIP_R, ship.x))

  // 星空滚动
  for (const s of stars) {
    s.y += s.speed * dt * timeScale
    if (s.y > H) {
      s.y = -2
      s.x = Math.random() * W
    }
  }

  // 生成陨石
  spawnTimer -= dt
  if (spawnTimer <= 0) {
    spawnAsteroid()
    const baseInterval = Math.max(28, 70 - elapsed * 0.03)
    spawnTimer = baseInterval + Math.random() * 20
  }

  // 生成道具
  powerupTimer -= dt
  if (powerupTimer <= 0) {
    spawnPowerup()
    powerupTimer = 400 + Math.random() * 400
  }

  // 陨石更新
  for (let i = asteroids.length - 1; i >= 0; i--) {
    const a = asteroids[i]
    a.x += a.vx * dt * timeScale
    a.y += a.vy * dt * timeScale
    a.rot += a.rotSpeed * dt
    // 边界反弹
    if (a.x - a.r < 0) {
      a.x = a.r
      a.vx = Math.abs(a.vx)
    }
    if (a.x + a.r > W) {
      a.x = W - a.r
      a.vx = -Math.abs(a.vx)
    }
    // 大陨石到达中部时分裂
    if (a.type === 'large' && !a.split && a.y > H * 0.4) {
      a.split = true
      if (Math.random() < 0.65) {
        splitAsteroid(a)
        asteroids.splice(i, 1)
        continue
      }
    }
    // 离开屏幕
    if (a.y - a.r > H) {
      asteroids.splice(i, 1)
      score.value += 2
      continue
    }
    // 碰撞检测
    const dx = a.x - ship.x
    const dy = a.y - SHIP_Y
    if (dx * dx + dy * dy < (a.r + SHIP_R - 4) * (a.r + SHIP_R - 4)) {
      asteroids.splice(i, 1)
      hitShip()
      if (status.value !== 'running') return
    }
  }

  // 道具更新
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i]
    p.y += p.vy * dt
    if (p.y > H + 20) {
      powerups.splice(i, 1)
      continue
    }
    const dx = p.x - ship.x
    const dy = p.y - SHIP_Y
    if (dx * dx + dy * dy < (p.r + SHIP_R) * (p.r + SHIP_R)) {
      powerups.splice(i, 1)
      if (p.type === 'shield') {
        shieldActive.value = true
        play('coin')
      } else if (p.type === 'slow') {
        slowTimer = 300 // 5秒
        slowActive.value = true
        play('score')
      } else if (p.type === 'bomb') {
        useBomb()
      }
    }
  }

  // 计时器
  if (slowTimer > 0) {
    slowTimer -= dt
    if (slowTimer <= 0) slowActive.value = false
  }
  if (invulnTimer > 0) invulnTimer -= dt
  if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - 0.04 * dt)
  if (bombFlash > 0) bombFlash = Math.max(0, bombFlash - 0.04 * dt)

  // 存活得分
  score.value += Math.floor(dt * 0.5)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a0a1e')
  bg.addColorStop(1, '#050510')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 星空
  for (const s of stars) {
    ctx.fillStyle = `rgba(255,255,255,${0.3 + s.speed * 0.3})`
    ctx.fillRect(s.x, s.y, s.size, s.size)
  }

  // 陨石
  for (const a of asteroids) drawAsteroid(a)

  // 道具
  for (const p of powerups) drawPowerup(p)

  // 飞船
  drawShip()

  // 慢动作滤镜
  if (slowActive.value) {
    ctx.save()
    ctx.fillStyle = 'rgba(99,102,241,0.08)'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }

  // 受击闪光
  if (hitFlash > 0) {
    ctx.save()
    ctx.globalAlpha = hitFlash * 0.3
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  // 炸弹闪光
  if (bombFlash > 0) {
    ctx.save()
    ctx.globalAlpha = bombFlash * 0.4
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
}

function drawAsteroid(a) {
  ctx.save()
  ctx.translate(a.x, a.y)
  ctx.rotate(a.rot)
  const color = a.type === 'large' ? '#6b7280' : a.type === 'medium' ? '#9ca3af' : '#d1d5db'
  ctx.shadowColor = '#6366f1'
  ctx.shadowBlur = 8
  ctx.fillStyle = color
  ctx.beginPath()
  const sides = 8
  for (let i = 0; i < sides; i++) {
    const angle = (Math.PI * 2 * i) / sides
    const rr = a.r * (0.8 + Math.sin(i * 3.7) * 0.2)
    const px = Math.cos(angle) * rr
    const py = Math.sin(angle) * rr
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  // 陨石坑
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  ctx.beginPath()
  ctx.arc(-a.r * 0.2, -a.r * 0.1, a.r * 0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(a.r * 0.25, a.r * 0.2, a.r * 0.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawPowerup(p) {
  ctx.save()
  ctx.translate(p.x, p.y)
  const emoji = p.type === 'shield' ? '🛡️' : p.type === 'slow' ? '⏱️' : '💣'
  ctx.shadowColor = '#6366f1'
  ctx.shadowBlur = 12
  ctx.font = '24px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(emoji, 0, 0)
  ctx.restore()
}

function drawShip() {
  ctx.save()
  ctx.translate(ship.x, SHIP_Y)
  // 无敌闪烁
  if (invulnTimer > 0 && Math.floor(invulnTimer / 5) % 2 === 0) {
    ctx.globalAlpha = 0.4
  }
  ctx.shadowColor = '#6366f1'
  ctx.shadowBlur = 16
  // 飞船主体
  ctx.fillStyle = '#e0e7ff'
  ctx.beginPath()
  ctx.moveTo(0, -SHIP_H / 2)
  ctx.lineTo(SHIP_W / 2, SHIP_H / 2)
  ctx.lineTo(SHIP_W / 4, SHIP_H / 3)
  ctx.lineTo(-SHIP_W / 4, SHIP_H / 3)
  ctx.lineTo(-SHIP_W / 2, SHIP_H / 2)
  ctx.closePath()
  ctx.fill()
  // 驾驶舱
  ctx.fillStyle = '#6366f1'
  ctx.beginPath()
  ctx.arc(0, -2, 5, 0, Math.PI * 2)
  ctx.fill()
  // 尾焰
  const flame = 6 + Math.random() * 6
  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.moveTo(-6, SHIP_H / 3)
  ctx.lineTo(0, SHIP_H / 3 + flame)
  ctx.lineTo(6, SHIP_H / 3)
  ctx.closePath()
  ctx.fill()
  // 护盾
  if (shieldActive.value) {
    ctx.strokeStyle = 'rgba(99,102,241,0.7)'
    ctx.lineWidth = 2
    ctx.shadowColor = '#6366f1'
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.arc(0, 0, SHIP_R + 8, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

function onPointer(e) {
  unlock()
  if (status.value === 'idle' || status.value === 'over') {
    start()
    return
  }
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  ship.x = Math.max(SHIP_R, Math.min(W - SHIP_R, x))
}

function onKey(down, e) {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = down
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = down
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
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
    title="躲避陨石"
    :ratio="400 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#6366f1"
    instructions="← → 或鼠标/触摸移动飞船 · 躲避陨石 · 收集道具 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
      <span v-if="shieldActive" class="gs-chip">🛡️ 护盾</span>
      <span v-if="slowActive" class="gs-chip">⏱️ 慢动作</span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointermove="onPointer"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>操控飞船在陨石雨中穿梭，存活越久分数越高。大陨石到达屏幕中部可能分裂成多个小陨石。共 3 条命。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> 或 <kbd>A</kbd><kbd>D</kbd> 移动飞船</li>
          <li>鼠标 / 手指拖动也可控制</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>道具</h3>
        <ul>
          <li>🛡️ 护盾 — 抵挡一次撞击</li>
          <li>⏱️ 慢动作 — 5 秒内陨石减速</li>
          <li>💣 清屏炸弹 — 清除所有陨石并加分</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🚀</div>
          <h2 class="gs-title">躲避陨石</h2>
          <p class="gs-sub">Asteroid Dodge · 在陨石雨中存活</p>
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
  cursor: pointer;
}
</style>
