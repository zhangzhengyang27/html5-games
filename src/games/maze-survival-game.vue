<script setup>
/**
 * 迷宫生存 — 随机迷宫探索逃生
 * DFS 回溯生成迷宫、战争迷雾、钥匙收集、幽灵敌人、陷阱、120 秒限时。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:maze-survival-game-best'
const W = 480
const H = 440
const CELL = 20
const N = 10 // 10x10 单元格
const SIZE = 2 * N + 1 // 21x21 网格
const VIEW_R = 4.2
const TIME_LIMIT = 120
const MAZE_X = (W - SIZE * CELL) / 2
const MAZE_Y = (H - SIZE * CELL) / 2

const canvasRef = ref(null)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const hp = ref(5)
const maxHp = ref(5)
const keysCollected = ref(0)
const timeLeft = ref(TIME_LIMIT)

let ctx = null
let raf = 0
let lastTs = 0

let grid = []
let visible = []
let explored = []
let player = null
let enemies = []
let items = []
let traps = []
let particles = []
let keys = {}
let elapsed = 0
let exitOpen = false

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

/* ─── DFS 迷宫生成 ─── */
function genMaze() {
  grid = []
  for (let y = 0; y < SIZE; y++) {
    grid[y] = []
    for (let x = 0; x < SIZE; x++) grid[y][x] = 1
  }
  const visited = []
  for (let y = 0; y < N; y++) { visited[y] = []; for (let x = 0; x < N; x++) visited[y][x] = false }
  const stack = [[0, 0]]
  visited[0][0] = true
  grid[1][1] = 0
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1]
    const nb = []
    if (cx > 0 && !visited[cy][cx - 1]) nb.push([cx - 1, cy, -1, 0])
    if (cx < N - 1 && !visited[cy][cx + 1]) nb.push([cx + 1, cy, 1, 0])
    if (cy > 0 && !visited[cy - 1][cx]) nb.push([cx, cy - 1, 0, -1])
    if (cy < N - 1 && !visited[cy + 1][cx]) nb.push([cx, cy + 1, 0, 1])
    if (nb.length === 0) { stack.pop(); continue }
    const [nx, ny, dx, dy] = nb[Math.floor(Math.random() * nb.length)]
    visited[ny][nx] = true
    grid[2 * cy + 1 + dy][2 * cx + 1 + dx] = 0
    grid[2 * ny + 1][2 * nx + 1] = 0
    stack.push([nx, ny])
  }
  // 额外打通几面墙制造环路
  for (let i = 0; i < 5; i++) {
    const x = 1 + 2 * Math.floor(Math.random() * (N - 1)) + 1
    const y = 1 + 2 * Math.floor(Math.random() * N)
    if (grid[y] && grid[y][x] === 1) grid[y][x] = 0
  }
  for (let i = 0; i < 5; i++) {
    const x = 1 + 2 * Math.floor(Math.random() * N)
    const y = 1 + 2 * Math.floor(Math.random() * (N - 1)) + 1
    if (grid[y] && grid[y][x] === 1) grid[y][x] = 0
  }
}

function floorCells() {
  const cells = []
  for (let y = 1; y < SIZE; y += 2)
    for (let x = 1; x < SIZE; x += 2)
      if (grid[y][x] === 0) cells.push([x, y])
  return cells
}

function dist(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) }

/* ─── 视野 ─── */
function computeFOV() {
  const px = player.gx, py = player.gy
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) visible[y][x] = false
  for (let dy = -Math.ceil(VIEW_R); dy <= Math.ceil(VIEW_R); dy++) {
    for (let dx = -Math.ceil(VIEW_R); dx <= Math.ceil(VIEW_R); dx++) {
      const tx = px + dx, ty = py + dy
      if (tx < 0 || ty < 0 || tx >= SIZE || ty >= SIZE) continue
      if (dx * dx + dy * dy > VIEW_R * VIEW_R) continue
      if (lineOfSight(px, py, tx, ty)) { visible[ty][tx] = true; explored[ty][tx] = true }
    }
  }
}
function lineOfSight(x0, y0, x1, y1) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx - dy, x = x0, y = y0
  while (true) {
    if (x === x1 && y === y1) return true
    if (!(x === x0 && y === y0) && grid[y][x] === 1) return false
    const e2 = 2 * err
    if (e2 > -dy) { err -= dy; x += sx }
    if (e2 < dx) { err += dx; y += sy }
  }
}

