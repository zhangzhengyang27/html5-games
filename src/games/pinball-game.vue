<script setup>
/**
 * 弹珠台 — 经典 Pinball
 * 左右挡板弹球，撞击 bumpers 与目标灯得分，空格蓄力发射，3 球制。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:pinball-game-best'
const W = 360
const H = 640
const BALL_R = 8
const GRAVITY = 0.25
const WALL_L = 16
const WALL_R = 344
const WALL_T = 16
const FLIPPER_LEN = 62
const FLIPPER_THICK = 8
const LEFT_PIVOT = { x: 108, y: 588 }
const RIGHT_PIVOT = { x: 252, y: 588 }
const LEFT_REST_ANGLE = 0.42 // 弧度，约24°
const LEFT_ACTIVE_ANGLE = -0.55 // 约-31°
const RIGHT_REST_ANGLE = Math.PI - 0.42
const RIGHT_ACTIVE_ANGLE = Math.PI + 0.55
const LAUNCH_X = 330
const LAUNCH_CHANNEL_L = 316

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const ballsLeft = ref(3)
const launchPower = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

let ball = null // {x, y, vx, vy, active}
let leftFlipperAngle = LEFT_REST_ANGLE
let rightFlipperAngle = RIGHT_REST_ANGLE
let leftFlipperActive = false
let rightFlipperActive = false
let charging = false
let chargeVal = 0
let bumpers = []
let targets = []
let particles = []
let comboTimer = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function setupTable() {
  bumpers = [
    { x: 120, y: 200, r: 22, lit: 0 },
    { x: 240, y: 200, r: 22, lit: 0 },
    { x: 180, y: 280, r: 24, lit: 0 },
    { x: 100, y: 350, r: 18, lit: 0 },
  ]
  targets = [
    { x: 70, y: 50, w: 30, h: 12, lit: false },
    { x: 165, y: 40, w: 30, h: 12, lit: false },
    { x: 260, y: 50, w: 30, h: 12, lit: false },
  ]
}

function fullReset() {
  score.value = 0
  newRecord.value = false
  ballsLeft.value = 3
  ball = null
  leftFlipperAngle = LEFT_REST_ANGLE
  rightFlipperAngle = RIGHT_REST_ANGLE
  leftFlipperActive = false
  rightFlipperActive = false
  charging = false
  chargeVal = 0
  launchPower.value = 0
  particles = []
  comboTimer = 0
  setupTable()
}

function spawnBall() {
  ball = { x: LAUNCH_X, y: H - 30, vx: 0, vy: 0, active: false }
  charging = false
  chargeVal = 0
  launchPower.value = 0
}

/* ─── 流程 ─── */
function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
  spawnBall()
  play('start')
  loop()
}
function resume() { if (status.value === 'paused') { status.value = 'running'; lastTs = 0; loop() } }
function pause() { if (status.value === 'running') { status.value = 'paused'; cancelAnimationFrame(raf) } }
function togglePause() { if (status.value === 'running') pause(); else if (status.value === 'paused') resume() }
function restart() { cancelAnimationFrame(raf); start() }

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

function drainBall() {
  play('hit')
  ballsLeft.value--
  if (ballsLeft.value <= 0) {
    finish()
  } else {
    spawnBall()
  }
}

/* ─── 发射 ─── */
function startCharge() {
  if (status.value !== 'running' || !ball || ball.active) return
  charging = true
}
function releaseCharge() {
  if (!charging || !ball) return
  charging = false
  const power = chargeVal
  if (power > 0.05) {
    ball.vy = -(8 + power * 10)
    ball.active = true
    play('shoot')
  }
  chargeVal = 0
  launchPower.value = 0
}

/* ─── 物理 ─── */
function flipperTip(pivot, angle) {
  return {
    x: pivot.x + Math.cos(angle) * FLIPPER_LEN,
    y: pivot.y + Math.sin(angle) * FLIPPER_LEN,
  }
}

