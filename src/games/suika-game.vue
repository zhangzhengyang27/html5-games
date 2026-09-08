<script setup>
/**
 * 合成大西瓜 — Suika Game
 * 掉落水果，相同水果碰撞合并升级，简单圆形物理模拟，合成大西瓜为终极目标。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:suika-game-best'
const W = 400
const H = 600
const WALL_L = 20
const WALL_R = 380
const FLOOR_Y = 575
const DANGER_Y = 130
const DROP_Y = 65
const GRAVITY = 0.35
const FRICTION = 0.985
const RESTITUTION = 0.2
const PHYSICS_ITERATIONS = 3
const MAX_DROP_LEVEL = 4 // 只从前5级（0-4）中随机掉落

// 11 级水果：名称、半径、颜色、emoji
const FRUITS = [
  { name: '樱桃', r: 11, color: '#ef4444', emoji: '🍒' },
  { name: '草莓', r: 14, color: '#f472b6', emoji: '🍓' },
  { name: '葡萄', r: 17, color: '#a855f7', emoji: '🍇' },
  { name: '橘子', r: 21, color: '#fb923c', emoji: '🍊' },
  { name: '柠檬', r: 25, color: '#facc15', emoji: '🍋' },
  { name: '猕猴桃', r: 29, color: '#84cc16', emoji: '🥝' },
  { name: '番茄', r: 33, color: '#dc2626', emoji: '🍅' },
  { name: '桃子', r: 37, color: '#fda4af', emoji: '🍑' },
  { name: '菠萝', r: 41, color: '#eab308', emoji: '🍍' },
  { name: '椰子', r: 46, color: '#92400e', emoji: '🥥' },
  { name: '西瓜', r: 52, color: '#22c55e', emoji: '🍉' },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const hasWatermelon = ref(false)

let ctx = null
let raf = 0
let lastTs = 0

let fruits = [] // {x, y, vx, vy, level, r, dead, settled}
let currentLevel = 0
let nextLevel = 0
let dropX = W / 2
let canDrop = true
let dropCooldown = 0
let dangerTimer = 0
let particles = []
let floatTexts = []
let mergeFlash = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function randomDropLevel() {
  return Math.floor(Math.random() * (MAX_DROP_LEVEL + 1))
}

function fullReset() {
  score.value = 0
  newRecord.value = false
  hasWatermelon.value = false
  fruits = []
  currentLevel = randomDropLevel()
  nextLevel = randomDropLevel()
  dropX = W / 2
  canDrop = true
  dropCooldown = 0
  dangerTimer = 0
  particles = []
  floatTexts = []
  mergeFlash = 0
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

/* ─── 掉落 ─── */
function dropFruit() {
  if (!canDrop || status.value !== 'running') return
  const f = FRUITS[currentLevel]
  fruits.push({
    x: dropX,
    y: DROP_Y,
    vx: 0,
    vy: 0,
    level: currentLevel,
    r: f.r,
    dead: false,
    settled: false,
  })
  currentLevel = nextLevel
  nextLevel = randomDropLevel()
  canDrop = false
  dropCooldown = 15
  play('shoot')
}

/* ─── 合并 ─── */
function mergeFruits(a, b) {
  const newLevel = Math.min(a.level + 1, FRUITS.length - 1)
  const f = FRUITS[newLevel]
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  fruits.push({
    x: mx,
    y: my,
    vx: (a.vx + b.vx) / 2,
    vy: (a.vy + b.vy) / 2 - 1,
    level: newLevel,
    r: f.r,
    dead: false,
    settled: false,
  })
  a.dead = true
  b.dead = true
  const points = (newLevel) * 10
  score.value += points
  floatTexts.push({ x: mx, y: my - 10, text: `+${points}`, life: 35, color: f.color })
  spawnMergeParticles(mx, my, f.color)
  mergeFlash = 8
  if (newLevel === FRUITS.length - 1) {
    hasWatermelon.value = true
    play('win')
  } else {
    play('pop')
  }
}

function spawnMergeParticles(x, y, color) {
  for (let i = 0; i < 12; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1.5 + Math.random() * 3.5
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 20 + Math.random() * 20, maxLife: 40, color, size: 2 + Math.random() * 3 })
  }
}

