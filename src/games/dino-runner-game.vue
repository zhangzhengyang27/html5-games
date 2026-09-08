<script setup>
/**
 * 恐龙跑酷 — Chrome 离线小恐龙
 * 自动奔跑，跳跃/下蹲躲避仙人掌与翼龙，昼夜切换，速度递增。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:dino-runner-game-best'
const W = 600
const H = 200
const GROUND_Y = 170
const GRAVITY = 0.6
const JUMP_VELOCITY = -11
const MAX_JUMP_HOLD = 14 // 按住越久跳越高的帧数上限
const DINO_X = 60

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0

// 恐龙状态
let dino = {
  y: GROUND_Y,
  vy: 0,
  onGround: true,
  ducking: false,
  jumpHold: 0,
  runFrame: 0,
}
// 障碍物
let obstacles = []
// 云朵
let clouds = []
// 地面颗粒
let groundDots = []
// 游戏速度
let gameSpeed = 6
// 昼夜
let isNight = false
let nightTransition = 0 // 0=白天, 1=黑夜, 渐变
// 生成计时器
let spawnTimer = 0
let cloudTimer = 0
// 分数累加
let scoreAccum = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function fullReset() {
  score.value = 0
  scoreAccum = 0
  newRecord.value = false
  gameSpeed = 6
  isNight = false
  nightTransition = 0
  dino = { y: GROUND_Y, vy: 0, onGround: true, ducking: false, jumpHold: 0, runFrame: 0 }
  obstacles = []
  clouds = []
  groundDots = []
  spawnTimer = 60
  cloudTimer = 0
  // 初始化云朵和地面颗粒
  for (let i = 0; i < 4; i++) {
    clouds.push({ x: Math.random() * W, y: 20 + Math.random() * 50, speed: 0.5 + Math.random() * 0.5, size: 1 + Math.random() * 0.5 })
  }
  for (let i = 0; i < 30; i++) {
    groundDots.push({ x: Math.random() * W, y: GROUND_Y + 5 + Math.random() * 20, size: 1 + Math.random() * 1.5 })
  }
}

/* ─── 流程 ─── */
function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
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

/* ─── 跳跃 ─── */
function jumpStart() {
  if (status.value !== 'running') return
  if (dino.onGround) {
    dino.vy = JUMP_VELOCITY
    dino.onGround = false
    dino.jumpHold = MAX_JUMP_HOLD
    dino.ducking = false
    play('jump')
  }
}
function jumpEnd() {
  dino.jumpHold = 0 // 松开则停止额外上升
}
function duckStart() {
  if (status.value !== 'running') return
  if (dino.onGround) {
    dino.ducking = true
  } else {
    // 空中按下加速下落
    dino.vy += 2
  }
}
function duckEnd() {
  dino.ducking = false
}

/* ─── 生成障碍物 ─── */
function spawnObstacle() {
  const type = Math.random()
  if (type < 0.6) {
    // 仙人掌
    const tall = Math.random() < 0.4
    const count = Math.random() < 0.3 ? 2 : 1
    obstacles.push({
      type: 'cactus',
      x: W + 20,
      y: GROUND_Y,
      w: 12 * count,
      h: tall ? 40 : 25,
      count,
    })
  } else {
    // 翼龙
    const heights = [GROUND_Y - 60, GROUND_Y - 35, GROUND_Y - 15]
    const hIdx = Math.floor(Math.random() * heights.length)
    obstacles.push({
      type: 'ptero',
      x: W + 20,
      y: heights[hIdx],
      w: 30,
      h: 20,
      wingFrame: 0,
    })
  }
}

/* ─── 碰撞检测 ─── */
function getDinoBox() {
  if (dino.ducking) {
    return { x: DINO_X - 2, y: dino.y - 20, w: 30, h: 20 }
  }
  return { x: DINO_X, y: dino.y - 40, w: 22, h: 40 }
}

