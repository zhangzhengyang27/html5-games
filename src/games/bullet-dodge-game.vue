<script setup>
/**
 * 撑过20秒 — 弹幕闪避生存
 * 4 阶段弹幕模式递进，躲避所有子弹撑过 20 秒即获胜，记录最佳生存时间。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:bullet-dodge-game-best'
const W = 480
const H = 640
const GAME_DURATION = 20 // 秒

const BULLET_COLORS = ['#a855f7', '#ec4899', '#f97316', '#06b6d4', '#84cc16']
const BULLET_SHAPES = ['circle', 'diamond', 'star']

const canvasRef = ref(null)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const survivalTime = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

let player = null
let bullets = [] // 对象池：活跃子弹
let bulletPool = [] // 空闲子弹
let particles = []
let gameTime = 0 // 秒
let spawnTimers = { ring: 0, homing: 0, fan: 0, scatter: 0 }
let keys = { up: false, down: false, left: false, right: false }
let mousePos = null
let useMouse = false

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v.toFixed(2))) } catch { /* ignore */ }
}

function fullReset() {
  gameTime = 0
  survivalTime.value = 0
  newRecord.value = false
  bullets = []
  particles = []
  spawnTimers = { ring: 1.0, homing: 0, fan: 0, scatter: 0 }
  player = {
    x: W / 2,
    y: H - 80,
    r: 10, // 显示半径
    hitR: 4, // 判定半径
    speed: 4,
  }
  mousePos = null
  useMouse = false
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
  const t = win ? GAME_DURATION : gameTime
  survivalTime.value = t
  if (t > best.value) {
    best.value = t
    newRecord.value = true
    writeBest(t)
  }
  play(win ? 'win' : 'gameover')
}

/* ─── 子弹对象池 ─── */
function getBullet() {
  if (bulletPool.length > 0) return bulletPool.pop()
  return { x: 0, y: 0, vx: 0, vy: 0, r: 6, color: '#fff', shape: 'circle', alive: false, homing: false, angle: 0 }
}
function releaseBullet(b) {
  b.alive = false
  bulletPool.push(b)
}

function spawnBullet(x, y, vx, vy, color, shape, r = 6, homing = false) {
  const b = getBullet()
  b.x = x
  b.y = y
  b.vx = vx
  b.vy = vy
  b.r = r
  b.color = color
  b.shape = shape
  b.alive = true
  b.homing = homing
  b.angle = Math.atan2(vy, vx)
  bullets.push(b)
}

/* ─── 弹幕模式 ─── */
function spawnRing() {
  const cx = W / 2
  const cy = H / 2 - 50
  const count = 18 + Math.floor(gameTime / 5) * 4
  const speed = 2.2 + gameTime * 0.05
  const offset = Math.random() * Math.PI * 2
  const color = BULLET_COLORS[Math.floor(Math.random() * BULLET_COLORS.length)]
  const shape = BULLET_SHAPES[Math.floor(Math.random() * BULLET_SHAPES.length)]
  for (let i = 0; i < count; i++) {
    const angle = offset + (i / count) * Math.PI * 2
    spawnBullet(cx, cy, Math.cos(angle) * speed, Math.sin(angle) * speed, color, shape)
  }
  play('shoot')
}

function spawnHoming() {
  // 从边缘发射追踪弹
  const side = Math.floor(Math.random() * 4)
  let x, y
  switch (side) {
    case 0: x = Math.random() * W; y = -10; break
    case 1: x = W + 10; y = Math.random() * H; break
    case 2: x = Math.random() * W; y = H + 10; break
    default: x = -10; y = Math.random() * H; break
  }
  const angle = Math.atan2(player.y - y, player.x - x)
  const speed = 1.5 + gameTime * 0.03
  spawnBullet(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, '#ec4899', 'diamond', 7, true)
}

