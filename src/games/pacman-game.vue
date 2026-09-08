<script setup>
/**
 * 吃豆人 — 经典 Pac-Man
 * 28×31 迷宫、4 幽灵 AI（追逐/散射/害怕）、能量豆反击、3 关 3 命。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:pacman-game-best'
const W = 448
const H = 520
const TILE = 16
const COLS = 28
const ROWS = 31
const MAZE_Y = 24 // 顶部 HUD 高度

// 迷宫：# 墙 . 豆 o 能量豆 ' ' 空(幽灵屋/通道) - 幽灵屋门
const MAZE_RAW = [
  '############################',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#o####.#####.##.#####.####o#',
  '#.####.#####.##.#####.####.#',
  '#..........................#',
  '#.####.##.########.##.####.#',
  '#.####.##.########.##.####.#',
  '#......##....##....##......#',
  '######.##### ## #####.######',
  '     #.##### ## #####.#     ',
  '     #.##          ##.#     ',
  '     #.## ###--### ##.#     ',
  '######.## #      # ##.######',
  '      #   #      #   #      ',
  '######.## #      # ##.######',
  '     #.## ######## ##.#     ',
  '     #.##          ##.#     ',
  '     #.## ######## ##.#     ',
  '######.## ######## ##.######',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#.####.#####.##.#####.####.#',
  '#o..##.......  .......##..o#',
  '###.##.##.########.##.##.###',
  '###.##.##.########.##.##.###',
  '#......##....##....##......#',
  '#.##########.##.##########.#',
  '#.##########.##.##########.#',
  '#..........................#',
  '############################',
]

// 解析迷宫
let maze = [] // 0=空 1=墙 2=豆 3=能量豆 4=门
let dotsTotal = 0
function parseMaze() {
  maze = []
  dotsTotal = 0
  for (let r = 0; r < ROWS; r++) {
    maze[r] = []
    const row = MAZE_RAW[r] || ''
    for (let c = 0; c < COLS; c++) {
      const ch = row[c] || ' '
      if (ch === '#') maze[r][c] = 1
      else if (ch === '.') { maze[r][c] = 2; dotsTotal++ }
      else if (ch === 'o') { maze[r][c] = 3; dotsTotal++ }
      else if (ch === '-') maze[r][c] = 4
      else maze[r][c] = 0
    }
  }
}

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const level = ref(1)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0

// 玩家
let player = null
// 幽灵
let ghosts = []
// 游戏状态
let frightTimer = 0 // 害怕剩余帧
let ghostEatScore = 200 // 当前吃幽灵得分
let modeTimer = 0
let modeIndex = 0
const MODE_SCHEDULE = [
  { mode: 'scatter', dur: 420 }, // 7s
  { mode: 'chase', dur: 1200 },   // 20s
  { mode: 'scatter', dur: 420 },
  { mode: 'chase', dur: 1200 },
  { mode: 'scatter', dur: 300 },
  { mode: 'chase', dur: Infinity },
]
let dotsEaten = 0
let mouthPhase = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function tileAt(c, r) {
  if (r < 0 || r >= ROWS) return 1
  // 隧道左右穿越
  if (c < 0) c = COLS - 1
  if (c >= COLS) c = 0
  return maze[r][c]
}

function isWall(c, r, forGhost = false) {
  const t = tileAt(c, r)
  if (t === 1) return true
  if (forGhost && t === 4) return false // 幽灵可过门
  if (!forGhost && t === 4) return true // 玩家不能过门
  return false
}

function createPlayer() {
  return {
    x: 13.5 * TILE, // 中心列
    y: (23 + 0.5) * TILE + MAZE_Y,
    dir: { x: 0, y: 0 },
    nextDir: { x: 0, y: 0 },
    speed: 1.6 + level.value * 0.15,
    alive: true,
    deathTimer: 0,
  }
}

function createGhost(name, color, startC, startR, scatterC, scatterR) {
  return {
    name,
    color,
    x: (startC + 0.5) * TILE,
    y: (startR + 0.5) * TILE + MAZE_Y,
    dir: { x: 0, y: -1 },
    speed: 1.3 + level.value * 0.1,
    state: 'house', // house | leaving | active | eaten
    scatter: { c: scatterC, r: scatterR },
    houseTimer: name === 'blinky' ? 0 : (name === 'pinky' ? 120 : name === 'inky' ? 300 : 480),
    eaten: false,
  }
}

function fullReset() {
  score.value = 0
  lives.value = 3
  level.value = 1
  newRecord.value = false
  parseMaze()
  dotsEaten = 0
  resetLevel()
}

function resetLevel() {
  parseMaze()
  dotsEaten = 0
  frightTimer = 0
  ghostEatScore = 200
  modeTimer = 0
  modeIndex = 0
  player = createPlayer()
  ghosts = [
    createGhost('blinky', '#ef4444', 13, 11, 25, 0),
    createGhost('pinky', '#f472b6', 13, 14, 2, 0),
    createGhost('inky', '#22d3ee', 11, 14, 27, 30),
    createGhost('clyde', '#fb923c', 15, 14, 0, 30),
  ]
}

function resetPositions() {
  player = createPlayer()
  ghosts = [
    createGhost('blinky', '#ef4444', 13, 11, 25, 0),
    createGhost('pinky', '#f472b6', 13, 14, 2, 0),
    createGhost('inky', '#22d3ee', 11, 14, 27, 30),
    createGhost('clyde', '#fb923c', 15, 14, 0, 30),
  ]
  frightTimer = 0
  ghostEatScore = 200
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

/* ─── 移动逻辑 ─── */
function canMove(c, r, dir, forGhost) {
  const nc = c + dir.x
  const nr = r + dir.y
  return !isWall(nc, nr, forGhost)
}