/* ─── 重置 ─── */
function fullReset() {
  hp.value = 5; maxHp.value = 5; keysCollected.value = 0; timeLeft.value = TIME_LIMIT
  newRecord.value = false; elapsed = 0; exitOpen = false
  genMaze()
  visible = []; explored = []
  for (let y = 0; y < SIZE; y++) { visible[y] = []; explored[y] = []; for (let x = 0; x < SIZE; x++) { visible[y][x] = false; explored[y][x] = false } }
  player = { gx: 1, gy: 1, x: MAZE_X + 1 * CELL + CELL / 2, y: MAZE_Y + 1 * CELL + CELL / 2, r: 7, speed: 2.6, invincible: 0, hurtFx: 0 }
  // 实体
  const cells = floorCells().filter(c => dist(c, [1, 1]) > 4)
  shuffle(cells)
  // 钥匙 3 把
  items = []
  for (let i = 0; i < 3 && cells.length > 0; i++) {
    const [x, y] = cells.pop()
    items.push({ gx: x, gy: y, type: 'key', collected: false })
  }
  // 血包 3 个
  for (let i = 0; i < 3 && cells.length > 0; i++) {
    const [x, y] = cells.pop()
    items.push({ gx: x, gy: y, type: 'health', collected: false })
  }
  // 陷阱 5 个
  traps = []
  for (let i = 0; i < 5 && cells.length > 0; i++) {
    const [x, y] = cells.pop()
    traps.push({ gx: x, gy: y, triggered: false })
  }
  // 敌人 4 个幽灵
  enemies = []
  for (let i = 0; i < 4 && cells.length > 0; i++) {
    const [x, y] = cells.pop()
    enemies.push({
      gx: x, gy: y, x: MAZE_X + x * CELL + CELL / 2, y: MAZE_Y + y * CELL + CELL / 2,
      dir: Math.floor(Math.random() * 4), speed: 1.2, moveCd: 0, chasing: false, phase: Math.random() * Math.PI * 2,
    })
  }
  particles = []
  computeFOV()
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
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

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  const score = win ? Math.ceil(timeLeft.value) + keysCollected.value * 10 + hp.value * 5 : 0
  if (score > best.value) { best.value = score; newRecord.value = true; writeBest(best.value) }
  play(win ? 'win' : 'gameover')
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

function isWall(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= SIZE || gy >= SIZE) return true
  return grid[gy][gx] === 1
}