function spawnFan() {
  // 从四角发射扇形
  const corners = [
    { x: 0, y: 0, baseAngle: Math.PI / 4 },
    { x: W, y: 0, baseAngle: Math.PI * 3 / 4 },
    { x: 0, y: H, baseAngle: -Math.PI / 4 },
    { x: W, y: H, baseAngle: -Math.PI * 3 / 4 },
  ]
  const corner = corners[Math.floor(Math.random() * corners.length)]
  const count = 7
  const spread = Math.PI / 4
  const speed = 2.8 + gameTime * 0.04
  const color = BULLET_COLORS[Math.floor(Math.random() * BULLET_COLORS.length)]
  for (let i = 0; i < count; i++) {
    const angle = corner.baseAngle - spread / 2 + (i / (count - 1)) * spread
    spawnBullet(corner.x, corner.y, Math.cos(angle) * speed, Math.sin(angle) * speed, color, 'star', 6)
  }
  play('shoot')
}

function spawnScatter() {
  // 随机散射
  const count = 3 + Math.floor(Math.random() * 3)
  for (let i = 0; i < count; i++) {
    const x = Math.random() * W
    const y = -10
    const angle = Math.PI / 2 + (Math.random() - 0.5) * Math.PI / 3
    const speed = 2 + Math.random() * 1.5
    const color = BULLET_COLORS[Math.floor(Math.random() * BULLET_COLORS.length)]
    const shape = BULLET_SHAPES[Math.floor(Math.random() * BULLET_SHAPES.length)]
    spawnBullet(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, color, shape, 5)
  }
}

/* ─── 更新 ─── */
function update(dt) {
  const dtSec = dt / 60
  gameTime += dtSec
  survivalTime.value = gameTime

  // 检查胜利
  if (gameTime >= GAME_DURATION) {
    finish(true)
    return
  }

  // 玩家移动
  updatePlayer(dt)

  // 生成弹幕
  const phase = Math.floor(gameTime / 5)
  const densityMult = 1 + gameTime * 0.03

  // Phase 1+: 环形
  if (phase >= 0) {
    spawnTimers.ring -= dtSec
    if (spawnTimers.ring <= 0) {
      spawnRing()
      spawnTimers.ring = (1.8 - gameTime * 0.02) / densityMult
    }
  }
  // Phase 2+: 追踪弹
  if (phase >= 1) {
    spawnTimers.homing -= dtSec
    if (spawnTimers.homing <= 0) {
      spawnHoming()
      spawnTimers.homing = 1.2 / densityMult
    }
  }
  // Phase 3+: 扇形 + 散射
  if (phase >= 2) {
    spawnTimers.fan -= dtSec
    if (spawnTimers.fan <= 0) {
      spawnFan()
      spawnTimers.fan = 1.5 / densityMult
    }
    spawnTimers.scatter -= dtSec
    if (spawnTimers.scatter <= 0) {
      spawnScatter()
      spawnTimers.scatter = 0.8 / densityMult
    }
  }
  // Phase 4: 全部混合 + 额外密度
  if (phase >= 3) {
    if (Math.random() < 0.02 * dt) spawnHoming()
    if (Math.random() < 0.015 * dt) spawnScatter()
  }

  // 更新子弹
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]
    if (!b.alive) continue

    // 追踪弹
    if (b.homing) {
      const dx = player.x - b.x
      const dy = player.y - b.y
      const dist = Math.hypot(dx, dy)
      if (dist > 0) {
        const targetAngle = Math.atan2(dy, dx)
        const currentAngle = Math.atan2(b.vy, b.vx)
        let diff = targetAngle - currentAngle
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        const turnRate = 0.03 * dt
        const newAngle = currentAngle + Math.max(-turnRate, Math.min(turnRate, diff))
        const speed = Math.hypot(b.vx, b.vy)
        b.vx = Math.cos(newAngle) * speed
        b.vy = Math.sin(newAngle) * speed
        b.angle = newAngle
      }
    }

    b.x += b.vx * dt
    b.y += b.vy * dt

    // 出界回收
    if (b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H + 30) {
      bullets.splice(i, 1)
      releaseBullet(b)
      continue
    }

    // 碰撞检测
    const dist = Math.hypot(b.x - player.x, b.y - player.y)
    if (dist < b.r + player.hitR) {
      // 玩家被击中
      spawnDeathParticles()
      play('hit')
      finish(false)
      return
    }
  }

  // 粒子
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
    if (p.life <= 0) particles.splice(i, 1)
  }
}