function atTileCenter(entity) {
  const cx = (Math.floor(entity.x / TILE) + 0.5) * TILE
  const cy = (Math.floor((entity.y - MAZE_Y) / TILE) + 0.5) * TILE + MAZE_Y
  return Math.abs(entity.x - cx) < 1.5 && Math.abs(entity.y - cy) < 1.5
}

function snapToCenter(entity) {
  const c = Math.floor(entity.x / TILE)
  const r = Math.floor((entity.y - MAZE_Y) / TILE)
  entity.x = (c + 0.5) * TILE
  entity.y = (r + 0.5) * TILE + MAZE_Y
}

function moveEntity(entity, dt, _forGhost) {
  const speed = entity.speed * dt
  entity.x += entity.dir.x * speed
  entity.y += entity.dir.y * speed
  // 隧道穿越
  if (entity.x < -TILE / 2) entity.x = W + TILE / 2
  if (entity.x > W + TILE / 2) entity.x = -TILE / 2
}

/* ─── 玩家更新 ─── */
function updatePlayer(dt) {
  if (!player.alive) {
    player.deathTimer -= dt
    if (player.deathTimer <= 0) {
      lives.value--
      if (lives.value <= 0) {
        finish(false)
        return
      }
      resetPositions()
    }
    return
  }

  mouthPhase += dt * 0.3

  // 尝试应用缓冲方向
  if (player.nextDir.x !== 0 || player.nextDir.y !== 0) {
    const c = Math.floor(player.x / TILE)
    const r = Math.floor((player.y - MAZE_Y) / TILE)
    if (atTileCenter(player) && canMove(c, r, player.nextDir, false)) {
      snapToCenter(player)
      player.dir = { ...player.nextDir }
      player.nextDir = { x: 0, y: 0 }
    }
  }

  // 检查前方是否撞墙
  const c = Math.floor(player.x / TILE)
  const r = Math.floor((player.y - MAZE_Y) / TILE)
  if (atTileCenter(player) && !canMove(c, r, player.dir, false)) {
    snapToCenter(player)
    player.dir = { x: 0, y: 0 }
  }

  moveEntity(player, dt, false)

  // 吃豆
  const pc = Math.floor(player.x / TILE)
  const pr = Math.floor((player.y - MAZE_Y) / TILE)
  if (pr >= 0 && pr < ROWS && pc >= 0 && pc < COLS) {
    const t = maze[pr][pc]
    if (t === 2) {
      maze[pr][pc] = 0
      dotsEaten++
      score.value += 10
      play('eat')
    } else if (t === 3) {
      maze[pr][pc] = 0
      dotsEaten++
      score.value += 50
      frightTimer = 360 - level.value * 30 // 害怕时间随关卡减少
      ghostEatScore = 200
      for (const g of ghosts) {
        if (g.state === 'active') {
          g.state = 'frightened'
          // 反向
          g.dir = { x: -g.dir.x, y: -g.dir.y }
        }
      }
      play('coin')
    }
  }

  // 检查过关
  if (dotsEaten >= dotsTotal) {
    if (level.value >= 3) {
      finish(true)
    } else {
      level.value++
      score.value += 500
      play('win')
      resetLevel()
    }
  }
}