function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return { x: ax, y: ay }
  let t = ((px - ax) * dx + (py - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return { x: ax + t * dx, y: ay + t * dy }
}

function resolveFlipperCollision(pivot, angle, isActive) {
  if (!ball || !ball.active) return
  const tip = flipperTip(pivot, angle)
  const cp = closestPointOnSegment(ball.x, ball.y, pivot.x, pivot.y, tip.x, tip.y)
  const dx = ball.x - cp.x
  const dy = ball.y - cp.y
  const dist = Math.hypot(dx, dy)
  const minDist = BALL_R + FLIPPER_THICK / 2
  if (dist < minDist && dist > 0) {
    // 推出
    const nx = dx / dist, ny = dy / dist
    ball.x = cp.x + nx * minDist
    ball.y = cp.y + ny * minDist
    // 反射
    const dot = ball.vx * nx + ball.vy * ny
    ball.vx -= 2 * dot * nx
    ball.vy -= 2 * dot * ny
    // 挡板激活时给球额外速度
    if (isActive) {
      // 挡板向上运动方向（大致向上+向中心）
      const boostX = pivot.x < W / 2 ? 3 : -3
      ball.vx += boostX
      ball.vy -= 7
      play('block')
    } else {
      play('hit')
    }
  }
}

function update(dt) {
  // 蓄力
  if (charging) {
    chargeVal = Math.min(1, chargeVal + 0.025 * dt)
    launchPower.value = chargeVal
  }

  // 挡板角度插值
  const leftTarget = leftFlipperActive ? LEFT_ACTIVE_ANGLE : LEFT_REST_ANGLE
  const rightTarget = rightFlipperActive ? RIGHT_ACTIVE_ANGLE : RIGHT_REST_ANGLE
  leftFlipperAngle += (leftTarget - leftFlipperAngle) * 0.35 * dt
  rightFlipperAngle += (rightTarget - rightFlipperAngle) * 0.35 * dt

  if (!ball || !ball.active) {
    updateParticles(dt)
    return
  }

  // 重力
  ball.vy += GRAVITY * dt

  // 限速
  const maxV = 14
  const spd = Math.hypot(ball.vx, ball.vy)
  if (spd > maxV) {
    ball.vx = ball.vx / spd * maxV
    ball.vy = ball.vy / spd * maxV
  }

  // 位置
  ball.x += ball.vx * dt
  ball.y += ball.vy * dt

  // 墙壁
  if (ball.x - BALL_R < WALL_L) { ball.x = WALL_L + BALL_R; ball.vx = Math.abs(ball.vx) * 0.9; play('hit') }
  if (ball.x + BALL_R > WALL_R && ball.y < 500) {
    // 发射通道左侧墙（球在发射通道内时不撞这个）
    if (ball.x + BALL_R > LAUNCH_CHANNEL_L && ball.y > 60 && ball.y < 560) {
      // 在发射通道内，右侧是 WALL_R
    } else {
      ball.x = WALL_R - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.9; play('hit')
    }
  }
  if (ball.x + BALL_R > WALL_R) { ball.x = WALL_R - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.9 }
  if (ball.y - BALL_R < WALL_T) { ball.y = WALL_T + BALL_R; ball.vy = Math.abs(ball.vy) * 0.9; play('hit') }

  // 发射通道入口（顶部弧形/门）：球从发射通道出来后不能回去
  // 简化：如果球在发射通道右侧且 y < 80，允许进入主区域
  // 如果球在主区域 x < LAUNCH_CHANNEL_L，则不能进入发射通道
  if (ball.x > LAUNCH_CHANNEL_L - BALL_R && ball.y > 80 && ball.y < 550 && ball.vx > 0 && ball.x < LAUNCH_X - 5) {
    // 从主区域试图进入发射通道 — 挡住
    ball.x = LAUNCH_CHANNEL_L - BALL_R
    ball.vx = -Math.abs(ball.vx) * 0.8
  }

  // 挡板碰撞
  resolveFlipperCollision(LEFT_PIVOT, leftFlipperAngle, leftFlipperActive)
  resolveFlipperCollision(RIGHT_PIVOT, rightFlipperAngle, rightFlipperActive)

  // Bumpers
  for (const b of bumpers) {
    const dx = ball.x - b.x
    const dy = ball.y - b.y
    const dist = Math.hypot(dx, dy)
    if (dist < BALL_R + b.r) {
      const nx = dx / dist, ny = dy / dist
      ball.x = b.x + nx * (BALL_R + b.r)
      ball.y = b.y + ny * (BALL_R + b.r)
      const dot = ball.vx * nx + ball.vy * ny
      ball.vx -= 2 * dot * nx
      ball.vy -= 2 * dot * ny
      // 弹力加成
      ball.vx += nx * 3
      ball.vy += ny * 3
      b.lit = 10
      score.value += 100
      comboTimer = 30
      spawnParticles(b.x, b.y, '#fb923c')
      play('pop')
    }
    if (b.lit > 0) b.lit -= dt
  }

  // 目标灯
  for (const t of targets) {
    if (t.lit) continue
    if (
      ball.x + BALL_R > t.x &&
      ball.x - BALL_R < t.x + t.w &&
      ball.y + BALL_R > t.y &&
      ball.y - BALL_R < t.y + t.h
    ) {
      t.lit = true
      score.value += 50
      spawnParticles(t.x + t.w / 2, t.y + t.h / 2, '#fbbf24')
      play('score')
    }
  }
  // 全部目标点亮奖励
  if (targets.every(t => t.lit)) {
    score.value += 500
    targets.forEach(t => t.lit = false)
    play('coin')
  }

  // 漏掉
  if (ball.y > H + 20) {
    drainBall()
    return
  }

  // 底部斜面（引导球向中间 drain）
  // 左斜面：从 (WALL_L, 560) 到 (LEFT_PIVOT.x - 30, 590)
  // 右斜面：从 (WALL_R, 560) 到 (RIGHT_PIVOT.x + 30, 590)
  // 简化为斜线碰撞
  handleSlopeCollision(WALL_L, 555, LEFT_PIVOT.x - 25, 592)
  handleSlopeCollision(WALL_R, 555, RIGHT_PIVOT.x + 25, 592)

  updateParticles(dt)
  if (comboTimer > 0) comboTimer -= dt
}

function handleSlopeCollision(ax, ay, bx, by) {
  if (!ball || !ball.active) return
  const cp = closestPointOnSegment(ball.x, ball.y, ax, ay, bx, by)
  const dx = ball.x - cp.x, dy = ball.y - cp.y
  const dist = Math.hypot(dx, dy)
  if (dist < BALL_R && dist > 0) {
    const nx = dx / dist, ny = dy / dist
    ball.x = cp.x + nx * BALL_R
    ball.y = cp.y + ny * BALL_R
    const dot = ball.vx * nx + ball.vy * ny
    ball.vx -= 2 * dot * nx * 0.8
    ball.vy -= 2 * dot * ny * 0.8
  }
}

function spawnParticles(x, y, color) {
  for (let i = 0; i < 6; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1 + Math.random() * 2.5
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 15 + Math.random() * 10, maxLife: 25, color, size: 1.5 + Math.random() * 2 })
  }
}