function checkCollision() {
  const db = getDinoBox()
  for (const ob of obstacles) {
    let obBox
    if (ob.type === 'cactus') {
      obBox = { x: ob.x, y: ob.y - ob.h, w: ob.w, h: ob.h }
    } else {
      obBox = { x: ob.x, y: ob.y - ob.h / 2, w: ob.w, h: ob.h }
    }
    // 缩小碰撞盒一点，更宽容
    const pad = 3
    if (
      db.x + pad < obBox.x + obBox.w - pad &&
      db.x + db.w - pad > obBox.x + pad &&
      db.y + pad < obBox.y + obBox.h - pad &&
      db.y + db.h - pad > obBox.y + pad
    ) {
      return true
    }
  }
  return false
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

function update(dt) {
  // 分数
  scoreAccum += dt
  if (scoreAccum >= 1) {
    score.value += Math.floor(scoreAccum)
    scoreAccum -= Math.floor(scoreAccum)
  }

  // 速度递增
  gameSpeed = 6 + Math.min(score.value / 200, 8)

  // 昼夜切换
  const targetNight = Math.floor(score.value / 500) % 2 === 1
  if (targetNight !== isNight) {
    isNight = targetNight
  }
  const nightTarget = isNight ? 1 : 0
  nightTransition += (nightTarget - nightTransition) * 0.02 * dt

  // 恐龙物理
  if (!dino.onGround) {
    // 按住跳跃键时减小重力（可变跳跃高度）
    const gravityMod = dino.jumpHold > 0 && dino.vy < 0 ? 0.4 : 1
    dino.vy += GRAVITY * gravityMod * dt
    if (dino.jumpHold > 0) dino.jumpHold -= dt
    dino.y += dino.vy * dt
    if (dino.y >= GROUND_Y) {
      dino.y = GROUND_Y
      dino.vy = 0
      dino.onGround = true
    }
  }
  dino.runFrame += dt * 0.3

  // 障碍物移动
  for (const ob of obstacles) {
    ob.x -= gameSpeed * dt
    if (ob.type === 'ptero') {
      ob.wingFrame += dt * 0.2
    }
  }
  obstacles = obstacles.filter(ob => ob.x + ob.w > -10)

  // 生成障碍物
  spawnTimer -= dt
  if (spawnTimer <= 0) {
    spawnObstacle()
    // 间隔随速度变化
    const minGap = 50 + gameSpeed * 8
    const maxGap = 100 + gameSpeed * 12
    spawnTimer = minGap + Math.random() * (maxGap - minGap)
  }

  // 云朵
  cloudTimer -= dt
  if (cloudTimer <= 0) {
    clouds.push({ x: W + 30, y: 15 + Math.random() * 55, speed: 0.3 + Math.random() * 0.6, size: 0.8 + Math.random() * 0.7 })
    cloudTimer = 120 + Math.random() * 120
  }
  for (const c of clouds) {
    c.x -= c.speed * dt
  }
  clouds = clouds.filter(c => c.x > -60)

  // 地面颗粒
  for (const d of groundDots) {
    d.x -= gameSpeed * dt
    if (d.x < -5) {
      d.x = W + Math.random() * 20
      d.y = GROUND_Y + 5 + Math.random() * 20
    }
  }

  // 碰撞
  if (checkCollision()) {
    finish()
  }
}

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  // 背景色（昼夜渐变）
  const dayTop = '#0b1020'
  const dayBot = '#05070f'
  const nightTop = '#e8e8e8'
  const nightBot = '#c8c8c8'
  const t = nightTransition
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, lerpColor(dayTop, nightTop, t))
  bg.addColorStop(1, lerpColor(dayBot, nightBot, t))
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 星星（夜晚）
  if (t > 0.3) {
    ctx.fillStyle = `rgba(30,30,50,${t * 0.6})`
    for (let i = 0; i < 25; i++) {
      const sx = (i * 97 + 13) % W
      const sy = (i * 53 + 7) % (GROUND_Y - 30)
      ctx.fillRect(sx, sy, 1.5, 1.5)
    }
  }

  // 月亮/太阳
  const celestialX = W - 80
  const celestialY = 35
  ctx.save()
  ctx.shadowColor = t > 0.5 ? '#fbbf24' : '#fef3c7'
  ctx.shadowBlur = 15
  ctx.fillStyle = t > 0.5 ? '#fbbf24' : '#fef3c7'
  ctx.beginPath()
  ctx.arc(celestialX, celestialY, 16, 0, Math.PI * 2)
  ctx.fill()
  if (t > 0.5) {
    // 月亮缺口
    ctx.fillStyle = lerpColor(dayTop, nightTop, t)
    ctx.beginPath()
    ctx.arc(celestialX + 6, celestialY - 4, 13, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // 云朵
  const cloudColor = t > 0.5 ? 'rgba(80,80,100,0.5)' : 'rgba(255,255,255,0.3)'
  ctx.fillStyle = cloudColor
  for (const c of clouds) {
    drawCloud(c.x, c.y, c.size)
  }

  // 地面线
  const groundColor = t > 0.5 ? '#334155' : '#94a3b8'
  ctx.strokeStyle = groundColor
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, GROUND_Y)
  ctx.lineTo(W, GROUND_Y)
  ctx.stroke()

  // 地面颗粒
  ctx.fillStyle = t > 0.5 ? 'rgba(100,116,139,0.6)' : 'rgba(148,163,184,0.5)'
  for (const d of groundDots) {
    ctx.fillRect(d.x, d.y, d.size, d.size)
  }

  // 障碍物
  const obColor = t > 0.5 ? '#1e293b' : '#535353'
  for (const ob of obstacles) {
    if (ob.type === 'cactus') {
      drawCactus(ob, obColor)
    } else {
      drawPtero(ob, obColor)
    }
  }

  // 恐龙
  drawDino(obColor)
}