function update(dt) {
  elapsed += dt * 16.67 / 1000
  timeLeft.value = Math.max(0, TIME_LIMIT - elapsed)
  if (timeLeft.value <= 0) { finish(false); return }

  const p = player
  if (p.invincible > 0) p.invincible -= dt
  if (p.hurtFx > 0) p.hurtFx -= dt

  // 玩家移动（连续像素 + AABB 碰撞）
  let vx = 0, vy = 0
  if (keys['w'] || keys['arrowup']) vy = -1
  if (keys['s'] || keys['arrowdown']) vy = 1
  if (keys['a'] || keys['arrowleft']) vx = -1
  if (keys['d'] || keys['arrowright']) vx = 1
  if (vx !== 0 && vy !== 0) { vx *= 0.707; vy *= 0.707 }
  const spd = p.speed * dt
  // X
  p.x += vx * spd
  if (collidesPlayer(p.x, p.y)) p.x -= vx * spd
  // Y
  p.y += vy * spd
  if (collidesPlayer(p.x, p.y)) p.y -= vy * spd
  // 更新网格坐标
  p.gx = Math.floor((p.x - MAZE_X) / CELL)
  p.gy = Math.floor((p.y - MAZE_Y) / CELL)
  computeFOV()

  // 道具拾取
  for (const it of items) {
    if (it.collected) continue
    if (it.gx === p.gx && it.gy === p.gy) {
      it.collected = true
      if (it.type === 'key') {
        keysCollected.value++
        spawnText(p.x, p.y - 10, '钥匙!', '#fbbf24')
        play('coin')
        if (keysCollected.value >= 3) { exitOpen = true; spawnText(p.x, p.y - 20, '出口已开启!', '#38bdf8'); play('select') }
      } else {
        hp.value = Math.min(maxHp.value, hp.value + 2)
        spawnText(p.x, p.y - 10, '+2 HP', '#4ade80')
        play('eat')
      }
      spawnParticles(p.x, p.y, it.type === 'key' ? '#fbbf24' : '#4ade80', 8)
    }
  }

  // 陷阱
  for (const tr of traps) {
    if (tr.triggered) continue
    if (tr.gx === p.gx && tr.gy === p.gy && p.invincible <= 0) {
      tr.triggered = true
      hurtPlayer(1)
      if (status.value !== 'running') return
      spawnParticles(p.x, p.y, '#ef4444', 10)
    }
  }

  // 出口
  if (exitOpen && p.gx === SIZE - 2 && p.gy === SIZE - 2) {
    finish(true)
    return
  }

  // 敌人 AI
  for (const e of enemies) {
    e.phase += 0.08 * dt
    e.moveCd -= dt
    if (e.moveCd > 0) continue
    e.moveCd = 8
    const dx = p.gx - e.gx, dy = p.gy - e.gy
    const distMan = Math.abs(dx) + Math.abs(dy)
    e.chasing = distMan <= 6 && lineOfSight(e.gx, e.gy, p.gx, p.gy)
    let dirs
    if (e.chasing) {
      // 追击：优先距离大的轴
      if (Math.abs(dx) > Math.abs(dy)) dirs = dx > 0 ? [1, 0, 0, 1, 0, -1] : [3, 0, 0, 1, 0, -1]
      else dirs = dy > 0 ? [2, 0, 1, 0, 3, 0] : [0, 0, 1, 0, 3, 0]
      // dirs 是 [首选x,首选y, 次选x,次选y, 第三x,第三y]
      dirs = [[dx > 0 ? 1 : dx < 0 ? -1 : 0, dy > 0 ? 1 : dy < 0 ? -1 : 0]]
      if (Math.abs(dx) >= Math.abs(dy)) dirs.push([dx > 0 ? 1 : dx < 0 ? -1 : 0, 0], [0, dy > 0 ? 1 : dy < 0 ? -1 : 0])
      else dirs.push([0, dy > 0 ? 1 : dy < 0 ? -1 : 0], [dx > 0 ? 1 : dx < 0 ? -1 : 0, 0])
    } else {
      // 巡逻：当前方向，撞墙随机转
      const cur = [[0, -1], [1, 0], [0, 1], [-1, 0]][e.dir]
      dirs = [cur]
      if (Math.random() < 0.3) {
        const alt = [[0, -1], [1, 0], [0, 1], [-1, 0]][Math.floor(Math.random() * 4)]
        dirs = [alt, cur]
      }
    }
    let moved = false
    for (const [mdx, mdy] of dirs) {
      if (mdx === 0 && mdy === 0) continue
      const nx = e.gx + mdx, ny = e.gy + mdy
      if (!isWall(nx, ny)) {
        e.gx = nx; e.gy = ny
        e.dir = mdx > 0 ? 1 : mdx < 0 ? 3 : mdy > 0 ? 2 : 0
        moved = true
        break
      }
    }
    if (!moved && !e.chasing) e.dir = Math.floor(Math.random() * 4)
    // 平滑移动到目标格中心
    const tx = MAZE_X + e.gx * CELL + CELL / 2
    const ty = MAZE_Y + e.gy * CELL + CELL / 2
    e.x += (tx - e.x) * 0.2 * dt
    e.y += (ty - e.y) * 0.2 * dt
    // 接触伤害
    if (p.invincible <= 0 && Math.abs(e.x - p.x) < 12 && Math.abs(e.y - p.y) < 12) {
      hurtPlayer(1)
      if (status.value !== 'running') return
    }
  }

  // 粒子
  for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 0.1 * dt; pt.life -= dt }
  particles = particles.filter(pt => pt.life > 0)
}