function updatePlayer(dt) {
  // 键盘优先
  let dx = 0, dy = 0
  if (keys.up) dy -= 1
  if (keys.down) dy += 1
  if (keys.left) dx -= 1
  if (keys.right) dx += 1

  if (dx !== 0 || dy !== 0) {
    useMouse = false
    if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707 }
    player.x += dx * player.speed * dt
    player.y += dy * player.speed * dt
  } else if (useMouse && mousePos) {
    // 鼠标跟随
    const dx = mousePos.x - player.x
    const dy = mousePos.y - player.y
    const dist = Math.hypot(dx, dy)
    if (dist > 2) {
      const speed = Math.min(dist, player.speed * 1.5 * dt)
      player.x += (dx / dist) * speed
      player.y += (dy / dist) * speed
    }
  }

  // 边界
  player.x = Math.max(player.r, Math.min(W - player.r, player.x))
  player.y = Math.max(player.r, Math.min(H - player.r, player.y))
}

function spawnDeathParticles() {
  for (let i = 0; i < 20; i++) {
    const angle = Math.random() * Math.PI * 2
    const speed = 2 + Math.random() * 5
    particles.push({
      x: player.x, y: player.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: 3 + Math.random() * 4,
      color: '#a855f7',
      life: 30 + Math.random() * 20,
    })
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

  // 背景：随时间从蓝紫渐变到红
  const progress = Math.min(gameTime / GAME_DURATION, 1)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  const r1 = Math.floor(11 + progress * 30)
  const g1 = Math.floor(16 - progress * 5)
  const b1 = Math.floor(32 - progress * 10)
  bg.addColorStop(0, `rgb(${r1}, ${g1}, ${b1})`)
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 紧张感：剩余时间少的时候红色脉冲
  if (progress > 0.7) {
    const pulse = Math.sin(Date.now() / 100) * 0.5 + 0.5
    ctx.fillStyle = `rgba(239, 68, 68, ${(progress - 0.7) * pulse * 0.15})`
    ctx.fillRect(0, 0, W, H)
  }

  drawBullets()
  drawPlayer()
  drawParticles()
  drawHUD()
}

function drawBullets() {
  for (const b of bullets) {
    if (!b.alive) continue
    ctx.save()
    ctx.translate(b.x, b.y)
    ctx.shadowColor = b.color
    ctx.shadowBlur = 12
    ctx.fillStyle = b.color

    if (b.shape === 'circle') {
      ctx.beginPath()
      ctx.arc(0, 0, b.r, 0, Math.PI * 2)
      ctx.fill()
      // 内核
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.beginPath()
      ctx.arc(0, 0, b.r * 0.4, 0, Math.PI * 2)
      ctx.fill()
    } else if (b.shape === 'diamond') {
      ctx.rotate(b.angle)
      ctx.beginPath()
      ctx.moveTo(0, -b.r)
      ctx.lineTo(b.r * 0.7, 0)
      ctx.lineTo(0, b.r)
      ctx.lineTo(-b.r * 0.7, 0)
      ctx.closePath()
      ctx.fill()
    } else if (b.shape === 'star') {
      ctx.beginPath()
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2 - Math.PI / 2
        const outerX = Math.cos(angle) * b.r
        const outerY = Math.sin(angle) * b.r
        const innerAngle = angle + Math.PI / 5
        const innerX = Math.cos(innerAngle) * b.r * 0.45
        const innerY = Math.sin(innerAngle) * b.r * 0.45
        if (i === 0) ctx.moveTo(outerX, outerY)
        else ctx.lineTo(outerX, outerY)
        ctx.lineTo(innerX, innerY)
      }
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }
}

function drawPlayer() {
  if (!player) return
  ctx.save()
  ctx.translate(player.x, player.y)

  // 外圈（显示）
  ctx.shadowColor = '#a855f7'
  ctx.shadowBlur = 15
  ctx.fillStyle = '#a855f7'
  ctx.beginPath()
  ctx.arc(0, 0, player.r, 0, Math.PI * 2)
  ctx.fill()

  // 内圈
  ctx.fillStyle = '#c084fc'
  ctx.beginPath()
  ctx.arc(0, 0, player.r * 0.6, 0, Math.PI * 2)
  ctx.fill()

  // 判定点（小白点）
  ctx.shadowBlur = 0
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(0, 0, player.hitR, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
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

function drawHUD() {
  // 大倒计时
  const remaining = Math.max(0, GAME_DURATION - gameTime)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // 阶段指示
  const phase = Math.floor(gameTime / 5)
  const phaseNames = ['环形弹幕', '追踪弹', '扇形+散射', '全模式混合']
  ctx.font = '14px monospace'
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillText(phaseNames[Math.min(phase, 3)], W / 2, 30)

  // 倒计时数字
  const fontSize = remaining < 5 ? 72 : 56
  ctx.font = `bold ${fontSize}px monospace`
  if (remaining < 5) {
    const pulse = Math.sin(Date.now() / 80) * 0.3 + 0.7
    ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`
    ctx.shadowColor = '#ef4444'
  } else {
    ctx.fillStyle = '#a855f7'
    ctx.shadowColor = '#a855f7'
  }
  ctx.shadowBlur = 20
  ctx.fillText(remaining.toFixed(1), W / 2, 75)

  // 进度条
  ctx.shadowBlur = 0
  const barW = W - 80
  const barH = 6
  const barX = 40
  const barY = 110
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fillRect(barX, barY, barW, barH)
  ctx.fillStyle = '#a855f7'
  ctx.fillRect(barX, barY, barW * (gameTime / GAME_DURATION), barH)

  ctx.restore()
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

function onPointerMove(e) {
  unlock()
  mousePos = getCanvasPos(e)
  useMouse = true
}
function onPointerDown(e) {
  unlock()
  mousePos = getCanvasPos(e)
  useMouse = true
}

function onKeyDown(e) {
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); keys.up = true }
  else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); keys.down = true }
  else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); keys.left = true }
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); keys.right = true }
}
function onKeyUp(e) {
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false
  else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false
  else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false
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
    title="撑过20秒"
    :ratio="480 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#a855f7"
    instructions="鼠标移动 / WASD 控制 · 空格 开始/暂停 · 撑过 20 秒获胜"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">生存 <b>{{ survivalTime.toFixed(1) }}s</b></span>
      <span class="gs-chip gs-chip--accent">最佳 <b>{{ best.toFixed(1) }}s</b></span>
      <span class="gs-chip">目标 <b>20s</b></span>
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
        <p>控制小角色躲避所有弹幕，撑过 20 秒即获胜。即使失败也会记录最佳生存时间。</p>
        <h3>弹幕阶段</h3>
        <ul>
          <li><b>0-5秒</b>：环形弹幕从中心向外</li>
          <li><b>5-10秒</b>：+ 边缘追踪弹</li>
          <li><b>10-15秒</b>：+ 四角扇形 + 随机散射</li>
          <li><b>15-20秒</b>：全模式混合 + 密度激增</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>鼠标移动 或 <kbd>WASD</kbd> / <kbd>方向键</kbd> 控制</li>
          <li>白色小点为实际判定点，比显示范围小</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最佳记录</h3>
        <p class="gs-best">{{ best.toFixed(1) }}s</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">💜</div>
          <h2 class="gs-title">撑过20秒</h2>
          <p class="gs-sub">弹幕闪避生存 · 你能撑多久？</p>
          <button class="gs-btn" type="button" @click="start">开始挑战</button>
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
          <h2 class="gs-title gs-title--lose">被击中！</h2>
          <p class="gs-score">生存 <b>{{ survivalTime.toFixed(1) }}s</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳 ${best.toFixed(1)}s` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关！</h2>
          <p class="gs-score">你撑过了 <b>20秒</b>！</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳 ${best.toFixed(1)}s` }}</p>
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
  cursor: none;
  touch-action: none;
}
</style>