function drawCloud(x, y, s) {
  ctx.beginPath()
  ctx.arc(x, y, 10 * s, 0, Math.PI * 2)
  ctx.arc(x + 12 * s, y - 4 * s, 8 * s, 0, Math.PI * 2)
  ctx.arc(x + 22 * s, y, 10 * s, 0, Math.PI * 2)
  ctx.arc(x + 10 * s, y + 4 * s, 9 * s, 0, Math.PI * 2)
  ctx.fill()
}

function drawCactus(ob, color) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = 6
  ctx.fillStyle = color
  const unitW = 12
  for (let i = 0; i < ob.count; i++) {
    const cx = ob.x + i * unitW
    // 主干
    ctx.fillRect(cx + 3, ob.y - ob.h, 6, ob.h)
    // 左臂
    ctx.fillRect(cx, ob.y - ob.h * 0.6, 4, 10)
    ctx.fillRect(cx, ob.y - ob.h * 0.6 - 6, 4, 6)
    // 右臂
    ctx.fillRect(cx + 8, ob.y - ob.h * 0.45, 4, 10)
    ctx.fillRect(cx + 8, ob.y - ob.h * 0.45 - 6, 4, 6)
  }
  ctx.restore()
}

function drawPtero(ob, color) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = 6
  ctx.fillStyle = color
  const wingUp = Math.sin(ob.wingFrame * 3) > 0
  // 身体
  ctx.beginPath()
  ctx.ellipse(ob.x + 15, ob.y, 12, 6, 0, 0, Math.PI * 2)
  ctx.fill()
  // 头
  ctx.beginPath()
  ctx.arc(ob.x + 26, ob.y - 2, 5, 0, Math.PI * 2)
  ctx.fill()
  // 喙
  ctx.beginPath()
  ctx.moveTo(ob.x + 30, ob.y - 2)
  ctx.lineTo(ob.x + 36, ob.y)
  ctx.lineTo(ob.x + 30, ob.y + 2)
  ctx.closePath()
  ctx.fill()
  // 翅膀
  ctx.beginPath()
  if (wingUp) {
    ctx.moveTo(ob.x + 10, ob.y - 2)
    ctx.lineTo(ob.x + 5, ob.y - 14)
    ctx.lineTo(ob.x + 18, ob.y - 4)
  } else {
    ctx.moveTo(ob.x + 10, ob.y + 2)
    ctx.lineTo(ob.x + 5, ob.y + 14)
    ctx.lineTo(ob.x + 18, ob.y + 4)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawDino(color) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = 8
  ctx.fillStyle = color

  const x = DINO_X
  const y = dino.y

  if (dino.ducking) {
    // 下蹲姿态
    const by = y - 18
    // 身体
    ctx.fillRect(x - 4, by, 32, 14)
    // 头
    ctx.fillRect(x + 22, by - 8, 14, 12)
    // 眼睛
    ctx.fillStyle = nightTransition > 0.5 ? '#e8e8e8' : '#fff'
    ctx.fillRect(x + 30, by - 5, 3, 3)
    ctx.fillStyle = color
    // 腿（跑步动画）
    const legOff = Math.floor(dino.runFrame) % 2 === 0 ? 0 : 3
    ctx.fillRect(x, y - 4, 5, 4)
    ctx.fillRect(x + 12 + legOff, y - 4, 5, 4)
  } else {
    // 站立/跳跃姿态
    const by = y - 38
    // 身体
    ctx.fillRect(x, by + 8, 20, 22)
    // 头
    ctx.fillRect(x + 12, by, 16, 16)
    // 眼睛
    ctx.fillStyle = nightTransition > 0.5 ? '#e8e8e8' : '#fff'
    ctx.fillRect(x + 22, by + 4, 3, 3)
    ctx.fillStyle = color
    // 嘴
    ctx.fillRect(x + 24, by + 10, 6, 2)
    // 尾巴
    ctx.beginPath()
    ctx.moveTo(x, by + 10)
    ctx.lineTo(x - 8, by + 6)
    ctx.lineTo(x, by + 18)
    ctx.closePath()
    ctx.fill()
    // 手臂
    ctx.fillRect(x + 14, by + 18, 4, 6)
    // 腿
    if (dino.onGround) {
      const legOff = Math.floor(dino.runFrame) % 2 === 0 ? 0 : 4
      ctx.fillRect(x + 2, y - 8, 5, 8)
      ctx.fillRect(x + 10 + legOff, y - 8, 5, 8)
    } else {
      // 跳跃时腿收起
      ctx.fillRect(x + 2, y - 6, 5, 6)
      ctx.fillRect(x + 10, y - 6, 5, 6)
    }
  }
  ctx.restore()
}

