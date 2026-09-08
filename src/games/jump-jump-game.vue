<script setup>
/**
 * 跳一跳 — 微信跳一跳
 * 按住蓄力，松开跳跃到下一个平台；精准落点连击翻倍，特殊平台额外加分。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:jump-jump-game-best'
const W = 400
const H = 640
const GROUND_Y = 420
const CURRENT_X = 110
const PLATFORM_H = 35
const MAX_CHARGE = 55
const JUMP_SPEED = 3.2
const MAX_JUMP_DIST = 210
const JUMP_DURATION = 32
const ARC_HEIGHT = 90

const PLATFORM_COLORS = ['#4ade80', '#22d3ee', '#a78bfa', '#f472b6', '#fbbf24']

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const combo = ref(0)
const chargePercent = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

let currentPlatform = null
let nextPlatform = null
let player = null // {x, y, rotation, scaleY, state}
let charging = false
let chargeTime = 0
let jumping = false
let jumpProgress = 0
let jumpDistance = 0
let jumpStartX = 0
let falling = false
let fallVy = 0
let colorIdx = 0
let particles = []
let specialTimer = 0 // 特殊平台停留计时
let floatTexts = [] // {x, y, text, life, color}

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function randRange(min, max) {
  return min + Math.random() * (max - min)
}

function generatePlatform(prevX) {
  const gap = randRange(70, 150)
  const width = randRange(42, 68)
  const r = Math.random()
  let type = 'circle'
  if (r < 0.35) type = 'square'
  else if (r < 0.55) type = 'box'
  else if (r < 0.62) type = 'music'
  else if (r < 0.68) type = 'cube'
  const color = type === 'music' ? '#f472b6' : type === 'cube' ? '#fbbf24' : PLATFORM_COLORS[colorIdx % PLATFORM_COLORS.length]
  colorIdx++
  return {
    x: prevX + gap,
    width,
    type,
    color,
    rotation: 0,
    bounce: 0,
  }
}

function fullReset() {
  score.value = 0
  newRecord.value = false
  combo.value = 0
  colorIdx = 0
  charging = false
  chargeTime = 0
  chargePercent.value = 0
  jumping = false
  falling = false
  fallVy = 0
  particles = []
  floatTexts = []
  specialTimer = 0
  currentPlatform = { x: CURRENT_X, width: 55, type: 'circle', color: PLATFORM_COLORS[0], rotation: 0, bounce: 0 }
  nextPlatform = generatePlatform(CURRENT_X)
  player = { x: CURRENT_X, y: GROUND_Y - PLATFORM_H, rotation: 0, scaleY: 1, state: 'idle' }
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

/* ─── 蓄力与跳跃 ─── */
function startCharge() {
  if (status.value !== 'running' || jumping || falling || charging) return
  charging = true
  chargeTime = 0
  player.state = 'charging'
}

function releaseCharge() {
  if (!charging) return
  charging = false
  if (chargeTime < 3) {
    player.state = 'idle'
    player.scaleY = 1
    return
  }
  jumpDistance = Math.min(chargeTime * JUMP_SPEED, MAX_JUMP_DIST)
  jumping = true
  jumpProgress = 0
  jumpStartX = player.x
  player.state = 'jumping'
  player.scaleY = 1
  play('jump')
}

