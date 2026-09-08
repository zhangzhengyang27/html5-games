<script setup>
/**
 * 涂鸦跳跃 — Doodle Jump
 * 角色自动跳跃，左右方向键/鼠标/触摸控制移动，在平台间向上跳跃，掉出屏幕底部即结束。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:doodle-jump-game-best'
const W = 360
const H = 640
const CHAR_R = 14
const GRAVITY = 0.38
const JUMP_FORCE = 11.5
const SPRING_FORCE = 19
const MOVE_SPEED = 4.8
const PLATFORM_H = 12
const PLATFORM_W = 65
const CAMERA_LINE = H * 0.4

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const propellerActive = ref(false)
const springShoesActive = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let char = { x: W / 2, y: H - 100, vx: 0, vy: 0, facing: 1 }
let platforms = []
let coins = []
let powerups = []
let particles = []
let keys = { left: false, right: false }
let height = 0
let propellerTimer = 0
let springShoesTimer = 0
let deathFlash = 0
let coinFlash = 0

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
  newRecord.value = false
  propellerActive.value = false
  springShoesActive.value = false
  char = { x: W / 2, y: H - 100, vx: 0, vy: -JUMP_FORCE, facing: 1 }
  platforms = []
  coins = []
  powerups = []
  particles = []
  height = 0
  propellerTimer = 0
  springShoesTimer = 0
  deathFlash = 0
  coinFlash = 0

  // 初始平台：底部一个大平台，然后向上生成
  platforms.push({ x: W / 2 - PLATFORM_W / 2, y: H - 50, w: PLATFORM_W + 20, type: 'normal', broken: false, dir: 1, origin: 0, range: 0 })
  let y = H - 120
  while (y > -100) {
    spawnPlatformAt(y)
    y -= 55 + Math.random() * 35
  }
}

function spawnPlatformAt(y) {
  const heightFactor = Math.min(height / 5000, 1)
  const r = Math.random()
  let type = 'normal'
  if (r < 0.1 + heightFactor * 0.1) type = 'moving'
  else if (r < 0.15 + heightFactor * 0.2) type = 'breakable'
  else if (r < 0.18 + heightFactor * 0.05) type = 'spring'

  const w = type === 'spring' ? 50 : PLATFORM_W
  const x = Math.random() * (W - w)
  const p = {
    x,
    y,
    w,
    type,
    broken: false,
    dir: Math.random() < 0.5 ? -1 : 1,
    origin: x,
    range: type === 'moving' ? 40 + Math.random() * 50 : 0,
  }
  platforms.push(p)

  // 随机金币
  if (Math.random() < 0.12) {
    coins.push({ x: x + w / 2, y: y - 24, collected: false })
  }
  // 随机道具
  if (Math.random() < 0.04 && height > 500) {
    const types = ['propeller', 'springShoes']
    powerups.push({
      x: x + w / 2,
      y: y - 28,
      type: types[Math.floor(Math.random() * types.length)],
      collected: false,
    })
  }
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
  deathFlash = 1
  const finalScore = Math.floor(height / 10)
  score.value = finalScore
  if (finalScore > best.value) {
    best.value = finalScore
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function spawnBounceParticles(x, y, color) {
  for (let i = 0; i < 6; i++) {
    particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 3,
      vy: -Math.random() * 2 - 1,
      life: 1,
      color,
      size: 2 + Math.random() * 2,
    })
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

function update(dt) {
  // 水平输入
  if (keys.left) {
    char.vx = -MOVE_SPEED
    char.facing = -1
  } else if (keys.right) {
    char.vx = MOVE_SPEED
    char.facing = 1
  } else {
    char.vx *= 0.85
  }

  // 重力
  let g = GRAVITY
  if (propellerTimer > 0) g = 0.08 // 螺旋桨缓慢上升
  char.vy += g * dt

  // 螺旋桨上升
  if (propellerTimer > 0 && char.vy > -3) {
    char.vy = -3
  }

  char.x += char.vx * dt
  char.y += char.vy * dt

  // 左右穿墙
  if (char.x < -CHAR_R) char.x = W + CHAR_R
  if (char.x > W + CHAR_R) char.x = -CHAR_R

  // 移动平台
  for (const p of platforms) {
    if (p.type === 'moving' && !p.broken) {
      p.x += p.dir * 1.2 * dt
      if (p.x < p.origin - p.range || p.x > p.origin + p.range) {
        p.dir *= -1
      }
      p.x = Math.max(0, Math.min(W - p.w, p.x))
    }
  }

  // 平台碰撞（仅下落时）
  if (char.vy > 0) {
    for (const p of platforms) {
      if (p.broken) continue
      const charBottom = char.y + CHAR_R
      const prevBottom = charBottom - char.vy * dt
      if (
        charBottom >= p.y &&
        prevBottom <= p.y + PLATFORM_H &&
        char.x + CHAR_R > p.x &&
        char.x - CHAR_R < p.x + p.w
      ) {
        // 弹跳
        char.y = p.y - CHAR_R
        if (p.type === 'spring') {
          char.vy = -SPRING_FORCE
          spawnBounceParticles(char.x, p.y, '#eab308')
          play('score')
        } else if (springShoesTimer > 0) {
          char.vy = -SPRING_FORCE
          spawnBounceParticles(char.x, p.y, '#14b8a6')
          play('jump')
        } else {
          char.vy = -JUMP_FORCE
          spawnBounceParticles(char.x, p.y, '#22c55e')
          play('jump')
        }
        if (p.type === 'breakable') {
          p.broken = true
          play('pop')
        }
        break
      }
    }
  }

  // 金币收集
  for (const c of coins) {
    if (c.collected) continue
    const dx = c.x - char.x
    const dy = c.y - char.y
    if (dx * dx + dy * dy < 24 * 24) {
      c.collected = true
      height += 500
      coinFlash = 1
      play('coin')
    }
  }

  // 道具收集
  for (const pu of powerups) {
    if (pu.collected) continue
    const dx = pu.x - char.x
    const dy = pu.y - char.y
    if (dx * dx + dy * dy < 26 * 26) {
      pu.collected = true
      if (pu.type === 'propeller') {
        propellerTimer = 360
        propellerActive.value = true
      } else if (pu.type === 'springShoes') {
        springShoesTimer = 420
        springShoesActive.value = true
      }
      play('score')
    }
  }

  // 相机跟随
  if (char.y < CAMERA_LINE) {
    const shift = CAMERA_LINE - char.y
    char.y = CAMERA_LINE
    height += shift
    for (const p of platforms) p.y += shift
    for (const c of coins) c.y += shift
    for (const pu of powerups) pu.y += shift
    for (const pt of particles) pt.y += shift
  }

  // 生成新平台
  let minY = Infinity
  for (const p of platforms) if (p.y < minY) minY = p.y
  while (minY > -80) {
    const spacing = 55 + Math.random() * (35 + Math.min(height / 100, 40))
    minY -= spacing
    spawnPlatformAt(minY)
  }

  // 清理离开屏幕的
  platforms = platforms.filter((p) => p.y < H + 50 && !(p.broken && p.y > 0))
  coins = coins.filter((c) => c.y < H + 50 && !c.collected)
  powerups = powerups.filter((pu) => pu.y < H + 50 && !pu.collected)

  // 粒子
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i]
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
    pt.vy += 0.15 * dt
    pt.life -= 0.03 * dt
    if (pt.life <= 0) particles.splice(i, 1)
  }

  // 计时器
  if (propellerTimer > 0) {
    propellerTimer -= dt
    if (propellerTimer <= 0) propellerActive.value = false
  }
  if (springShoesTimer > 0) {
    springShoesTimer -= dt
    if (springShoesTimer <= 0) springShoesActive.value = false
  }
  if (deathFlash > 0) deathFlash = Math.max(0, deathFlash - 0.03 * dt)
  if (coinFlash > 0) coinFlash = Math.max(0, coinFlash - 0.05 * dt)

  score.value = Math.floor(height / 10)

  // 掉落检测
  if (char.y > H + 40) {
    gameOver()
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#041414')
  bg.addColorStop(1, '#020a0a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 网格背景（涂鸦风格）
  ctx.save()
  ctx.strokeStyle = 'rgba(20,184,166,0.05)'
  ctx.lineWidth = 1
  const gridOffset = (height * 0.3) % 40
  for (let y = -40 + gridOffset; y < H; y += 40) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
    ctx.stroke()
  }
  ctx.restore()

  // 平台
  for (const p of platforms) {
    if (p.broken) continue
    drawPlatform(p)
  }

  // 金币
  for (const c of coins) {
    if (c.collected) continue
    ctx.save()
    ctx.font = '18px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 8
    ctx.fillText('🪙', c.x, c.y)
    ctx.restore()
  }

  // 道具
  for (const pu of powerups) {
    if (pu.collected) continue
    ctx.save()
    const emoji = pu.type === 'propeller' ? '🪁' : '👟'
    ctx.font = '20px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = '#14b8a6'
    ctx.shadowBlur = 10
    ctx.fillText(emoji, pu.x, pu.y)
    ctx.restore()
  }

  // 粒子
  for (const pt of particles) {
    ctx.save()
    ctx.globalAlpha = pt.life
    ctx.fillStyle = pt.color
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 角色
  drawCharacter()

  // 闪光
  if (coinFlash > 0) {
    ctx.save()
    ctx.globalAlpha = coinFlash * 0.12
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  if (deathFlash > 0) {
    ctx.save()
    ctx.globalAlpha = deathFlash * 0.3
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
}

function drawPlatform(p) {
  ctx.save()
  let color, glow
  switch (p.type) {
    case 'moving':
      color = '#3b82f6'
      glow = '#60a5fa'
      break
    case 'breakable':
      color = '#92400e'
      glow = '#b45309'
      break
    case 'spring':
      color = '#eab308'
      glow = '#facc15'
      break
    default:
      color = '#22c55e'
      glow = '#4ade80'
  }
  ctx.shadowColor = glow
  ctx.shadowBlur = 8
  const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + PLATFORM_H)
  grad.addColorStop(0, glow)
  grad.addColorStop(1, color)
  ctx.fillStyle = grad
  roundRect(p.x, p.y, p.w, PLATFORM_H, 5)
  ctx.fill()
  // 弹簧平台画弹簧
  if (p.type === 'spring') {
    ctx.strokeStyle = '#78350f'
    ctx.lineWidth = 2
    ctx.beginPath()
    const sx = p.x + p.w / 2
    for (let i = 0; i < 3; i++) {
      ctx.moveTo(sx - 6, p.y - 2 - i * 3)
      ctx.lineTo(sx + 6, p.y - 4 - i * 3)
    }
    ctx.stroke()
  }
  // 易碎平台裂纹
  if (p.type === 'breakable') {
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(p.x + p.w * 0.3, p.y)
    ctx.lineTo(p.x + p.w * 0.4, p.y + PLATFORM_H)
    ctx.moveTo(p.x + p.w * 0.65, p.y)
    ctx.lineTo(p.x + p.w * 0.55, p.y + PLATFORM_H)
    ctx.stroke()
  }
  ctx.restore()
}

function drawCharacter() {
  ctx.save()
  ctx.translate(char.x, char.y)
  ctx.shadowColor = '#14b8a6'
  ctx.shadowBlur = 14
  // 螺旋桨
  if (propellerActive.value) {
    ctx.save()
    ctx.translate(0, -CHAR_R - 6)
    ctx.rotate(Date.now() * 0.03)
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(-12, -2, 24, 4)
    ctx.fillRect(-2, -12, 4, 24)
    ctx.restore()
  }
  // 身体 emoji
  ctx.font = '26px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.scale(char.facing, 1)
  ctx.fillText('🐸', 0, 0)
  ctx.restore()

  // 弹簧鞋指示
  if (springShoesActive.value) {
    ctx.save()
    ctx.font = '14px serif'
    ctx.textAlign = 'center'
    ctx.fillText('✨', char.x + 14, char.y + 10)
    ctx.restore()
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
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
  if (x < W / 2) {
    keys.left = true
    keys.right = false
  } else {
    keys.right = true
    keys.left = false
  }
}
function onPointerUp() {
  keys.left = false
  keys.right = false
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
    title="涂鸦跳跃"
    :ratio="360 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#14b8a6"
    instructions="← → 或点击左/右半屏控制移动 · 自动跳跃 · 掉出屏幕底部即结束"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">高度 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span v-if="propellerActive" class="gs-chip">🪁 螺旋桨</span>
      <span v-if="springShoesActive" class="gs-chip">👟 弹簧鞋</span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>角色自动跳跃，控制左右移动在平台间向上弹跳。高度即得分，掉出屏幕底部即结束。左右可穿墙。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> 或 <kbd>A</kbd><kbd>D</kbd> 左右移动</li>
          <li>点击并按住左/右半屏也可控制</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>平台类型</h3>
        <ul>
          <li><span style="color:#4ade80">■</span> 普通平台 — 正常弹跳</li>
          <li><span style="color:#60a5fa">■</span> 移动平台 — 左右移动</li>
          <li><span style="color:#b45309">■</span> 易碎平台 — 踩一次消失</li>
          <li><span style="color:#facc15">■</span> 弹簧平台 — 超高弹跳</li>
        </ul>
        <h3>道具</h3>
        <p>🪙 金币 +500 高度 · 🪁 螺旋桨（持续上升）· 👟 弹簧鞋（超高弹跳）</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐸</div>
          <h2 class="gs-title">涂鸦跳跃</h2>
          <p class="gs-sub">Doodle Jump · 看你能跳多高</p>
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
          <p class="gs-score">高度 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best}` }}</p>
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
