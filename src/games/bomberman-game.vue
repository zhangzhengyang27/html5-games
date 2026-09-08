<script setup>
/**
 * 炸弹人 — 经典 Bomberman
 * 网格放炸弹、十字爆炸、道具强化、消灭敌人找出口，5 关 3 命。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:bomberman-game-best'
const W = 416
const H = 352
const TILE = 32
const COLS = 13
const ROWS = 11

// 地块类型
const T_EMPTY = 0
const T_STEEL = 1
const T_BRICK = 2
const T_EXIT = 3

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

let grid = []
let player = null
let bombs = []
let explosions = []
let powerups = []
let enemies = []
let particles = []
let exitRevealed = false
let wallPassTimer = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function genLevel(lv) {
  grid = []
  for (let r = 0; r < ROWS; r++) {
    grid[r] = []
    for (let c = 0; c < COLS; c++) {
      // 外围钢墙
      if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) {
        grid[r][c] = T_STEEL
      }
      // 交替钢墙
      else if (r % 2 === 0 && c % 2 === 0) {
        grid[r][c] = T_STEEL
      }
      // 玩家出生点周围留空
      else if ((r <= 2 && c <= 2) || (r === 1 && c === 2) || (r === 2 && c === 1)) {
        grid[r][c] = T_EMPTY
      }
      // 随机砖块
      else {
        grid[r][c] = Math.random() < 0.55 ? T_BRICK : T_EMPTY
      }
    }
  }
  // 确保出口藏在某个砖块下
  let placed = false
  const candidates = []
  for (let r = 1; r < ROWS - 1; r++) {
    for (let c = 1; c < COLS - 1; c++) {
      if (grid[r][c] === T_BRICK && (r > 3 || c > 3)) candidates.push({ r, c })
    }
  }
  if (candidates.length > 0) {
    const pick = candidates[Math.floor(Math.random() * candidates.length)]
    grid[pick.r][pick.c] = T_EXIT
    placed = true
  }
  if (!placed) {
    // 兜底：找个空位放出口
    for (let r = ROWS - 2; r > 0 && !placed; r--) {
      for (let c = COLS - 2; c > 0 && !placed; c--) {
        if (grid[r][c] === T_EMPTY) { grid[r][c] = T_EXIT; placed = true }
      }
    }
  }
  exitRevealed = false

  // 生成敌人
  enemies = []
  const enemyCount = Math.min(3 + lv, 6)
  const enemySpeed = 0.8 + lv * 0.15
  const ec = []
  for (let r = 3; r < ROWS - 1; r++) {
    for (let c = 3; c < COLS - 1; c++) {
      if (grid[r][c] === T_EMPTY) ec.push({ r, c })
    }
  }
  for (let i = 0; i < enemyCount && ec.length > 0; i++) {
    const idx = Math.floor(Math.random() * ec.length)
    const pos = ec.splice(idx, 1)[0]
    enemies.push({
      x: (pos.c + 0.5) * TILE,
      y: (pos.r + 0.5) * TILE,
      dir: { x: 0, y: 0 },
      speed: enemySpeed,
      alive: true,
      changeTimer: 0,
    })
  }
}

function createPlayer() {
  return {
    x: 1.5 * TILE,
    y: 1.5 * TILE,
    speed: 1.6,
    maxBombs: 1,
    fireRange: 1,
    wallPass: false,
    alive: true,
    deathTimer: 0,
    invulnTimer: 0,
  }
}

function fullReset() {
  score.value = 0
  lives.value = 3
  level.value = 1
  newRecord.value = false
  bombs = []
  explosions = []
  powerups = []
  particles = []
  wallPassTimer = 0
  player = createPlayer()
  genLevel(level.value)
}

function resetForDeath() {
  bombs = []
  explosions = []
  particles = []
  wallPassTimer = 0
  player = createPlayer()
  // 保留已炸出的通道，重置敌人位置
  for (const e of enemies) {
    if (e.alive) {
      let tries = 0
      while (tries < 50) {
        const r = 3 + Math.floor(Math.random() * (ROWS - 4))
        const c = 3 + Math.floor(Math.random() * (COLS - 4))
        if (grid[r] && grid[r][c] === T_EMPTY) {
          e.x = (c + 0.5) * TILE
          e.y = (r + 0.5) * TILE
          break
        }
        tries++
      }
    }
  }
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

/* ─── 碰撞检测 ─── */
function tileAt(c, r) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return T_STEEL
  return grid[r][c]
}