/* ─── 幽灵 AI ─── */
function getGhostTarget(g) {
  const pc = Math.floor(player.x / TILE)
  const pr = Math.floor((player.y - MAZE_Y) / TILE)
  const currentMode = frightTimer > 0 ? 'frightened' : MODE_SCHEDULE[modeIndex].mode

  if (g.state === 'eaten') return { c: 13, r: 13 } // 回幽灵屋
  if (currentMode === 'scatter') return g.scatter
  if (currentMode === 'frightened') return null // 随机

  switch (g.name) {
    case 'blinky':
      return { c: pc, r: pr }
    case 'pinky':
      return { c: pc + player.dir.x * 4, r: pr + player.dir.y * 4 }
    case 'inky': {
      const blinky = ghosts[0]
      const bc = Math.floor(blinky.x / TILE)
      const br = Math.floor((blinky.y - MAZE_Y) / TILE)
      const midC = pc + player.dir.x * 2
      const midR = pr + player.dir.y * 2
      return { c: midC * 2 - bc, r: midR * 2 - br }
    }
    case 'clyde': {
      const dist = Math.hypot(g.x - player.x, g.y - player.y)
      if (dist > 8 * TILE) return { c: pc, r: pr }
      return g.scatter
    }
  }
  return { c: pc, r: pr }
}

function chooseGhostDirection(g) {
  const c = Math.floor(g.x / TILE)
  const r = Math.floor((g.y - MAZE_Y) / TILE)
  const target = getGhostTarget(g)
  const currentMode = frightTimer > 0 ? 'frightened' : MODE_SCHEDULE[modeIndex].mode

  const dirs = [
    { x: 0, y: -1 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 0 },
  ]

  // 害怕模式随机
  if (currentMode === 'frightened' && g.state === 'frightened') {
    const valid = dirs.filter(d => canMove(c, r, d, true) && !(d.x === -g.dir.x && d.y === -g.dir.y))
    if (valid.length > 0) {
      g.dir = valid[Math.floor(Math.random() * valid.length)]
      return
    }
  }

  let best = null
  let bestDist = Infinity
  for (const d of dirs) {
    // 不能反向
    if (d.x === -g.dir.x && d.y === -g.dir.y) continue
    if (!canMove(c, r, d, true)) continue
    const nc = c + d.x
    const nr = r + d.y
    let dist
    if (target) {
      dist = (nc - target.c) ** 2 + (nr - target.r) ** 2
    } else {
      dist = Math.random() * 100
    }
    if (dist < bestDist) {
      bestDist = dist
      best = d
    }
  }
  if (best) g.dir = best
}