function updateParticles(dt) {
  for (const pt of particles) {
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
    pt.vy += 0.1 * dt
    pt.life -= dt
  }
  particles = particles.filter(pt => pt.life > 0)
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

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 桌面装饰线
  ctx.strokeStyle = 'rgba(251,146,60,0.1)'
  ctx.lineWidth = 1
  for (let i = 0; i < 8; i++) {
    ctx.beginPath()
    ctx.arc(W / 2, 300, 60 + i * 30, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 墙壁
  ctx.strokeStyle = '#fb923c'
  ctx.lineWidth = 3
  ctx.shadowColor = '#fb923c'
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.moveTo(WALL_L, WALL_T)
  ctx.lineTo(WALL_L, H)
  ctx.moveTo(WALL_L, WALL_T)
  ctx.lineTo(WALL_R, WALL_T)
  ctx.moveTo(WALL_R, WALL_T)
  ctx.lineTo(WALL_R, H)
  ctx.stroke()
  ctx.shadowBlur = 0

  // 发射通道分隔
  ctx.strokeStyle = 'rgba(251,146,60,0.5)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(LAUNCH_CHANNEL_L, 80)
  ctx.lineTo(LAUNCH_CHANNEL_L, 560)
  ctx.stroke()
  // 发射通道顶部弧形入口
  ctx.beginPath()
  ctx.arc(LAUNCH_CHANNEL_L, 80, 16, Math.PI, Math.PI * 1.5)
  ctx.stroke()

  // 底部斜面
  ctx.strokeStyle = 'rgba(251,146,60,0.4)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(WALL_L, 555)
  ctx.lineTo(LEFT_PIVOT.x - 25, 592)
  ctx.moveTo(WALL_R, 555)
  ctx.lineTo(RIGHT_PIVOT.x + 25, 592)
  ctx.stroke()

  // 目标灯
  for (const t of targets) {
    ctx.save()
    if (t.lit) {
      ctx.shadowColor = '#fbbf24'
      ctx.shadowBlur = 12
      ctx.fillStyle = '#fbbf24'
    } else {
      ctx.fillStyle = 'rgba(251,191,36,0.2)'
      ctx.strokeStyle = 'rgba(251,191,36,0.5)'
      ctx.lineWidth = 1
    }
    ctx.fillRect(t.x, t.y, t.w, t.h)
    if (!t.lit) ctx.strokeRect(t.x, t.y, t.w, t.h)
    ctx.restore()
  }

  // Bumpers
  for (const b of bumpers) {
    ctx.save()
    const glow = b.lit > 0
    ctx.shadowColor = glow ? '#fff' : '#fb923c'
    ctx.shadowBlur = glow ? 20 : 10
    const grad = ctx.createRadialGradient(b.x - 4, b.y - 4, 2, b.x, b.y, b.r)
    grad.addColorStop(0, glow ? '#fff' : '#fdba74')
    grad.addColorStop(0.5, glow ? '#fb923c' : '#ea580c')
    grad.addColorStop(1, '#9a3412')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'
    ctx.lineWidth = 1
    ctx.stroke()
    // 100分标记
    ctx.fillStyle = 'rgba(255,255,255,0.8)'
    ctx.font = 'bold 9px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('100', b.x, b.y)
    ctx.restore()
  }

  // 挡板
  drawFlipper(LEFT_PIVOT, leftFlipperAngle, leftFlipperActive)
  drawFlipper(RIGHT_PIVOT, rightFlipperAngle, rightFlipperActive)

  // 球
  if (ball) {
    ctx.save()
    ctx.shadowColor = '#fff'
    ctx.shadowBlur = 10
    const grad = ctx.createRadialGradient(ball.x - 2, ball.y - 2, 1, ball.x, ball.y, BALL_R)
    grad.addColorStop(0, '#fff')
    grad.addColorStop(0.5, '#e5e7eb')
    grad.addColorStop(1, '#9ca3af')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 蓄力条
  if (charging || (ball && !ball.active)) {
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.fillRect(LAUNCH_X - 12, H - 50, 24, 8)
    ctx.fillStyle = '#fb923c'
    ctx.shadowColor = '#fb923c'
    ctx.shadowBlur = 6
    ctx.fillRect(LAUNCH_X - 12, H - 50, 24 * chargeVal, 8)
    ctx.restore()
  }

  // 粒子
  for (const pt of particles) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife)
    ctx.fillStyle = pt.color
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

function drawFlipper(pivot, angle, active) {
  const tip = flipperTip(pivot, angle)
  ctx.save()
  ctx.shadowColor = active ? '#fff' : '#fb923c'
  ctx.shadowBlur = active ? 14 : 8
  ctx.strokeStyle = active ? '#fed7aa' : '#fb923c'
  ctx.lineWidth = FLIPPER_THICK
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(pivot.x, pivot.y)
  ctx.lineTo(tip.x, tip.y)
  ctx.stroke()
  //  pivot
  ctx.fillStyle = '#9a3412'
  ctx.beginPath()
  ctx.arc(pivot.x, pivot.y, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/* ─── 输入 ─── */
function onKeyDown(e) {
  const k = e.key.toLowerCase()
  if (k === 'shift' || k === 'arrowleft' || k === 'a') {
    leftFlipperActive = true
  }
  if (k === 'arrowright' || k === 'd') {
    rightFlipperActive = true
  }
  // 右Shift 也控制右挡板
  if (e.key === 'Shift' && e.location === 2) {
    rightFlipperActive = true
    leftFlipperActive = false
  }
}
function onKeyUp(e) {
  const k = e.key.toLowerCase()
  if (k === 'shift' || k === 'arrowleft' || k === 'a') {
    leftFlipperActive = false
  }
  if (k === 'arrowright' || k === 'd') {
    rightFlipperActive = false
  }
  if (e.key === 'Shift' && e.location === 2) {
    rightFlipperActive = false
  }
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
      start()
    } else if (status.value === 'running') {
      if (ball && !ball.active) {
        startCharge()
      } else {
        togglePause()
      }
    } else if (status.value === 'paused') {
      resume()
    }
  }
}
function onGlobalKeyUp(e) {
  if (e.key === ' ') {
    if (status.value === 'running' && charging) {
      releaseCharge()
    }
  }
}

function onPointerDown(e) {
  unlock()
  e.preventDefault()
  if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
    start()
    return
  }
  if (status.value !== 'running') return
  const rect = canvasRef.value.getBoundingClientRect()
  const x = ((e.clientX - rect.left) / rect.width) * W
  if (x < W / 2) leftFlipperActive = true
  else rightFlipperActive = true
  if (ball && !ball.active) startCharge()
}
function onPointerUp() {
  leftFlipperActive = false
  rightFlipperActive = false
  if (charging) releaseCharge()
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
  window.addEventListener('keyup', onGlobalKeyUp)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('keydown', onGlobalKey)
  window.removeEventListener('keyup', onGlobalKeyUp)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="弹珠台"
    :ratio="0.5625"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#fb923c"
    instructions="空格蓄力发射 · ←/A 左挡板 · →/D 右挡板 · 撞击 bumpers 和目标灯得分"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">球 <b>{{ '●'.repeat(ballsLeft) || '—' }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointerDown"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>用左右挡板将弹球弹起，撞击 bumpers（+100）和顶部目标灯（+50）得分。3 个球用完游戏结束。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>空格</kbd>（按住）：蓄力发射，松开发射</li>
          <li><kbd>←</kbd> / <kbd>A</kbd> / 左 Shift：左挡板</li>
          <li><kbd>→</kbd> / <kbd>D</kbd> / 右 Shift：右挡板</li>
          <li>点击屏幕左/右半区也可控制对应挡板</li>
          <li><kbd>空格</kbd>：开始 / 暂停</li>
        </ul>
        <h3>得分装置</h3>
        <ul>
          <li>Bumpers：圆形弹力柱，撞到 +100 并弹开</li>
          <li>目标灯：顶部 3 盏，依次点亮 +50，全亮 +500 奖励</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎱</div>
          <h2 class="gs-title">弹珠台</h2>
          <p class="gs-sub">经典 Pinball · 3 球制</p>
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
  cursor: pointer;
  touch-action: none;
}
</style>