function lerpColor(c1, c2, t) {
  const p1 = hexToRgb(c1)
  const p2 = hexToRgb(c2)
  const r = Math.round(p1.r + (p2.r - p1.r) * t)
  const g = Math.round(p1.g + (p2.g - p1.g) * t)
  const b = Math.round(p1.b + (p2.b - p1.b) * t)
  return `rgb(${r},${g},${b})`
}
function hexToRgb(hex) {
  const c = parseInt(hex.slice(1), 16)
  return { r: (c >> 16) & 255, g: (c >> 8) & 255, b: c & 255 }
}

/* ─── 输入 ─── */
function onPointerDown(e) {
  unlock()
  e.preventDefault()
  if (status.value === 'idle' || status.value === 'over') {
    start()
    return
  }
  jumpStart()
}
function onPointerUp() {
  jumpEnd()
}

function onKeyDown(e) {
  if (e.key === ' ' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') {
      start()
    } else if (status.value === 'running') {
      jumpStart()
    }
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    duckStart()
  }
}
function onKeyUp(e) {
  if (e.key === ' ' || e.key === 'ArrowUp') {
    jumpEnd()
  }
  if (e.key === 'ArrowDown') {
    duckEnd()
  }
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

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="恐龙跑酷"
    :ratio="3"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#94a3b8"
    instructions="空格 / ↑ / 点击跳跃（按住跳更高）· ↓ 下蹲 · 躲避仙人掌和翼龙"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">速度 <b>{{ Math.round(gameSpeed * 10) / 10 }}</b></span>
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
        <p>控制小恐龙躲避仙人掌和翼龙，跑得越远分数越高。每 500 分昼夜交替，速度随分数递增。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>空格</kbd> / <kbd>↑</kbd> / 点击屏幕：跳跃（按住越久跳越高）</li>
          <li><kbd>↓</kbd>：下蹲（空中按下加速下落）</li>
          <li><kbd>空格</kbd>：开始 / 暂停</li>
        </ul>
        <h3>障碍物</h3>
        <ul>
          <li>仙人掌：地面障碍，需跳跃躲避</li>
          <li>翼龙：飞行障碍，上中下三种高度，需跳跃或下蹲</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🦖</div>
          <h2 class="gs-title">恐龙跑酷</h2>
          <p class="gs-sub">Chrome 离线小恐龙 · 昼夜交替</p>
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