function collidesPlayer(px, py) {
  const r = player.r - 1
  const corners = [[px - r, py - r], [px + r, py - r], [px - r, py + r], [px + r, py + r]]
  for (const [cx, cy] of corners) {
    const gx = Math.floor((cx - MAZE_X) / CELL)
    const gy = Math.floor((cy - MAZE_Y) / CELL)
    if (isWall(gx, gy)) return true
  }
  return false
}

function hurtPlayer(dmg) {
  if (player.invincible > 0) return
  hp.value -= dmg
  player.invincible = 50
  player.hurtFx = 15
  play('hit')
  spawnParticles(player.x, player.y, '#f87171', 6)
  if (hp.value <= 0) { hp.value = 0; finish(false) }
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1 + Math.random() * 2
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.5, life: 20 + Math.random() * 15, maxLife: 35, color, size: 2 + Math.random() * 2 })
  }
}
function spawnText(x, y, text, color) {
  particles.push({ x, y, vx: 0, vy: -1, life: 45, maxLife: 45, text, color, size: 11 })
}

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#060d18')
  bg.addColorStop(1, '#030610')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.save()
  // 迷宫瓦片
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!explored[y][x]) continue
      const vis = visible[y][x]
      const px = MAZE_X + x * CELL, py = MAZE_Y + y * CELL
      if (grid[y][x] === 1) {
        ctx.fillStyle = vis ? '#1e3a5f' : '#0d1a2e'
        ctx.fillRect(px, py, CELL, CELL)
        ctx.fillStyle = vis ? '#2a5080' : '#122038'
        ctx.fillRect(px, py, CELL, 3)
      } else {
        ctx.fillStyle = vis ? '#0c1a2e' : '#060d18'
        ctx.fillRect(px, py, CELL, CELL)
        if (vis && (x + y) % 4 === 0) {
          ctx.fillStyle = '#0f2038'
          ctx.fillRect(px + 6, py + 8, 2, 2)
          ctx.fillRect(px + 12, py + 14, 2, 2)
        }
      }
    }
  }

  // 陷阱（仅可见时显示）
  for (const tr of traps) {
    if (tr.triggered || !visible[tr.gy][tr.gx]) continue
    const px = MAZE_X + tr.gx * CELL, py = MAZE_Y + tr.gy * CELL
    ctx.fillStyle = 'rgba(239,68,68,0.25)'
    ctx.fillRect(px + 3, py + 3, CELL - 6, CELL - 6)
    ctx.strokeStyle = 'rgba(239,68,68,0.5)'
    ctx.lineWidth = 1
    ctx.strokeRect(px + 5, py + 5, CELL - 10, CELL - 10)
    // 尖刺
    ctx.fillStyle = 'rgba(239,68,68,0.6)'
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.moveTo(px + 5 + i * 5, py + CELL - 5)
      ctx.lineTo(px + 7.5 + i * 5, py + 7)
      ctx.lineTo(px + 10 + i * 5, py + CELL - 5)
      ctx.fill()
    }
  }

  // 道具
  for (const it of items) {
    if (it.collected || !visible[it.gy][it.gx]) continue
    const cx = MAZE_X + it.gx * CELL + CELL / 2
    const cy = MAZE_Y + it.gy * CELL + CELL / 2 + Math.sin(Date.now() / 300 + it.gx) * 2
    ctx.save()
    if (it.type === 'key') {
      ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 10
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath(); ctx.arc(cx - 2, cy, 4, 0, Math.PI * 2); ctx.fill()
      ctx.fillRect(cx, cy - 1.5, 7, 3)
      ctx.fillRect(cx + 4, cy + 1.5, 2, 3)
    } else {
      ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 10
      ctx.fillStyle = '#22c55e'
      ctx.fillRect(cx - 5, cy - 2, 10, 4)
      ctx.fillRect(cx - 2, cy - 5, 4, 10)
    }
    ctx.restore()
  }

  // 出口
  {
    const ex = SIZE - 2, ey = SIZE - 2
    if (explored[ey][ex]) {
      const px = MAZE_X + ex * CELL, py = MAZE_Y + ey * CELL
      ctx.save()
      if (exitOpen) {
        ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 14
        ctx.fillStyle = '#38bdf8'
        ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4)
        ctx.fillStyle = '#060d18'
        ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'
        ctx.fillText('出', px + CELL / 2, py + CELL / 2 + 4)
      } else {
        ctx.fillStyle = 'rgba(56,189,248,0.2)'
        ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4)
        ctx.strokeStyle = 'rgba(56,189,248,0.4)'; ctx.lineWidth = 1
        ctx.strokeRect(px + 4, py + 4, CELL - 8, CELL - 8)
        ctx.fillStyle = 'rgba(56,189,248,0.5)'
        ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'
        ctx.fillText('🔒', px + CELL / 2, py + CELL / 2 + 3)
      }
      ctx.restore()
    }
  }

  // 敌人（幽灵）
  for (const e of enemies) {
    if (!visible[e.gy][e.gx]) continue
    ctx.save()
    const floatY = Math.sin(e.phase) * 2
    ctx.shadowColor = e.chasing ? '#ef4444' : '#a78bfa'
    ctx.shadowBlur = 10
    ctx.fillStyle = e.chasing ? '#dc2626' : '#7c3aed'
    ctx.globalAlpha = 0.85
    // 幽灵身体
    ctx.beginPath()
    ctx.arc(e.x, e.y + floatY - 2, 7, Math.PI, 0)
    ctx.lineTo(e.x + 7, e.y + floatY + 5)
    // 波浪底
    for (let i = 0; i < 3; i++) {
      ctx.quadraticCurveTo(e.x + 7 - i * 5 - 2.5, e.y + floatY + 8, e.x + 7 - (i + 1) * 5, e.y + floatY + 5)
    }
    ctx.closePath()
    ctx.fill()
    // 眼睛
    ctx.globalAlpha = 1
    ctx.fillStyle = '#fff'
    ctx.beginPath(); ctx.arc(e.x - 2.5, e.y + floatY - 3, 2, 0, Math.PI * 2); ctx.arc(e.x + 2.5, e.y + floatY - 3, 2, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#000'
    ctx.beginPath(); ctx.arc(e.x - 2.5, e.y + floatY - 3, 1, 0, Math.PI * 2); ctx.arc(e.x + 2.5, e.y + floatY - 3, 1, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }

  // 玩家
  {
    const p = player
    ctx.save()
    if (p.hurtFx > 0 && Math.floor(p.hurtFx / 2) % 2 === 0) ctx.globalAlpha = 0.4
    else if (p.invincible > 0 && Math.floor(p.invincible / 3) % 2 === 0) ctx.globalAlpha = 0.6
    ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 12
    ctx.fillStyle = '#38bdf8'
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill()
    // 内部
    ctx.fillStyle = '#bae6fd'
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r - 3, 0, Math.PI * 2); ctx.fill()
    // 眼睛
    ctx.fillStyle = '#060d18'
    ctx.beginPath(); ctx.arc(p.x - 2, p.y - 1, 1.2, 0, Math.PI * 2); ctx.arc(p.x + 2, p.y - 1, 1.2, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }

  // 粒子
  for (const pt of particles) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife)
    if (pt.text) {
      ctx.fillStyle = pt.color; ctx.font = `bold ${pt.size}px monospace`; ctx.textAlign = 'center'
      ctx.fillText(pt.text, pt.x, pt.y)
    } else {
      ctx.fillStyle = pt.color
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
  }

  ctx.restore()

  // 战争迷雾覆盖（未探索区域全黑）
  ctx.save()
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (explored[y][x] && visible[y][x]) continue
      const px = MAZE_X + x * CELL, py = MAZE_Y + y * CELL
      ctx.fillStyle = explored[y][x] ? 'rgba(3,6,16,0.55)' : 'rgba(3,6,16,0.95)'
      ctx.fillRect(px, py, CELL, CELL)
    }
  }
  ctx.restore()

  // 小地图
  drawMinimap()

  // 计时器（画布上）
  ctx.save()
  const t = Math.ceil(timeLeft.value)
  const mm = String(Math.floor(t / 60)).padStart(2, '0')
  const ss = String(t % 60).padStart(2, '0')
  ctx.fillStyle = t <= 15 ? '#ef4444' : '#38bdf8'
  ctx.font = 'bold 16px monospace'
  ctx.textAlign = 'center'
  ctx.shadowColor = t <= 15 ? '#ef4444' : '#38bdf8'
  ctx.shadowBlur = 8
  ctx.fillText(`${mm}:${ss}`, W / 2, 22)
  ctx.restore()
}