function isSolid(c, r, _forPlayer = false) {
  const t = tileAt(c, r)
  if (t === T_STEEL) return true
  if (t === T_BRICK || t === T_EXIT) return true
  return false
}

function canMoveTo(x, y, forPlayer = false) {
  // 检查四个角
  const margin = forPlayer ? 10 : 8
  const corners = [
    [x - margin, y - margin],
    [x + margin, y - margin],
    [x - margin, y + margin],
    [x + margin, y + margin],
  ]
  for (const [cx, cy] of corners) {
    const cc = Math.floor(cx / TILE)
    const cr = Math.floor(cy / TILE)
    if (isSolid(cc, cr, forPlayer)) return false
    // 炸弹阻挡
    for (const b of bombs) {
      if (b.c === cc && b.r === cr) return false
    }
  }
  return true
}

/* ─── 放炸弹 ─── */
function placeBomb() {
  if (!player.alive) return
  const activeBombs = bombs.filter(b => !b.exploded).length
  if (activeBombs >= player.maxBombs) return
  const c = Math.floor(player.x / TILE)
  const r = Math.floor(player.y / TILE)
  // 不能在已有炸弹上放
  if (bombs.some(b => b.c === c && b.r === r && !b.exploded)) return
  bombs.push({
    c, r,
    timer: 180, // 3秒 @60fps
    range: player.fireRange,
    exploded: false,
  })
  play('shoot')
}

/* ─── 爆炸 ─── */
function explodeBomb(bomb) {
  bomb.exploded = true
  const { c, r, range } = bomb
  const cells = [{ c, r }]
  // 四个方向
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]]
  for (const [dc, dr] of dirs) {
    for (let i = 1; i <= range; i++) {
      const nc = c + dc * i
      const nr = r + dr * i
      const t = tileAt(nc, nr)
      if (t === T_STEEL) break
      cells.push({ c: nc, r: nr })
      if (t === T_BRICK) {
        grid[nr][nc] = T_EMPTY
        score.value += 10
        // 概率掉道具
        if (Math.random() < 0.3) spawnPowerup(nc, nr)
        break
      }
      if (t === T_EXIT) {
        grid[nr][nc] = T_EMPTY
        exitRevealed = true
        // 出口位置标记
        grid[nr][nc] = T_EXIT
        break
      }
    }
  }
  // 连锁爆炸
  for (const cell of cells) {
    for (const b of bombs) {
      if (!b.exploded && b.c === cell.c && b.r === cell.r) {
        b.timer = Math.min(b.timer, 10)
      }
    }
  }
  explosions.push({ cells, timer: 30 })
  play('explode')

  // 粒子
  for (const cell of cells) {
    for (let i = 0; i < 4; i++) {
      particles.push({
        x: (cell.c + 0.5) * TILE,
        y: (cell.r + 0.5) * TILE,
        vx: (Math.random() - 0.5) * 4,
        vy: (Math.random() - 0.5) * 4,
        life: 20,
        color: '#fb923c',
      })
    }
  }
}

function spawnPowerup(c, r) {
  const types = ['fire', 'bomb', 'speed', 'wallpass']
  const type = types[Math.floor(Math.random() * types.length)]
  powerups.push({ c, r, type, bob: Math.random() * Math.PI * 2 })
}

/* ─── 更新 ─── */
function update(dt) {
  if (wallPassTimer > 0) {
    wallPassTimer -= dt
    if (wallPassTimer <= 0) player.wallPass = false
  }

  updatePlayer(dt)
  updateBombs(dt)
  updateExplosions(dt)
  updateEnemies(dt)
  updatePowerups(dt)
  updateParticles(dt)
  checkCollisions()
}

