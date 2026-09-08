<script setup>
/**
 * 泡泡龙 — 经典 Bubble Shooter
 * 底部炮台发射彩色泡泡，3 个以上同色相连消除，悬空泡泡掉落，天花板下降，3 关递进。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:bubble-shooter-game-best'
const W = 480
const H = 640
const BUBBLE_R = 16
const CELL_W = BUBBLE_R * 2
const CELL_H = CELL_W * 0.87
const COLS = 15
const CANNON_Y = H - 60
const DANGER_Y = H - 120
const SHOOT_SPEED = 10
const CEILING_INTERVAL = 8 // 每发射 N 个泡泡天花板下降一行

const COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899']
const LEVEL_ROWS = [5, 6, 7]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const level = ref(1)
const shotsFired = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

// 网格：grid[r][c] = color index or -1
let grid = []
// 天花板偏移（行数）
let ceilingOffset = 0
// 当前发射的泡泡
let shooting = null // {x, y, vx, vy, color}
// 当前炮台泡泡颜色
let currentColor = 0
let nextColor = 0
// 瞄准角度
let aimAngle = -Math.PI / 2
// 掉落中的泡泡
let falling = [] // {x, y, vy, color}
// 粒子
let particles = []
// 可用颜色（顶部剩余颜色）
let availableColors = []

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function gridToScreen(r, c) {
  return {
    x: c * CELL_W + (r % 2) * CELL_W / 2 + BUBBLE_R,
    y: r * CELL_H + BUBBLE_R + ceilingOffset * CELL_H,
  }
}

function screenToGrid(x, y) {
  // 找到最近的空格子
  let bestR = -1, bestC = -1, bestDist = Infinity
  const approxR = Math.max(0, Math.floor((y - BUBBLE_R) / CELL_H - ceilingOffset + 0.5))
  for (let r = Math.max(0, approxR - 2); r <= approxR + 2; r++) {
    if (r >= grid.length) continue
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== -1) continue
      const pos = gridToScreen(r, c)
      const d = Math.hypot(pos.x - x, pos.y - y)
      if (d < bestDist) {
        bestDist = d
        bestR = r
        bestC = c
      }
    }
  }
  return { r: bestR, c: bestC }
}

function getNeighbors(r, c) {
  const odd = r % 2 === 1
  const dirs = odd
    ? [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]]
    : [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]]
  const result = []
  for (const [dr, dc] of dirs) {
    const nr = r + dr, nc = c + dc
    if (nr >= 0 && nr < grid.length && nc >= 0 && nc < COLS) {
      result.push({ r: nr, c: nc })
    }
  }
  return result
}

function updateAvailableColors() {
  const set = new Set()
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== -1) set.add(grid[r][c])
    }
  }
  availableColors = Array.from(set)
  if (availableColors.length === 0) availableColors = [0, 1, 2, 3, 4, 5]
}

function randomColor() {
  return availableColors[Math.floor(Math.random() * availableColors.length)]
}

function buildGrid(rows) {
  grid = []
  for (let r = 0; r < rows + 8; r++) { // 多预留几行供天花板下降
    grid.push(new Array(COLS).fill(-1))
  }
  const numColors = Math.min(3 + level.value - 1, 6)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      grid[r][c] = Math.floor(Math.random() * numColors)
    }
  }
  ceilingOffset = 0
  updateAvailableColors()
}

function fullReset() {
  score.value = 0
  newRecord.value = false
  level.value = 1
  shotsFired.value = 0
  shooting = null
  falling = []
  particles = []
  buildGrid(LEVEL_ROWS[0])
  currentColor = randomColor()
  nextColor = randomColor()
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

function nextLevel() {
  if (level.value >= LEVEL_ROWS.length) {
    finish(true)
    return
  }
  level.value++
  shotsFired.value = 0
  shooting = null
  falling = []
  buildGrid(LEVEL_ROWS[level.value - 1])
  currentColor = randomColor()
  nextColor = randomColor()
  play('coin')
}

/* ─── 发射 ─── */
function shoot() {
  if (status.value !== 'running' || shooting) return
  shooting = {
    x: W / 2,
    y: CANNON_Y,
    vx: Math.cos(aimAngle) * SHOOT_SPEED,
    vy: Math.sin(aimAngle) * SHOOT_SPEED,
    color: currentColor,
  }
  currentColor = nextColor
  nextColor = randomColor()
  shotsFired.value++
  play('shoot')
}