function land() {
  jumping = false
  const landingX = jumpStartX + jumpDistance
  const nextCenter = nextPlatform.x
  const halfW = nextPlatform.width / 2

  if (landingX >= nextCenter - halfW && landingX <= nextCenter + halfW) {
    // 成功落地
    const distFromCenter = Math.abs(landingX - nextCenter)
    let points = 1
    if (distFromCenter < 10) {
      combo.value++
      points = 2 * Math.min(combo.value, 8) // 连击翻倍，上限8倍
      floatTexts.push({ x: nextCenter, y: GROUND_Y - PLATFORM_H - 30, text: `+${points}${combo.value > 1 ? ` x${combo.value}` : ''}`, life: 40, color: '#4ade80' })
      play('score')
    } else {
      combo.value = 0
      floatTexts.push({ x: landingX, y: GROUND_Y - PLATFORM_H - 25, text: '+1', life: 30, color: '#fff' })
      play('block')
    }
    score.value += points

    // 平台弹跳动画
    nextPlatform.bounce = 8

    // 特殊平台
    if (nextPlatform.type === 'music') {
      score.value += 30
      floatTexts.push({ x: nextCenter, y: GROUND_Y - PLATFORM_H - 55, text: '音乐盒 +30', life: 50, color: '#f472b6' })
      play('coin')
      specialTimer = 30
    } else if (nextPlatform.type === 'cube') {
      score.value += 10
      floatTexts.push({ x: nextCenter, y: GROUND_Y - PLATFORM_H - 55, text: '魔方 +10', life: 50, color: '#fbbf24' })
      play('select')
      nextPlatform.rotation = Math.PI / 4
    }

    // 粒子
    spawnLandParticles(landingX, GROUND_Y - PLATFORM_H)

    // 移位：当前平台变到左边，生成新的下一个平台
    currentPlatform = { ...nextPlatform, x: CURRENT_X }
    nextPlatform = generatePlatform(CURRENT_X)
    player.x = CURRENT_X + (landingX - nextCenter) // 保留落点偏移
    player.y = GROUND_Y - PLATFORM_H
    player.rotation = 0
    player.state = 'idle'
  } else {
    // 落空
    combo.value = 0
    falling = true
    fallVy = -2
    player.state = 'falling'
    play('error')
  }
}

function spawnLandParticles(x, y) {
  for (let i = 0; i < 8; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI
    const spd = 1 + Math.random() * 3
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 20 + Math.random() * 15, maxLife: 35, color: '#4ade80', size: 2 + Math.random() * 2 })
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

function update(dt) {
  // 蓄力
  if (charging) {
    chargeTime = Math.min(MAX_CHARGE, chargeTime + dt)
    chargePercent.value = chargeTime / MAX_CHARGE
    player.scaleY = 1 - (chargeTime / MAX_CHARGE) * 0.35
  }

  // 跳跃
  if (jumping) {
    jumpProgress += dt / JUMP_DURATION
    const t = Math.min(jumpProgress, 1)
    player.x = jumpStartX + jumpDistance * t
    player.y = GROUND_Y - PLATFORM_H - ARC_HEIGHT * Math.sin(Math.PI * t)
    player.rotation = t * Math.PI * 2
    if (jumpProgress >= 1) {
      land()
    }
  }

  // 掉落
  if (falling) {
    fallVy += 0.6 * dt
    player.y += fallVy * dt
    player.rotation += 0.1 * dt
    if (player.y > H + 50) {
      finish()
      return
    }
  }

  // 平台弹跳衰减
  if (currentPlatform && currentPlatform.bounce > 0) currentPlatform.bounce -= dt * 0.8
  if (nextPlatform && nextPlatform.bounce > 0) nextPlatform.bounce -= dt * 0.8
  if (currentPlatform && currentPlatform.rotation > 0) currentPlatform.rotation = Math.max(0, currentPlatform.rotation - 0.05 * dt)
  if (nextPlatform && nextPlatform.rotation > 0) nextPlatform.rotation = Math.max(0, nextPlatform.rotation - 0.05 * dt)

  // 特殊平台计时
  if (specialTimer > 0) specialTimer -= dt

  // 粒子
  for (const pt of particles) {
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
    pt.vy += 0.15 * dt
    pt.life -= dt
  }
  particles = particles.filter(pt => pt.life > 0)

  // 浮动文字
  for (const ft of floatTexts) {
    ft.y -= 0.8 * dt
    ft.life -= dt
  }
  floatTexts = floatTexts.filter(ft => ft.life > 0)
}

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  // 背景渐变
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(0.6, '#0a1628')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 远景装饰（星星/光点）
  ctx.fillStyle = 'rgba(255,255,255,0.15)'
  for (let i = 0; i < 20; i++) {
    const sx = (i * 89 + 23) % W
    const sy = (i * 47 + 11) % 200
    ctx.fillRect(sx, sy, 1.5, 1.5)
  }

  // 地面阴影线
  ctx.strokeStyle = 'rgba(74,222,128,0.08)'
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    ctx.beginPath()
    ctx.moveTo(0, GROUND_Y + 20 + i * 25)
    ctx.lineTo(W, GROUND_Y + 20 + i * 25)
    ctx.stroke()
  }

  // 平台（先画后面的）
  if (nextPlatform) drawPlatform(nextPlatform)
  if (currentPlatform) drawPlatform(currentPlatform)

  // 玩家
  drawPlayer()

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

  // 浮动文字
  for (const ft of floatTexts) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, ft.life / 20)
    ctx.fillStyle = ft.color
    ctx.shadowColor = ft.color
    ctx.shadowBlur = 8
    ctx.font = 'bold 14px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(ft.text, ft.x, ft.y)
    ctx.restore()
  }

  // 蓄力条
  if (charging) {
    const barW = 60
    const barH = 6
    const bx = player.x - barW / 2
    const by = player.y - 55
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.fillRect(bx, by, barW, barH)
    ctx.fillStyle = '#4ade80'
    ctx.shadowColor = '#4ade80'
    ctx.shadowBlur = 6
    ctx.fillRect(bx, by, barW * (chargeTime / MAX_CHARGE), barH)
    ctx.restore()
  }
}