/* ─── 物理 ─── */
function update(dt) {
  // 掉落冷却
  if (dropCooldown > 0) {
    dropCooldown -= dt
    if (dropCooldown <= 0) canDrop = true
  }

  // 重力与移动
  for (const f of fruits) {
    if (f.dead) continue
    f.vy += GRAVITY * dt
    f.vx *= FRICTION
    f.x += f.vx * dt
    f.y += f.vy * dt
  }

  // 多次迭代碰撞解算
  for (let iter = 0; iter < PHYSICS_ITERATIONS; iter++) {
    // 墙壁
    for (const f of fruits) {
      if (f.dead) continue
      if (f.x - f.r < WALL_L) { f.x = WALL_L + f.r; f.vx = Math.abs(f.vx) * RESTITUTION }
      if (f.x + f.r > WALL_R) { f.x = WALL_R - f.r; f.vx = -Math.abs(f.vx) * RESTITUTION }
      if (f.y + f.r > FLOOR_Y) { f.y = FLOOR_Y - f.r; f.vy = -Math.abs(f.vy) * RESTITUTION; if (Math.abs(f.vy) < 0.5) f.vy = 0 }
    }

    // 水果间碰撞
    for (let i = 0; i < fruits.length; i++) {
      const a = fruits[i]
      if (a.dead) continue
      for (let j = i + 1; j < fruits.length; j++) {
        const b = fruits[j]
        if (b.dead) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy)
        const minDist = a.r + b.r
        if (dist < minDist && dist > 0) {
          // 同级合并
          if (a.level === b.level && a.level < FRUITS.length - 1) {
            mergeFruits(a, b)
            continue
          }
          // 普通碰撞
          const nx = dx / dist
          const ny = dy / dist
          const overlap = minDist - dist
          // 位置修正（按质量/半径分配）
          const totalR = a.r + b.r
          const aRatio = b.r / totalR
          const bRatio = a.r / totalR
          a.x -= nx * overlap * aRatio
          a.y -= ny * overlap * aRatio
          b.x += nx * overlap * bRatio
          b.y += ny * overlap * bRatio
          // 速度反射
          const dvx = b.vx - a.vx
          const dvy = b.vy - a.vy
          const dot = dvx * nx + dvy * ny
          if (dot < 0) {
            const impulse = -(1 + RESTITUTION) * dot / 2
            a.vx -= impulse * nx
            a.vy -= impulse * ny
            b.vx += impulse * nx
            b.vy += impulse * ny
          }
        }
      }
    }
  }

  // 移除死亡水果
  fruits = fruits.filter(f => !f.dead)

  // 计算静止状态
  for (const f of fruits) {
    f.settled = Math.abs(f.vx) < 0.3 && Math.abs(f.vy) < 0.3
  }

  // 失败检测：有静止水果超过警戒线
  let danger = false
  for (const f of fruits) {
    if (f.settled && f.y - f.r < DANGER_Y) {
      danger = true
      break
    }
  }
  if (danger) {
    dangerTimer += dt
    if (dangerTimer > 80) {
      finish()
      return
    }
  } else {
    dangerTimer = 0
  }

  // 粒子
  for (const pt of particles) {
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
    pt.vy += 0.1 * dt
    pt.life -= dt
  }
  particles = particles.filter(pt => pt.life > 0)

  // 浮动文字
  for (const ft of floatTexts) {
    ft.y -= 0.7 * dt
    ft.life -= dt
  }
  floatTexts = floatTexts.filter(ft => ft.life > 0)

  if (mergeFlash > 0) mergeFlash -= dt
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

  // 背景
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 容器墙壁
  ctx.save()
  ctx.strokeStyle = '#f472b6'
  ctx.lineWidth = 3
  ctx.shadowColor = '#f472b6'
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.moveTo(WALL_L, 40)
  ctx.lineTo(WALL_L, FLOOR_Y)
  ctx.lineTo(WALL_R, FLOOR_Y)
  ctx.lineTo(WALL_R, 40)
  ctx.stroke()
  ctx.restore()

  // 警戒线
  const dangerAlpha = dangerTimer > 0 ? 0.3 + Math.sin(dangerTimer * 0.3) * 0.3 : 0.2
  ctx.save()
  ctx.strokeStyle = `rgba(239,68,68,${dangerAlpha})`
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  ctx.beginPath()
  ctx.moveTo(WALL_L, DANGER_Y)
  ctx.lineTo(WALL_R, DANGER_Y)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()

  // 水果
  for (const f of fruits) {
    drawFruit(f.x, f.y, f.level, f.r)
  }

  // 掉落预览（虚线 + 当前水果）
  if (status.value === 'running' && canDrop) {
    const f = FRUITS[currentLevel]
    // 下落虚线
    ctx.save()
    ctx.strokeStyle = 'rgba(244,114,182,0.3)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 6])
    ctx.beginPath()
    ctx.moveTo(dropX, DROP_Y + f.r)
    ctx.lineTo(dropX, FLOOR_Y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
    // 当前水果（半透明）
    ctx.save()
    ctx.globalAlpha = 0.7
    drawFruit(dropX, DROP_Y, currentLevel, f.r)
    ctx.restore()
  }

  // 下一个水果预览
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '10px monospace'
  ctx.textAlign = 'center'
  ctx.fillText('NEXT', W - 45, 30)
  ctx.restore()
  const nf = FRUITS[nextLevel]
  drawFruit(W - 45, 50, nextLevel, Math.min(nf.r, 16))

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
    ctx.shadowBlur = 6
    ctx.font = 'bold 13px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(ft.text, ft.x, ft.y)
    ctx.restore()
  }

  // 合成大西瓜提示
  if (hasWatermelon.value && mergeFlash > 0) {
    ctx.save()
    ctx.fillStyle = 'rgba(34,197,94,0.15)'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
}