/* ─── 吸附与消除 ─── */
function snapBubble() {
  const { r, c } = screenToGrid(shooting.x, shooting.y)
  if (r < 0 || c < 0) {
    shooting = null
    return
  }
  grid[r][c] = shooting.color
  shooting = null

  // 检查同色连通区域（BFS）
  const sameColor = bfsConnected(r, c, grid[r][c])
  if (sameColor.length >= 3) {
    // 消除
    for (const cell of sameColor) {
      const p = gridToScreen(cell.r, cell.c)
      spawnPopParticles(p.x, p.y, COLORS[grid[cell.r][cell.c]])
      grid[cell.r][cell.c] = -1
    }
    score.value += sameColor.length * 10
    play('pop')

    // 检查悬空泡泡
    const connectedToTop = getConnectedToTop()
    let fallen = 0
    for (let rr = 0; rr < grid.length; rr++) {
      for (let cc = 0; cc < COLS; cc++) {
        if (grid[rr][cc] !== -1 && !connectedToTop.has(`${rr},${cc}`)) {
          const p = gridToScreen(rr, cc)
          falling.push({ x: p.x, y: p.y, vy: -2, color: grid[rr][cc] })
          grid[rr][cc] = -1
          fallen++
        }
      }
    }
    if (fallen > 0) {
      score.value += fallen * 20
      play('score')
    }
  } else {
    play('block')
  }

  updateAvailableColors()

  // 检查胜利
  let remaining = 0
  for (let rr = 0; rr < grid.length; rr++) {
    for (let cc = 0; cc < COLS; cc++) {
      if (grid[rr][cc] !== -1) remaining++
    }
  }
  if (remaining === 0) {
    nextLevel()
    return
  }

  // 天花板下降
  if (shotsFired.value % CEILING_INTERVAL === 0) {
    ceilingOffset++
    play('move')
    // 检查是否越过警戒线
    for (let rr = 0; rr < grid.length; rr++) {
      for (let cc = 0; cc < COLS; cc++) {
        if (grid[rr][cc] !== -1) {
          const p = gridToScreen(rr, cc)
          if (p.y + BUBBLE_R > DANGER_Y) {
            finish(false)
            return
          }
        }
      }
    }
  }
}

function bfsConnected(startR, startC, color) {
  const visited = new Set()
  const result = []
  const queue = [{ r: startR, c: startC }]
  visited.add(`${startR},${startC}`)
  while (queue.length > 0) {
    const cur = queue.shift()
    result.push(cur)
    for (const n of getNeighbors(cur.r, cur.c)) {
      const key = `${n.r},${n.c}`
      if (!visited.has(key) && grid[n.r][n.c] === color) {
        visited.add(key)
        queue.push(n)
      }
    }
  }
  return result
}

function getConnectedToTop() {
  const connected = new Set()
  const queue = []
  for (let c = 0; c < COLS; c++) {
    if (grid[0][c] !== -1) {
      queue.push({ r: 0, c })
      connected.add(`0,${c}`)
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()
    for (const n of getNeighbors(cur.r, cur.c)) {
      const key = `${n.r},${n.c}`
      if (!connected.has(key) && grid[n.r][n.c] !== -1) {
        connected.add(key)
        queue.push(n)
      }
    }
  }
  return connected
}

function spawnPopParticles(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1 + Math.random() * 3
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 20 + Math.random() * 15, maxLife: 35, color, size: 2 + Math.random() * 3 })
  }
}

/* ─── 瞄准预测（含墙壁反弹） ─── */
function getAimPath() {
  const path = [{ x: W / 2, y: CANNON_Y }]
  let x = W / 2, y = CANNON_Y
  let vx = Math.cos(aimAngle), vy = Math.sin(aimAngle)
  const step = 8
  for (let i = 0; i < 80; i++) {
    x += vx * step
    y += vy * step
    if (x < BUBBLE_R) { x = BUBBLE_R; vx = Math.abs(vx) }
    if (x > W - BUBBLE_R) { x = W - BUBBLE_R; vx = -Math.abs(vx) }
    if (y < BUBBLE_R) break
    // 碰到已有泡泡
    let hit = false
    for (let r = 0; r < grid.length && !hit; r++) {
      for (let c = 0; c < COLS && !hit; c++) {
        if (grid[r][c] !== -1) {
          const p = gridToScreen(r, c)
          if (Math.hypot(p.x - x, p.y - y) < BUBBLE_R * 2) hit = true
        }
      }
    }
    path.push({ x, y })
    if (hit) break
  }
  return path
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
  // 发射中的泡泡
  if (shooting) {
    shooting.x += shooting.vx * dt
    shooting.y += shooting.vy * dt
    // 墙壁反弹
    if (shooting.x < BUBBLE_R) { shooting.x = BUBBLE_R; shooting.vx = Math.abs(shooting.vx); play('block') }
    if (shooting.x > W - BUBBLE_R) { shooting.x = W - BUBBLE_R; shooting.vx = -Math.abs(shooting.vx); play('block') }
    // 顶部
    if (shooting.y < BUBBLE_R + ceilingOffset * CELL_H) {
      shooting.y = BUBBLE_R + ceilingOffset * CELL_H
      snapBubble()
      return
    }
    // 碰到已有泡泡
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] !== -1) {
          const p = gridToScreen(r, c)
          if (Math.hypot(p.x - shooting.x, p.y - shooting.y) < BUBBLE_R * 2 - 2) {
            snapBubble()
            return
          }
        }
      }
    }
  }

  // 掉落泡泡
  for (const f of falling) {
    f.vy += 0.4 * dt
    f.y += f.vy * dt
  }
  falling = falling.filter(f => f.y < H + 30)

  // 粒子
  for (const pt of particles) {
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
    pt.vy += 0.1 * dt
    pt.life -= dt
  }
  particles = particles.filter(pt => pt.life > 0)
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

  // 警戒线
  ctx.strokeStyle = 'rgba(239,68,68,0.3)'
  ctx.lineWidth = 1
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(0, DANGER_Y)
  ctx.lineTo(W, DANGER_Y)
  ctx.stroke()
  ctx.setLineDash([])

  // 网格泡泡
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== -1) {
        const p = gridToScreen(r, c)
        if (p.y > H + BUBBLE_R) continue
        drawBubble(p.x, p.y, COLORS[grid[r][c]])
      }
    }
  }

  // 瞄准线
  if (!shooting && status.value === 'running') {
    const path = getAimPath()
    ctx.save()
    ctx.strokeStyle = 'rgba(34,211,238,0.4)'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 6])
    ctx.beginPath()
    for (let i = 0; i < path.length; i++) {
      if (i === 0) ctx.moveTo(path[i].x, path[i].y)
      else ctx.lineTo(path[i].x, path[i].y)
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  }

  // 发射中的泡泡
  if (shooting) {
    drawBubble(shooting.x, shooting.y, COLORS[shooting.color])
  }

  // 掉落泡泡
  for (const f of falling) {
    drawBubble(f.x, f.y, COLORS[f.color])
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

  // 炮台
  drawCannon()

  // 下一个泡泡预览
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = '11px monospace'
  ctx.textAlign = 'center'
  ctx.fillText('NEXT', W - 50, CANNON_Y - 25)
  ctx.restore()
  drawBubble(W - 50, CANNON_Y, COLORS[nextColor], 0.7)
}