function updatePlayer(dt) {
  if (!player.alive) {
    player.deathTimer -= dt
    if (player.deathTimer <= 0) {
      lives.value--
      if (lives.value <= 0) { finish(false); return }
      resetForDeath()
    }
    return
  }
  if (player.invulnTimer > 0) player.invulnTimer -= dt

  let dx = 0, dy = 0
  if (keys.up) dy -= 1
  if (keys.down) dy += 1
  if (keys.left) dx -= 1
  if (keys.right) dx += 1

  if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707 }

  const speed = player.speed * dt
  const nx = player.x + dx * speed
  const ny = player.y + dy * speed

  // 分轴移动
  if (canMoveTo(nx, player.y, true)) player.x = nx
  if (canMoveTo(player.x, ny, true)) player.y = ny

  // 限制边界
  player.x = Math.max(TILE * 0.5, Math.min(W - TILE * 0.5, player.x))
  player.y = Math.max(TILE * 0.5, Math.min(H - TILE * 0.5, player.y))

  // 捡道具
  const pc = Math.floor(player.x / TILE)
  const pr = Math.floor(player.y / TILE)
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i]
    if (p.c === pc && p.r === pr) {
      applyPowerup(p.type)
      powerups.splice(i, 1)
      play('coin')
    }
  }

  // 检查出口
  if (exitRevealed && tileAt(pc, pr) === T_EXIT) {
    if (level.value >= 5) {
      finish(true)
    } else {
      level.value++
      score.value += 200
      play('win')
      bombs = []
      explosions = []
      powerups = []
      particles = []
      wallPassTimer = 0
      player = createPlayer()
      genLevel(level.value)
    }
  }
}

function applyPowerup(type) {
  switch (type) {
    case 'fire': player.fireRange = Math.min(player.fireRange + 1, 6); break
    case 'bomb': player.maxBombs = Math.min(player.maxBombs + 1, 6); break
    case 'speed': player.speed = Math.min(player.speed + 0.3, 3); break
    case 'wallpass': player.wallPass = true; wallPassTimer = 600; break
  }
  score.value += 50
}

function updateBombs(dt) {
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i]
    if (!b.exploded) {
      b.timer -= dt
      if (b.timer <= 0) explodeBomb(b)
    }
  }
  // 清理已爆炸的炸弹
  bombs = bombs.filter(b => !b.exploded || explosions.some(e => e.cells.some(c => c.c === b.c && c.r === b.r)))
  // 简化：爆炸后直接移除
  bombs = bombs.filter(b => !b.exploded)
}

function updateExplosions(dt) {
  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].timer -= dt
    if (explosions[i].timer <= 0) explosions.splice(i, 1)
  }
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue
    e.changeTimer -= dt
    if (e.changeTimer <= 0 || (e.dir.x === 0 && e.dir.y === 0)) {
      // 随机选方向
      const dirs = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]
      const valid = dirs.filter(d => {
        const nx = e.x + d.x * 12
        const ny = e.y + d.y * 12
        return canMoveTo(nx, ny, false)
      })
      if (valid.length > 0) {
        e.dir = valid[Math.floor(Math.random() * valid.length)]
      }
      e.changeTimer = 60 + Math.random() * 120
    }

    const nx = e.x + e.dir.x * e.speed * dt
    const ny = e.y + e.dir.y * e.speed * dt
    if (canMoveTo(nx, ny, false)) {
      e.x = nx
      e.y = ny
    } else {
      e.changeTimer = 0
      e.dir = { x: 0, y: 0 }
    }
  }
}

function updatePowerups(dt) {
  for (const p of powerups) p.bob += dt * 0.1
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
    if (p.life <= 0) particles.splice(i, 1)
  }
}

function checkCollisions() {
  if (!player.alive || player.invulnTimer > 0) return

  // 爆炸伤害玩家
  const pc = Math.floor(player.x / TILE)
  const pr = Math.floor(player.y / TILE)
  for (const exp of explosions) {
    for (const cell of exp.cells) {
      if (cell.c === pc && cell.r === pr) {
        killPlayer()
        return
      }
    }
  }

  // 敌人碰撞
  for (const e of enemies) {
    if (!e.alive) continue
    if (Math.abs(e.x - player.x) < 18 && Math.abs(e.y - player.y) < 18) {
      killPlayer()
      return
    }
  }

  // 爆炸消灭敌人
  for (const exp of explosions) {
    for (const cell of exp.cells) {
      for (const e of enemies) {
        if (!e.alive) continue
        const ec = Math.floor(e.x / TILE)
        const er = Math.floor(e.y / TILE)
        if (ec === cell.c && er === cell.r) {
          e.alive = false
          score.value += 100
          play('pop')
          for (let i = 0; i < 8; i++) {
            particles.push({
              x: e.x, y: e.y,
              vx: (Math.random() - 0.5) * 5,
              vy: (Math.random() - 0.5) * 5,
              life: 25,
              color: '#ef4444',
            })
          }
        }
      }
    }
  }
}