function drawMinimap() {
  const scale = 4
  const mw = SIZE * scale, mh = SIZE * scale
  const mx = W - mw - 10, my = 10
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!explored[y][x]) continue
      ctx.fillStyle = grid[y][x] === 1 ? '#1e3a5f' : '#0c1a2e'
      ctx.fillRect(mx + x * scale, my + y * scale, scale, scale)
    }
  }
  // 钥匙
  for (const it of items) {
    if (it.collected || !explored[it.gy][it.gx]) continue
    ctx.fillStyle = it.type === 'key' ? '#fbbf24' : '#4ade80'
    ctx.fillRect(mx + it.gx * scale, my + it.gy * scale, scale, scale)
  }
  // 出口
  if (explored[SIZE - 2][SIZE - 2]) {
    ctx.fillStyle = exitOpen ? '#38bdf8' : '#475569'
    ctx.fillRect(mx + (SIZE - 2) * scale - 1, my + (SIZE - 2) * scale - 1, scale + 2, scale + 2)
  }
  // 玩家
  ctx.fillStyle = '#fff'
  ctx.fillRect(mx + player.gx * scale - 1, my + player.gy * scale - 1, scale + 2, scale + 2)
  ctx.restore()
}

/* ─── 输入 ─── */
function onKeyDown(e) {
  const k = e.key.toLowerCase()
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault()
  keys[k] = true
  if (k === 'escape') togglePause()
}
function onKeyUp(e) { keys[e.key.toLowerCase()] = false }
function onGlobalKey(e) {
  if (e.key === 'Enter' && (status.value === 'idle' || status.value === 'over' || status.value === 'won')) start()
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  fullReset()
  status.value = 'idle'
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
    title="迷宫生存"
    :ratio="1.1"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#38bdf8"
    instructions="WASD / 方向键移动 · 收集 3 把钥匙开启出口 · 120 秒内逃生 · ESC 暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--life">HP <b>{{ '♥'.repeat(hp) }}{{ '♡'.repeat(maxHp - hp) }}</b></span>
      <span class="gs-chip">钥匙 <b>{{ keysCollected }}/3</b></span>
      <span class="gs-chip" :class="{ 'gs-chip--accent': timeLeft <= 15 }">时间 <b>{{ Math.ceil(timeLeft) }}s</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在随机生成的迷宫中收集 <span style="color:#fbbf24">3 把钥匙</span>，开启右下角出口，在 <span style="color:#38bdf8">120 秒</span>内逃生。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 或方向键移动</li>
          <li><kbd>ESC</kbd> 暂停</li>
        </ul>
        <h3>危险</h3>
        <ul>
          <li><span style="color:#7c3aed">幽灵</span> — 巡逻，发现你后会追击</li>
          <li><span style="color:#ef4444">陷阱</span> — 踩到扣血，注意地面尖刺</li>
          <li>战争迷雾 — 只能看到视野范围内的区域</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🗝️</div>
          <h2 class="gs-title">迷宫生存</h2>
          <p class="gs-sub">随机迷宫 · 钥匙收集 · 限时逃生</p>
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
          <h2 class="gs-title gs-title--lose">{{ timeLeft <= 0 ? '时间到！' : '你死了' }}</h2>
          <p class="gs-score">钥匙 <b>{{ keysCollected }}/3</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">逃生成功！</h2>
          <p class="gs-score">剩余 <b>{{ Math.ceil(timeLeft) }}秒</b></p>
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
  touch-action: none;
}
</style>