function drawPlatform(p) {
  const x = p.x
  const y = GROUND_Y - p.bounce
  const w = p.width
  const h = PLATFORM_H

  ctx.save()
  ctx.translate(x, y)
  if (p.rotation > 0) ctx.rotate(p.rotation)

  ctx.shadowColor = p.color
  ctx.shadowBlur = 12

  if (p.type === 'circle' || p.type === 'music') {
    // 圆形平台：椭圆顶面 + 侧面
    const rx = w / 2
    const ry = 12
    // 侧面
    ctx.fillStyle = darken(p.color, 40)
    ctx.beginPath()
    ctx.ellipse(0, h, rx, ry, 0, 0, Math.PI)
    ctx.lineTo(-rx, 0)
    ctx.ellipse(0, 0, rx, ry, 0, Math.PI, 0, true)
    ctx.closePath()
    ctx.fill()
    // 顶面
    const grad = ctx.createRadialGradient(-rx * 0.2, -ry * 0.3, 2, 0, 0, rx)
    grad.addColorStop(0, lighten(p.color, 30))
    grad.addColorStop(1, p.color)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    // 音乐盒符号
    if (p.type === 'music') {
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 12px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('♪', 0, -1)
    }
  } else if (p.type === 'square' || p.type === 'cube') {
    // 方形/盒子平台：等距视角
    const half = w / 2
    const depth = 10
    // 右侧面
    ctx.fillStyle = darken(p.color, 50)
    ctx.beginPath()
    ctx.moveTo(half, -depth)
    ctx.lineTo(half + depth, -depth - 6)
    ctx.lineTo(half + depth, h - 6)
    ctx.lineTo(half, h)
    ctx.closePath()
    ctx.fill()
    // 正面
    ctx.fillStyle = darken(p.color, 25)
    ctx.fillRect(-half, -depth, w, h + depth)
    // 顶面（平行四边形）
    const grad = ctx.createLinearGradient(-half, -depth, half, -depth - 6)
    grad.addColorStop(0, lighten(p.color, 20))
    grad.addColorStop(1, p.color)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(-half, -depth)
    ctx.lineTo(half, -depth)
    ctx.lineTo(half + depth, -depth - 6)
    ctx.lineTo(-half + depth, -depth - 6)
    ctx.closePath()
    ctx.fill()
    // 魔方符号
    if (p.type === 'cube') {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'
      ctx.lineWidth = 1
      ctx.strokeRect(-half + 4, -depth + 4, w - 8, (h + depth) / 2 - 4)
      ctx.strokeRect(-half + 4, -depth + (h + depth) / 2, w - 8, (h + depth) / 2 - 4)
    }
  }

  ctx.restore()
}