function killPlayer() {
  player.alive = false
  player.deathTimer = 40
  play('hit')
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
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  drawGrid()
  drawPowerups()
  drawBombs()
  drawExplosions()
  drawEnemies()
  drawPlayer()
  drawParticles()
}

function drawGrid() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = grid[r][c]
      const x = c * TILE
      const y = r * TILE
      if (t === T_STEEL) {
        ctx.save()
        ctx.shadowColor = '#64748b'
        ctx.shadowBlur = 4
        ctx.fillStyle = '#475569'
        ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2)
        ctx.fillStyle = '#64748b'
        ctx.fillRect(x + 2, y + 2, TILE - 4, 3)
        ctx.fillRect(x + 2, y + 2, 3, TILE - 4)
        ctx.restore()
      } else if (t === T_BRICK) {
        ctx.save()
        ctx.shadowColor = '#f97316'
        ctx.shadowBlur = 3
        ctx.fillStyle = '#c2410c'
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4)
        // 砖纹
        ctx.strokeStyle = '#9a3412'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x + 2, y + TILE / 2)
        ctx.lineTo(x + TILE - 2, y + TILE / 2)
        ctx.moveTo(x + TILE / 2, y + 2)
        ctx.lineTo(x + TILE / 2, y + TILE / 2)
        ctx.moveTo(x + TILE / 4, y + TILE / 2)
        ctx.lineTo(x + TILE / 4, y + TILE - 2)
        ctx.moveTo(x + TILE * 3 / 4, y + TILE / 2)
        ctx.lineTo(x + TILE * 3 / 4, y + TILE - 2)
        ctx.stroke()
        ctx.restore()
      } else if (t === T_EXIT && exitRevealed) {
        // 出口
        ctx.save()
        ctx.shadowColor = '#22c55e'
        ctx.shadowBlur = 12
        ctx.fillStyle = '#166534'
        ctx.fillRect(x + 4, y + 4, TILE - 8, TILE - 8)
        ctx.fillStyle = '#22c55e'
        ctx.font = 'bold 16px monospace'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('↓', x + TILE / 2, y + TILE / 2)
        ctx.restore()
      }
    }
  }
}