function drawFruit(x, y, level, r) {
  const f = FRUITS[level]
  ctx.save()
  ctx.shadowColor = f.color
  ctx.shadowBlur = 10
  // 主体渐变
  const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r)
  grad.addColorStop(0, lighten(f.color, 50))
  grad.addColorStop(0.5, f.color)
  grad.addColorStop(1, darken(f.color, 30))
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.beginPath()
  ctx.ellipse(x - r * 0.3, y - r * 0.35, r * 0.25, r * 0.15, -0.5, 0, Math.PI * 2)
  ctx.fill()
  // emoji（大水果才显示，避免拥挤）
  if (r >= 18) {
    ctx.shadowBlur = 0
    ctx.font = `${r * 0.9}px serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(f.emoji, x, y + 1)
  }
  ctx.restore()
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
function getCanvasX(e) {
  const rect = canvasRef.value.getBoundingClientRect()
  const x = ((e.clientX - rect.left) / rect.width) * W
  const f = FRUITS[currentLevel]
  return Math.max(WALL_L + f.r + 2, Math.min(WALL_R - f.r - 2, x))
}

function onPointerMove(e) {
  if (status.value !== 'running') return
  dropX = getCanvasX(e)
}

function onPointerDown(e) {
  unlock()
  e.preventDefault()
  if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
    start()
    return
  }
  if (status.value !== 'running') return
  dropX = getCanvasX(e)
  dropFruit()
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
      start()
    } else if (status.value === 'running') {
      dropFruit()
    } else if (status.value === 'paused') {
      resume()
    }
  }
  if (status.value === 'running') {
    if (e.key === 'ArrowLeft') { dropX = Math.max(WALL_L + FRUITS[currentLevel].r + 2, dropX - 15) }
    if (e.key === 'ArrowRight') { dropX = Math.min(WALL_R - FRUITS[currentLevel].r - 2, dropX + 15) }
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

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="合成大西瓜"
    :ratio="0.667"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#f472b6"
    instructions="移动鼠标选择掉落位置 · 点击/空格释放 · 相同水果碰撞合并升级 · 合成大西瓜"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span v-if="hasWatermelon" class="gs-chip" style="color:#22c55e">🍉 大西瓜!</span>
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
        <p>掉落水果，两个相同水果碰撞时合并为更大的水果。终极目标是合成大西瓜（最高级）。水果堆积超过红色警戒线即游戏结束。</p>
        <h3>操作</h3>
        <ul>
          <li>移动鼠标 / 手指：选择掉落位置</li>
          <li>点击 / <kbd>空格</kbd>：释放水果</li>
          <li><kbd>←</kbd> <kbd>→</kbd>：微调掉落位置</li>
          <li><kbd>空格</kbd>：开始 / 暂停</li>
        </ul>
        <h3>水果进化链</h3>
        <p>🍒樱桃 → 🍓草莓 → 🍇葡萄 → 🍊橘子 → 🍋柠檬 → 🥝猕猴桃 → 🍅番茄 → 🍑桃子 → 🍍菠萝 → 🥥椰子 → 🍉西瓜</p>
        <h3>计分</h3>
        <p>合并出第 N 级水果得 N×10 分。掉落水果只从小等级（前5级）中随机。</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🍉</div>
          <h2 class="gs-title">合成大西瓜</h2>
          <p class="gs-sub">Suika Game · 11 级水果合成</p>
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