function updateGhosts(dt) {
  // 模式计时
  if (frightTimer > 0) {
    frightTimer -= dt
    if (frightTimer <= 0) {
      for (const g of ghosts) {
        if (g.state === 'frightened') g.state = 'active'
      }
    }
  } else {
    modeTimer += dt
    if (modeTimer >= MODE_SCHEDULE[modeIndex].dur && modeIndex < MODE_SCHEDULE.length - 1) {
      modeIndex++
      modeTimer = 0
      // 切换模式时反向
      for (const g of ghosts) {
        if (g.state === 'active') g.dir = { x: -g.dir.x, y: -g.dir.y }
      }
    }
  }

  for (const g of ghosts) {
    // 幽灵屋等待
    if (g.state === 'house') {
      g.houseTimer -= dt
      if (g.houseTimer <= 0) {
        g.state = 'leaving'
      }
      continue
    }

    // 离开幽灵屋
    if (g.state === 'leaving') {
      const targetX = 13.5 * TILE
      const targetY = (11.5) * TILE + MAZE_Y
      const dx = targetX - g.x
      const dy = targetY - g.y
      const dist = Math.hypot(dx, dy)
      if (dist < 2) {
        g.state = 'active'
        g.x = targetX
        g.y = targetY
        g.dir = { x: Math.random() > 0.5 ? 1 : -1, y: 0 }
      } else {
        g.x += (dx / dist) * g.speed * 0.7 * dt
        g.y += (dy / dist) * g.speed * 0.7 * dt
      }
      continue
    }

    // 被吃后回屋
    if (g.state === 'eaten') {
      const targetX = 13.5 * TILE
      const targetY = 13.5 * TILE + MAZE_Y
      if (atTileCenter(g)) {
        chooseGhostDirection(g)
      }
      const speed = g.speed * 2 * dt
      g.x += g.dir.x * speed
      g.y += g.dir.y * speed
      // 到达幽灵屋
      if (Math.abs(g.x - targetX) < 8 && Math.abs(g.y - targetY) < 16) {
        g.state = 'leaving'
        g.houseTimer = 60
      }
      continue
    }

    // 正常/害怕移动
    if (atTileCenter(g)) {
      snapToCenter(g)
      chooseGhostDirection(g)
    }
    const speedMult = g.state === 'frightened' ? 0.6 : 1
    g.x += g.dir.x * g.speed * speedMult * dt
    g.y += g.dir.y * g.speed * speedMult * dt
    // 隧道
    if (g.x < -TILE / 2) g.x = W + TILE / 2
    if (g.x > W + TILE / 2) g.x = -TILE / 2
  }

  // 碰撞检测
  if (player.alive) {
    for (const g of ghosts) {
      if (g.state === 'house' || g.state === 'leaving' || g.state === 'eaten') continue
      const dist = Math.hypot(g.x - player.x, g.y - player.y)
      if (dist < TILE * 0.7) {
        if (g.state === 'frightened') {
          g.state = 'eaten'
          score.value += ghostEatScore
          ghostEatScore *= 2
          play('score')
        } else {
          player.alive = false
          player.deathTimer = 60
          play('hit')
        }
      }
    }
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
  updatePlayer(dt)
  if (status.value === 'running') updateGhosts(dt)
}

/* ─── 绘制 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  drawMaze()
  drawPlayer()
  drawGhosts()
}

function drawMaze() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = maze[r][c]
      const x = c * TILE
      const y = r * TILE + MAZE_Y
      if (t === 1) {
        // 墙壁
        ctx.save()
        ctx.shadowColor = '#1d4ed8'
        ctx.shadowBlur = 4
        ctx.fillStyle = '#1e3a8a'
        ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2)
        ctx.fillStyle = '#3b82f6'
        ctx.fillRect(x + 2, y + 2, TILE - 4, 2)
        ctx.fillRect(x + 2, y + 2, 2, TILE - 4)
        ctx.restore()
      } else if (t === 2) {
        // 豆子
        ctx.fillStyle = '#fbbf24'
        ctx.beginPath()
        ctx.arc(x + TILE / 2, y + TILE / 2, 2, 0, Math.PI * 2)
        ctx.fill()
      } else if (t === 3) {
        // 能量豆
        const pulse = 3 + Math.sin(Date.now() / 150) * 1.5
        ctx.save()
        ctx.shadowColor = '#facc15'
        ctx.shadowBlur = 10
        ctx.fillStyle = '#facc15'
        ctx.beginPath()
        ctx.arc(x + TILE / 2, y + TILE / 2, pulse, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      } else if (t === 4) {
        // 幽灵屋门
        ctx.fillStyle = '#f472b6'
        ctx.fillRect(x, y + TILE / 2 - 2, TILE, 4)
      }
    }
  }
}

function drawPlayer() {
  if (!player) return
  const px = player.x
  const py = player.y

  if (!player.alive) {
    // 死亡动画
    const prog = 1 - player.deathTimer / 60
    ctx.save()
    ctx.shadowColor = '#facc15'
    ctx.shadowBlur = 12
    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    const angle = prog * Math.PI
    ctx.arc(px, py, TILE * 0.45, angle, Math.PI * 2 - angle)
    ctx.lineTo(px, py)
    ctx.fill()
    ctx.restore()
    return
  }

  const mouthOpen = Math.abs(Math.sin(mouthPhase)) * 0.5 + 0.05
  let angle = 0
  if (player.dir.x === 1) angle = 0
  else if (player.dir.x === -1) angle = Math.PI
  else if (player.dir.y === -1) angle = -Math.PI / 2
  else if (player.dir.y === 1) angle = Math.PI / 2

  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(angle)
  ctx.shadowColor = '#facc15'
  ctx.shadowBlur = 14
  ctx.fillStyle = '#facc15'
  ctx.beginPath()
  ctx.arc(0, 0, TILE * 0.45, mouthOpen * Math.PI, (2 - mouthOpen) * Math.PI)
  ctx.lineTo(0, 0)
  ctx.fill()
  ctx.restore()
}

function drawGhosts() {
  for (const g of ghosts) {
    if (g.state === 'house' || g.state === 'leaving') {
      drawGhostBody(g.x, g.y, g.color, false)
      continue
    }
    if (g.state === 'eaten') {
      // 只画眼睛
      drawGhostEyes(g.x, g.y, g.dir)
      continue
    }
    const frightened = g.state === 'frightened'
    const flashing = frightTimer > 0 && frightTimer < 120 && Math.floor(frightTimer / 15) % 2 === 0
    const color = frightened ? (flashing ? '#fff' : '#1d4ed8') : g.color
    drawGhostBody(g.x, g.y, color, frightened)
  }
}

function drawGhostBody(x, y, color, frightened) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = 10
  ctx.fillStyle = color
  const r = TILE * 0.42
  ctx.beginPath()
  ctx.arc(x, y - 2, r, Math.PI, 0)
  ctx.lineTo(x + r, y + r - 2)
  // 波浪底
  const waves = 3
  const waveW = (r * 2) / waves
  for (let i = 0; i < waves; i++) {
    const wx = x + r - i * waveW
    ctx.lineTo(wx - waveW / 2, y + r - 6)
    ctx.lineTo(wx - waveW, y + r - 2)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  if (frightened) {
    // 害怕脸
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(x - 4, y - 3, 2.5, 0, Math.PI * 2)
    ctx.arc(x + 4, y - 3, 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x - 5, y + 4)
    ctx.lineTo(x - 2, y + 2)
    ctx.lineTo(x + 1, y + 4)
    ctx.lineTo(x + 4, y + 2)
    ctx.stroke()
  } else {
    drawGhostEyes(x, y, null)
  }
}

function drawGhostEyes(x, y, dir) {
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(x - 4, y - 3, 3.5, 0, Math.PI * 2)
  ctx.arc(x + 4, y - 3, 3.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1e3a8a'
  let ex = 0, ey = 0
  if (dir) { ex = dir.x * 1.5; ey = dir.y * 1.5 }
  ctx.beginPath()
  ctx.arc(x - 4 + ex, y - 3 + ey, 2, 0, Math.PI * 2)
  ctx.arc(x + 4 + ex, y - 3 + ey, 2, 0, Math.PI * 2)
  ctx.fill()
}

/* ─── 输入 ─── */
function setDirection(dx, dy) {
  if (!player || !player.alive) return
  player.nextDir = { x: dx, y: dy }
}

function onKeyDown(e) {
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); setDirection(0, -1) }
  else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); setDirection(0, 1) }
  else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); setDirection(-1, 0) }
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); setDirection(1, 0) }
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
  parseMaze()
  player = createPlayer()
  ghosts = [
    createGhost('blinky', '#ef4444', 13, 11, 25, 0),
    createGhost('pinky', '#f472b6', 13, 14, 2, 0),
    createGhost('inky', '#22d3ee', 11, 14, 27, 30),
    createGhost('clyde', '#fb923c', 15, 14, 0, 30),
  ]
  draw()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keydown', onGlobalKey)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="吃豆人"
    :ratio="448 / 520"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#facc15"
    instructions="方向键 / WASD 控制 · 空格 开始/暂停 · 吃能量豆可反吃幽灵"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>吃光迷宫中所有豆子过关，共 3 关，速度逐关递增。躲避 4 只幽灵，吃到能量豆后可短暂反吃幽灵。</p>
        <h3>幽灵</h3>
        <ul>
          <li><span style="color:#ef4444">■</span> Blinky：直接追逐</li>
          <li><span style="color:#f472b6">■</span> Pinky：预判前方 4 格</li>
          <li><span style="color:#22d3ee">■</span> Inky：复杂定位</li>
          <li><span style="color:#fb923c">■</span> Clyde：近逃远追</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 或 <kbd>WASD</kbd> 移动</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">👾</div>
          <h2 class="gs-title">吃豆人</h2>
          <p class="gs-sub">经典 Pac-Man · 3 关挑战</p>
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
  cursor: pointer;
  touch-action: none;
}
</style>