function drawBombs() {
  for (const b of bombs) {
    if (b.exploded) continue
    const x = (b.c + 0.5) * TILE
    const y = (b.r + 0.5) * TILE
    const pulse = b.timer < 60 ? (Math.sin(b.timer * 0.5) > 0 ? 1 : 0.7) : 1
    ctx.save()
    ctx.shadowColor = '#1f2937'
    ctx.shadowBlur = 8
    ctx.fillStyle = `rgba(31, 41, 55, ${pulse})`
    ctx.beginPath()
    ctx.arc(x, y, 10, 0, Math.PI * 2)
    ctx.fill()
    // 引线
    ctx.strokeStyle = '#f97316'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x + 3, y - 8)
    ctx.quadraticCurveTo(x + 8, y - 14, x + 6, y - 16)
    ctx.stroke()
    // 火花
    if (pulse > 0.8) {
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath()
      ctx.arc(x + 6, y - 16, 2.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}

function drawExplosions() {
  for (const exp of explosions) {
    const alpha = exp.timer / 30
    for (const cell of exp.cells) {
      const x = (cell.c + 0.5) * TILE
      const y = (cell.r + 0.5) * TILE
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.shadowColor = '#f97316'
      ctx.shadowBlur = 20
      const grad = ctx.createRadialGradient(x, y, 0, x, y, TILE * 0.6)
      grad.addColorStop(0, '#fef3c7')
      grad.addColorStop(0.4, '#fbbf24')
      grad.addColorStop(0.7, '#f97316')
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(x, y, TILE * 0.55, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
}

function drawPowerups() {
  for (const p of powerups) {
    const x = (p.c + 0.5) * TILE
    const y = (p.r + 0.5) * TILE + Math.sin(p.bob) * 3
    let color = '#22c55e', icon = '?'
    switch (p.type) {
      case 'fire': color = '#ef4444'; icon = 'F'; break
      case 'bomb': color = '#f97316'; icon = 'B'; break
      case 'speed': color = '#3b82f6'; icon = 'S'; break
      case 'wallpass': color = '#a855f7'; icon = 'W'; break
    }
    ctx.save()
    ctx.shadowColor = color
    ctx.shadowBlur = 10
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 11px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(icon, x, y + 1)
    ctx.restore()
  }
}

function drawEnemies() {
  for (const e of enemies) {
    if (!e.alive) continue
    ctx.save()
    ctx.shadowColor = '#ef4444'
    ctx.shadowBlur = 10
    // 身体
    ctx.fillStyle = '#dc2626'
    ctx.beginPath()
    ctx.arc(e.x, e.y - 2, 11, Math.PI, 0)
    ctx.lineTo(e.x + 11, e.y + 8)
    // 脚
    ctx.lineTo(e.x + 5, e.y + 4)
    ctx.lineTo(e.x, e.y + 8)
    ctx.lineTo(e.x - 5, e.y + 4)
    ctx.lineTo(e.x - 11, e.y + 8)
    ctx.closePath()
    ctx.fill()
    // 眼睛
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(e.x - 4, e.y - 3, 3.5, 0, Math.PI * 2)
    ctx.arc(e.x + 4, e.y - 3, 3.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1f2937'
    ctx.beginPath()
    ctx.arc(e.x - 4 + e.dir.x * 1.5, e.y - 3 + e.dir.y * 1.5, 2, 0, Math.PI * 2)
    ctx.arc(e.x + 4 + e.dir.x * 1.5, e.y - 3 + e.dir.y * 1.5, 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

function drawPlayer() {
  if (!player) return
  const blink = player.invulnTimer > 0 && Math.floor(player.invulnTimer / 5) % 2 === 0
  if (blink) return

  ctx.save()
  ctx.shadowColor = '#f97316'
  ctx.shadowBlur = 12
  // 身体
  ctx.fillStyle = '#f97316'
  ctx.beginPath()
  ctx.arc(player.x, player.y, 11, 0, Math.PI * 2)
  ctx.fill()
  // 头盔
  ctx.fillStyle = '#ea580c'
  ctx.beginPath()
  ctx.arc(player.x, player.y - 2, 11, Math.PI, 0)
  ctx.fill()
  // 眼睛
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(player.x - 3, player.y - 1, 3, 0, Math.PI * 2)
  ctx.arc(player.x + 4, player.y - 1, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1f2937'
  ctx.beginPath()
  ctx.arc(player.x - 3, player.y - 1, 1.5, 0, Math.PI * 2)
  ctx.arc(player.x + 4, player.y - 1, 1.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 穿墙状态指示
  if (player.wallPass) {
    ctx.save()
    ctx.strokeStyle = '#a855f7'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.arc(player.x, player.y, 15, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = p.life / 25
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

/* ─── 输入 ─── */
let keys = { up: false, down: false, left: false, right: false }

function onKeyDown(e) {
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); keys.up = true }
  else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); keys.down = true }
  else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); keys.left = true }
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); keys.right = true }
  else if (e.key === ' ') {
    if (status.value === 'running') placeBomb()
  }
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
    else if (status.value === 'running' || status.value === 'paused') togglePause()
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  player = createPlayer()
  genLevel(1)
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
    title="炸弹人"
    :ratio="416 / 352"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#f97316"
    instructions="方向键 / WASD 移动 · 空格 放炸弹/开始 · 找到出口过关"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/5</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>放置炸弹炸毁砖块和敌人，找到隐藏在砖块下的出口并走过去过关。共 5 关，敌人逐关增多加速。</p>
        <h3>道具</h3>
        <ul>
          <li><span style="color:#ef4444">F</span> 火力+：爆炸范围 +1</li>
          <li><span style="color:#f97316">B</span> 炸弹+：同时炸弹数 +1</li>
          <li><span style="color:#3b82f6">S</span> 速度+：移动速度提升</li>
          <li><span style="color:#a855f7">W</span> 穿墙：限时穿过砖块</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 或 <kbd>WASD</kbd> 移动</li>
          <li><kbd>空格</kbd> 放炸弹 / 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">💣</div>
          <h2 class="gs-title">炸弹人</h2>
          <p class="gs-sub">经典 Bomberman · 5 关挑战</p>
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