function drawPlayer() {
  if (!player) return
  ctx.save()
  ctx.translate(player.x, player.y)
  ctx.rotate(player.rotation)
  ctx.scale(1, player.scaleY)

  const bodyColor = '#1e293b'
  const accent = '#4ade80'

  ctx.shadowColor = accent
  ctx.shadowBlur = 8

  // 身体（圆角矩形）
  ctx.fillStyle = bodyColor
  roundRect(-8, -22, 16, 22, 5)
  ctx.fill()

  // 头
  ctx.fillStyle = '#334155'
  ctx.beginPath()
  ctx.arc(0, -28, 8, 0, Math.PI * 2)
  ctx.fill()

  // 眼睛
  ctx.fillStyle = '#fff'
  ctx.fillRect(-3, -30, 2, 3)
  ctx.fillRect(2, -30, 2, 3)

  // 底座发光环
  ctx.strokeStyle = accent
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(0, 0, 10, 3, 0, 0, Math.PI * 2)
  ctx.stroke()

  ctx.restore()
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function lighten(hex, amt) {
  const c = parseInt(hex.slice(1), 16)
  const r = Math.min(255, (c >> 16) + amt)
  const g = Math.min(255, ((c >> 8) & 0xff) + amt)
  const b = Math.min(255, (c & 0xff) + amt)
  return `rgb(${r},${g},${b})`
}
function darken(hex, amt) {
  const c = parseInt(hex.slice(1), 16)
  const r = Math.max(0, (c >> 16) - amt)
  const g = Math.max(0, ((c >> 8) & 0xff) - amt)
  const b = Math.max(0, (c & 0xff) - amt)
  return `rgb(${r},${g},${b})`
}

/* ─── 输入 ─── */
function onPointerDown(e) {
  unlock()
  e.preventDefault()
  if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
    start()
    return
  }
  startCharge()
}
function onPointerUp() {
  releaseCharge()
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
      start()
    } else if (status.value === 'running') {
      startCharge()
    } else if (status.value === 'paused') {
      resume()
    }
  }
}
function onGlobalKeyUp(e) {
  if (e.key === ' ') {
    if (status.value === 'running') releaseCharge()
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
  window.addEventListener('keyup', onGlobalKeyUp)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onGlobalKey)
  window.removeEventListener('keyup', onGlobalKeyUp)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="跳一跳"
    :ratio="0.625"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#4ade80"
    instructions="按住鼠标/空格蓄力 · 松开跳跃 · 精准落点连击翻倍 · 特殊平台额外加分"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span v-if="combo > 1" class="gs-chip gs-chip--combo is-on">连击 <b>x{{ combo }}</b></span>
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
        <p>按住蓄力，松开跳跃到下一个平台。蓄力越久跳得越远，落空即游戏结束。</p>
        <h3>操作</h3>
        <ul>
          <li>按住鼠标 / 手指 / <kbd>空格</kbd>：蓄力（棋子压缩，能量条增长）</li>
          <li>松开：跳跃（抛物线，棋子旋转）</li>
          <li><kbd>空格</kbd>：开始 / 暂停</li>
        </ul>
        <h3>计分</h3>
        <ul>
          <li>普通落点：+1 分</li>
          <li>精准落点（中心）：+2 分，连击翻倍（上限 x8）</li>
          <li>音乐盒平台：+30 分</li>
          <li>魔方平台：+10 分</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎯</div>
          <h2 class="gs-title">跳一跳</h2>
          <p class="gs-sub">蓄力跳跃 · 精准连击</p>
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