function drawBubble(x, y, color, alpha = 1) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.shadowColor = color
  ctx.shadowBlur = 10
  // 主体渐变
  const grad = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, BUBBLE_R)
  grad.addColorStop(0, lighten(color, 60))
  grad.addColorStop(0.5, color)
  grad.addColorStop(1, darken(color, 30))
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, BUBBLE_R - 1, 0, Math.PI * 2)
  ctx.fill()
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.beginPath()
  ctx.arc(x - 5, y - 5, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawCannon() {
  const cx = W / 2
  const cy = CANNON_Y
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(aimAngle + Math.PI / 2)
  // 炮管
  ctx.shadowColor = '#22d3ee'
  ctx.shadowBlur = 8
  ctx.fillStyle = '#22d3ee'
  ctx.fillRect(-6, -28, 12, 20)
  ctx.restore()
  // 底座
  ctx.save()
  ctx.shadowColor = '#22d3ee'
  ctx.shadowBlur = 10
  ctx.fillStyle = '#0e7490'
  ctx.beginPath()
  ctx.arc(cx, cy, 18, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#22d3ee'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
  // 当前泡泡
  if (!shooting) {
    drawBubble(cx, cy, COLORS[currentColor])
  }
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
function getCanvasPos(e) {
  const rect = canvasRef.value.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  }
}

function onPointerMove(e) {
  const pos = getCanvasPos(e)
  const dx = pos.x - W / 2
  const dy = pos.y - CANNON_Y
  let ang = Math.atan2(dy, dx)
  // 限制角度：只能向上发射（-170° 到 -10°）
  const minAng = -Math.PI + 0.15
  const maxAng = -0.15
  ang = Math.max(minAng, Math.min(maxAng, ang))
  aimAngle = ang
}

function onPointerDown(e) {
  unlock()
  e.preventDefault()
  if (status.value === 'idle' || status.value === 'over' || status.value === 'won') {
    start()
    return
  }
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

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="泡泡龙"
    :ratio="0.75"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#22d3ee"
    instructions="移动鼠标瞄准 · 点击发射 · 3 个以上同色相连消除 · 每 8 发天花板下降"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip">发射 <b>{{ shotsFired }}</b></span>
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
        <p>发射彩色泡泡，3 个以上同色相连即消除。消除后不与顶部连通的悬空泡泡会全部掉落。清空所有泡泡进入下一关，共 3 关。</p>
        <h3>操作</h3>
        <ul>
          <li>移动鼠标 / 手指：瞄准（虚线含墙壁反弹预测）</li>
          <li>点击 / 触摸：发射泡泡</li>
          <li><kbd>空格</kbd>：开始 / 暂停</li>
        </ul>
        <h3>规则</h3>
        <ul>
          <li>每发射 8 个泡泡，天花板下降一行</li>
          <li>泡泡越过红色警戒线即失败</li>
          <li>消除同色组 +10/个，掉落悬空 +20/个</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🫧</div>
          <h2 class="gs-title">泡泡龙</h2>
          <p class="gs-sub">经典 Bubble Shooter · 3 关挑战</p>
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
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关胜利！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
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
  cursor: crosshair;
  touch-action: none;
}
</style>
