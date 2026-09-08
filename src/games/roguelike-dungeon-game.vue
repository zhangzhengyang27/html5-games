<script setup>
/**
 * 地牢探险 — 俯视角 Roguelike
 * 程序化房间+走廊地牢、战争迷雾、三类敌人、道具拾取、逐层深入、permadeath。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:roguelike-dungeon-game-best'
const W = 540
const H = 450
const TILE = 24
const COLS = 40
const ROWS = 30
const VIEW_R = 5.5
const MAX_FLOOR = 10

const canvasRef = ref(null)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
// HUD 响应式
const hp = ref(20)
const maxHp = ref(20)
const atk = ref(5)
const def = ref(0)
const gold = ref(0)
const floor = ref(1)
const kills = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

let grid = []
let rooms = []
let visible = []
let explored = []
let player = null
let enemies = []
let arrows = []
let items = []
let particles = []
let cam = { x: 0, y: 0 }
let keys = {}
let attackFx = 0
let floorFlash = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

/* ─── 地牢生成 ─── */
function genDungeon() {
  grid = []
  for (let y = 0; y < ROWS; y++) {
    grid[y] = []
    for (let x = 0; x < COLS; x++) grid[y][x] = 1
  }
  rooms = []
  const roomCount = 5 + Math.floor(Math.random() * 4)
  for (let i = 0; i < roomCount * 3 && rooms.length < roomCount; i++) {
    const rw = 4 + Math.floor(Math.random() * 5)
    const rh = 3 + Math.floor(Math.random() * 4)
    const rx = 1 + Math.floor(Math.random() * (COLS - rw - 2))
    const ry = 1 + Math.floor(Math.random() * (ROWS - rh - 2))
    let overlap = false
    for (const r of rooms) {
      if (rx < r.x + r.w + 1 && rx + rw + 1 > r.x && ry < r.y + r.h + 1 && ry + rh + 1 > r.y) {
        overlap = true; break
      }
    }
    if (overlap) continue
    const room = { x: rx, y: ry, w: rw, h: rh, cx: rx + (rw >> 1), cy: ry + (rh >> 1) }
    rooms.push(room)
    for (let y = ry; y < ry + rh; y++)
      for (let x = rx; x < rx + rw; x++) grid[y][x] = 0
  }
  // 走廊连接
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], b = rooms[i]
    if (Math.random() < 0.5) {
      carveH(a.cx, b.cx, a.cy)
      carveV(a.cy, b.cy, b.cx)
    } else {
      carveV(a.cy, b.cy, a.cx)
      carveH(a.cx, b.cx, b.cy)
    }
  }
  // 楼梯放在最后一个房间
  const last = rooms[rooms.length - 1]
  grid[last.cy][last.cx] = 2
}
function carveH(x1, x2, y) {
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) if (grid[y]) grid[y][x] = 0
}
function carveV(y1, y2, x) {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) if (grid[y]) grid[y][x] = 0
}

/* ─── 视野计算 ─── */
function computeFOV() {
  visible = []
  for (let y = 0; y < ROWS; y++) {
    visible[y] = []
    for (let x = 0; x < COLS; x++) visible[y][x] = false
  }
  const px = player.x, py = player.y
  for (let dy = -Math.ceil(VIEW_R); dy <= Math.ceil(VIEW_R); dy++) {
    for (let dx = -Math.ceil(VIEW_R); dx <= Math.ceil(VIEW_R); dx++) {
      const tx = px + dx, ty = py + dy
      if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) continue
      if (dx * dx + dy * dy > VIEW_R * VIEW_R) continue
      if (lineOfSight(px, py, tx, ty)) {
        visible[ty][tx] = true
        explored[ty][tx] = true
      }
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

/* ─── 生成实体 ─── */
function spawnEntities() {
  enemies = []
  arrows = []
  items = []
  const f = floor.value
  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i]
    // 敌人
    const ec = 1 + Math.floor(Math.random() * 3) + Math.floor(f / 3)
    for (let j = 0; j < ec; j++) {
      const ex = r.x + Math.floor(Math.random() * r.w)
      const ey = r.y + Math.floor(Math.random() * r.h)
      if (ex === player.x && ey === player.y) continue
      let type
      const roll = Math.random()
      if (f >= 3 && roll < 0.25) type = 'demon'
      else if (roll < 0.55) type = 'skeleton'
      else type = 'slime'
      const base = { slime: { hp: 8, atk: 3, cd: 48 }, skeleton: { hp: 6, atk: 4, cd: 70 }, demon: { hp: 14, atk: 7, cd: 24 } }[type]
      const scale = 1 + (f - 1) * 0.15
      enemies.push({
        x: ex, y: ey, type,
        hp: Math.round(base.hp * scale), maxHp: Math.round(base.hp * scale),
        atk: Math.round(base.atk * (1 + (f - 1) * 0.1)),
        cd: base.cd, maxCd: base.cd, facing: 2,
      })
    }
    // 道具
    if (Math.random() < 0.7) {
      const ix = r.x + Math.floor(Math.random() * r.w)
      const iy = r.y + Math.floor(Math.random() * r.h)
      const roll = Math.random()
      let type, value
      if (roll < 0.35) { type = 'potion'; value = 15 }
      else if (roll < 0.55) { type = 'weapon'; value = 2 }
      else if (roll < 0.7) { type = 'armor'; value = 1 }
      else { type = 'gold'; value = 5 + Math.floor(Math.random() * 15) }
      items.push({ x: ix, y: iy, type, value })
    }
  }
}

/* ─── 状态重置 ─── */
function fullReset() {
  hp.value = 20; maxHp.value = 20; atk.value = 5; def.value = 0
  gold.value = 0; floor.value = 1; kills.value = 0
  newRecord.value = false
  explored = []
  for (let y = 0; y < ROWS; y++) { explored[y] = []; for (let x = 0; x < COLS; x++) explored[y][x] = false }
  genDungeon()
  const r0 = rooms[0]
  player = { x: r0.cx, y: r0.cy, facing: 2, moveCd: 0, atkCd: 0 }
  spawnEntities()
  computeFOV()
}

function nextFloor() {
  floor.value++
  if (floor.value > MAX_FLOOR) { finish(true); return }
  floorFlash = 30
  genDungeon()
  const r0 = rooms[0]
  player.x = r0.cx; player.y = r0.cy; player.facing = 2
  player.moveCd = 0; player.atkCd = 0
  explored = []
  for (let y = 0; y < ROWS; y++) { explored[y] = []; for (let x = 0; x < COLS; x++) explored[y][x] = false }
  spawnEntities()
  computeFOV()
  play('coin')
}

/* ─── 游戏流程 ─── */
function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}
function resume() {
  if (status.value === 'paused') { status.value = 'running'; lastTs = 0; loop() }
}
function pause() {
  if (status.value === 'running') { status.value = 'paused'; cancelAnimationFrame(raf) }
}
function togglePause() { if (status.value === 'running') pause(); else if (status.value === 'paused') resume() }
function restart() { cancelAnimationFrame(raf); start() }

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  const score = floor.value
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

function update(dt) {
  if (floorFlash > 0) floorFlash -= dt
  if (attackFx > 0) attackFx -= dt
  // 玩家冷却
  if (player.moveCd > 0) player.moveCd -= dt
  if (player.atkCd > 0) player.atkCd -= dt

  // 玩家移动
  if (player.moveCd <= 0) {
    let dx = 0, dy = 0
    if (keys['w'] || keys['arrowup']) { dy = -1; player.facing = 0 }
    else if (keys['s'] || keys['arrowdown']) { dy = 1; player.facing = 2 }
    else if (keys['a'] || keys['arrowleft']) { dx = -1; player.facing = 3 }
    else if (keys['d'] || keys['arrowright']) { dx = 1; player.facing = 1 }
    if (dx !== 0 || dy !== 0) {
      const nx = player.x + dx, ny = player.y + dy
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && grid[ny][nx] !== 1) {
        // 检查敌人阻挡
        const blocked = enemies.some(e => e.x === nx && e.y === ny && e.hp > 0)
        if (!blocked) {
          player.x = nx; player.y = ny
          player.moveCd = 7
          computeFOV()
          checkTile()
        }
      }
    }
  }

  // 玩家攻击
  if ((keys[' '] || keys['j']) && player.atkCd <= 0) {
    player.atkCd = 18
    attackFx = 8
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]
    const [ax, ay] = dirs[player.facing]
    const tx = player.x + ax, ty = player.y + ay
    let hit = false
    for (const e of enemies) {
      if (e.hp > 0 && e.x === tx && e.y === ty) {
        const dmg = atk.value + Math.floor(Math.random() * 3)
        e.hp -= dmg
        hit = true
        spawnDamageNum(tx, ty, dmg, '#fbbf24')
        if (e.hp <= 0) {
          kills.value++
          spawnParticles(tx, ty, e.type === 'demon' ? '#ef4444' : e.type === 'skeleton' ? '#e2e8f0' : '#4ade80', 8)
          play('explode')
        } else {
          play('hit')
        }
      }
    }
    if (!hit) play('shoot')
  }

  // 敌人 AI
  for (const e of enemies) {
    if (e.hp <= 0) continue
    e.cd -= dt
    if (e.cd > 0) continue
    e.cd = e.maxCd
    const dx = player.x - e.x, dy = player.y - e.y
    const dist = Math.abs(dx) + Math.abs(dy)
    const canSee = dist <= 8 && lineOfSight(e.x, e.y, player.x, player.y)

    if (e.type === 'skeleton' && canSee && dist <= 6 && (dx === 0 || dy === 0)) {
      // 射箭
      const adx = dx === 0 ? 0 : (dx > 0 ? 1 : -1)
      const ady = dy === 0 ? 0 : (dy > 0 ? 1 : -1)
      arrows.push({ x: e.x * TILE + TILE / 2, y: e.y * TILE + TILE / 2, dx: adx, dy: ady, life: 120 })
      e.facing = adx !== 0 ? (adx > 0 ? 1 : 3) : (ady > 0 ? 2 : 0)
      play('shoot')
      continue
    }

    if (canSee || e.type === 'demon') {
      // 追击
      let mx = 0, my = 0
      if (Math.abs(dx) > Math.abs(dy)) mx = dx > 0 ? 1 : -1
      else if (dy !== 0) my = dy > 0 ? 1 : -1
      // 近战攻击
      if (dist === 1) {
        const dmg = Math.max(1, e.atk - def.value)
        hp.value -= dmg
        spawnDamageNum(player.x, player.y, dmg, '#f87171')
        spawnParticles(player.x, player.y, '#f87171', 4)
        play('hit')
        if (hp.value <= 0) { hp.value = 0; finish(false); return }
        continue
      }
      // 移动
      const nx = e.x + mx, ny = e.y + my
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && grid[ny][nx] !== 1) {
        const occupied = enemies.some(o => o !== e && o.hp > 0 && o.x === nx && o.y === ny)
        if (!occupied && !(nx === player.x && ny === player.y)) {
          e.x = nx; e.y = ny
          e.facing = mx !== 0 ? (mx > 0 ? 1 : 3) : (my > 0 ? 2 : 0)
        }
      }
    } else if (Math.random() < 0.3) {
      // 随机游走
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]
      const [mx, my] = dirs[Math.floor(Math.random() * 4)]
      const nx = e.x + mx, ny = e.y + my
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && grid[ny][nx] !== 1) {
        const occupied = enemies.some(o => o !== e && o.hp > 0 && o.x === nx && o.y === ny)
        if (!occupied && !(nx === player.x && ny === player.y)) { e.x = nx; e.y = ny }
      }
    }
  }

  // 箭矢
  for (const a of arrows) {
    a.x += a.dx * 4 * dt
    a.y += a.dy * 4 * dt
    a.life -= dt
    const tx = Math.floor(a.x / TILE), ty = Math.floor(a.y / TILE)
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS || grid[ty][tx] === 1) { a.life = 0; continue }
    if (tx === player.x && ty === player.y) {
      const dmg = Math.max(1, 3 - def.value)
      hp.value -= dmg
      spawnDamageNum(player.x, player.y, dmg, '#f87171')
      play('hit')
      a.life = 0
      if (hp.value <= 0) { hp.value = 0; finish(false); return }
    }
  }
  arrows = arrows.filter(a => a.life > 0)

  // 粒子
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt
    p.vy += 0.15 * dt
    p.life -= dt
  }
  particles = particles.filter(p => p.life > 0)
}

function checkTile() {
  // 道具拾取
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.x === player.x && it.y === player.y) {
      if (it.type === 'potion') { hp.value = Math.min(maxHp.value, hp.value + it.value); spawnDamageNum(player.x, player.y, '+' + it.value, '#4ade80') }
      else if (it.type === 'weapon') { atk.value += it.value; spawnDamageNum(player.x, player.y, 'ATK+' + it.value, '#fbbf24') }
      else if (it.type === 'armor') { def.value += it.value; spawnDamageNum(player.x, player.y, 'DEF+' + it.value, '#60a5fa') }
      else if (it.type === 'gold') { gold.value += it.value; spawnDamageNum(player.x, player.y, '+' + it.value + 'G', '#fbbf24') }
      items.splice(i, 1)
      play('coin')
    }
  }
  // 楼梯
  if (grid[player.y][player.x] === 2) {
    nextFloor()
  }
}

function spawnDamageNum(tx, ty, text, color) {
  particles.push({ x: tx * TILE + TILE / 2, y: ty * TILE, vx: (Math.random() - 0.5) * 1, vy: -1.5, life: 40, maxLife: 40, text: String(text), color, size: 11 })
}
function spawnParticles(tx, ty, color, count) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1 + Math.random() * 2
    particles.push({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 1, life: 20 + Math.random() * 15, maxLife: 35, color, size: 2 + Math.random() * 2 })
  }
}

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // 背景
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a0c18')
  bg.addColorStop(1, '#05060e')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 相机
  cam.x = Math.max(0, Math.min(COLS * TILE - W, player.x * TILE + TILE / 2 - W / 2))
  cam.y = Math.max(0, Math.min(ROWS * TILE - H, player.y * TILE + TILE / 2 - H / 2))

  ctx.save()
  ctx.translate(-cam.x, -cam.y)

  // 瓦片
  const x0 = Math.max(0, Math.floor(cam.x / TILE))
  const y0 = Math.max(0, Math.floor(cam.y / TILE))
  const x1 = Math.min(COLS, Math.ceil((cam.x + W) / TILE))
  const y1 = Math.min(ROWS, Math.ceil((cam.y + H) / TILE))
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!explored[y][x]) continue
      const vis = visible[y][x]
      const px = x * TILE, py = y * TILE
      if (grid[y][x] === 1) {
        ctx.fillStyle = vis ? '#2e3349' : '#161827'
        ctx.fillRect(px, py, TILE, TILE)
        ctx.fillStyle = vis ? '#3a4060' : '#1e2136'
        ctx.fillRect(px, py, TILE, 3)
        ctx.fillStyle = vis ? '#252a3e' : '#12141f'
        ctx.fillRect(px, py + TILE - 3, TILE, 3)
      } else {
        ctx.fillStyle = vis ? '#1c1f33' : '#0e101a'
        ctx.fillRect(px, py, TILE, TILE)
        // 地板纹理点
        if (vis && (x + y) % 3 === 0) {
          ctx.fillStyle = '#232740'
          ctx.fillRect(px + 6, py + 6, 2, 2)
          ctx.fillRect(px + 14, py + 16, 2, 2)
        }
        if (grid[y][x] === 2) {
          // 楼梯
          ctx.fillStyle = vis ? '#a3e635' : '#3d4a20'
          ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8)
          ctx.fillStyle = vis ? '#0a0c18' : '#0e101a'
          for (let s = 0; s < 3; s++) ctx.fillRect(px + 6 + s * 4, py + 6 + s * 4, TILE - 12 - s * 4, 2)
          if (vis) {
            ctx.save()
            ctx.shadowColor = '#a3e635'
            ctx.shadowBlur = 12
            ctx.strokeStyle = '#a3e635'
            ctx.lineWidth = 1
            ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6)
            ctx.restore()
          }
        }
      }
    }
  }

  // 道具
  for (const it of items) {
    if (!visible[it.y][it.x]) continue
    const cx = it.x * TILE + TILE / 2, cy = it.y * TILE + TILE / 2
    ctx.save()
    if (it.type === 'potion') {
      ctx.shadowColor = '#f87171'; ctx.shadowBlur = 8
      ctx.fillStyle = '#ef4444'
      ctx.beginPath(); ctx.arc(cx, cy + 2, 5, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#fca5a5'; ctx.fillRect(cx - 2, cy - 5, 4, 3)
    } else if (it.type === 'weapon') {
      ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 8
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(cx, cy - 7); ctx.lineTo(cx, cy + 5); ctx.stroke()
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(cx - 4, cy + 3, 8, 2)
    } else if (it.type === 'armor') {
      ctx.shadowColor = '#60a5fa'; ctx.shadowBlur = 8
      ctx.fillStyle = '#3b82f6'
      ctx.beginPath()
      ctx.moveTo(cx, cy - 7); ctx.lineTo(cx + 6, cy - 3); ctx.lineTo(cx + 5, cy + 4); ctx.lineTo(cx, cy + 7); ctx.lineTo(cx - 5, cy + 4); ctx.lineTo(cx - 6, cy - 3)
      ctx.closePath(); ctx.fill()
    } else {
      ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 8
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#92400e'; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center'; ctx.fillText('$', cx, cy + 3)
    }
    ctx.restore()
  }

  // 敌人
  for (const e of enemies) {
    if (e.hp <= 0 || !visible[e.y][e.x]) continue
    const cx = e.x * TILE + TILE / 2, cy = e.y * TILE + TILE / 2
    ctx.save()
    if (e.type === 'slime') {
      ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 8
      ctx.fillStyle = '#22c55e'
      ctx.beginPath(); ctx.ellipse(cx, cy + 2, 8, 6, 0, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx - 3, cy, 1.5, 0, Math.PI * 2); ctx.arc(cx + 3, cy, 1.5, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx - 3, cy, 0.8, 0, Math.PI * 2); ctx.arc(cx + 3, cy, 0.8, 0, Math.PI * 2); ctx.fill()
    } else if (e.type === 'skeleton') {
      ctx.shadowColor = '#e2e8f0'; ctx.shadowBlur = 6
      ctx.fillStyle = '#cbd5e1'
      ctx.beginPath(); ctx.arc(cx, cy - 3, 5, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 3, cy - 4, 2, 2); ctx.fillRect(cx + 1, cy - 4, 2, 2)
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 4, cy + 2, 8, 6)
      // 弓
      ctx.strokeStyle = '#92400e'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.arc(cx + (e.facing === 1 ? 7 : e.facing === 3 ? -7 : 0), cy, 5, e.facing === 1 ? -Math.PI / 2 : e.facing === 3 ? Math.PI / 2 : 0, e.facing === 1 ? Math.PI / 2 : e.facing === 3 ? -Math.PI / 2 : Math.PI); ctx.stroke()
    } else {
      ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 10
      ctx.fillStyle = '#dc2626'
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill()
      // 角
      ctx.fillStyle = '#7f1d1d'
      ctx.beginPath(); ctx.moveTo(cx - 5, cy - 6); ctx.lineTo(cx - 7, cy - 11); ctx.lineTo(cx - 3, cy - 7); ctx.fill()
      ctx.beginPath(); ctx.moveTo(cx + 5, cy - 6); ctx.lineTo(cx + 7, cy - 11); ctx.lineTo(cx + 3, cy - 7); ctx.fill()
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(cx - 3, cy - 1, 2, 0, Math.PI * 2); ctx.arc(cx + 3, cy - 1, 2, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx - 3, cy - 1, 1, 0, Math.PI * 2); ctx.arc(cx + 3, cy - 1, 1, 0, Math.PI * 2); ctx.fill()
    }
    // 血条
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#1f2937'; ctx.fillRect(cx - 8, cy - 12, 16, 3)
      ctx.fillStyle = '#ef4444'; ctx.fillRect(cx - 8, cy - 12, 16 * (e.hp / e.maxHp), 3)
    }
    ctx.restore()
  }

  // 箭矢
  for (const a of arrows) {
    ctx.save()
    ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 6
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(a.x - a.dx * 5, a.y - a.dy * 5); ctx.lineTo(a.x + a.dx * 3, a.y + a.dy * 3); ctx.stroke()
    ctx.restore()
  }

  // 玩家
  {
    const cx = player.x * TILE + TILE / 2, cy = player.y * TILE + TILE / 2
    ctx.save()
    ctx.shadowColor = '#a3e635'; ctx.shadowBlur = 12
    // 身体
    ctx.fillStyle = '#a3e635'
    ctx.beginPath(); ctx.arc(cx, cy + 1, 7, 0, Math.PI * 2); ctx.fill()
    // 头
    ctx.fillStyle = '#d9f99d'
    ctx.beginPath(); ctx.arc(cx, cy - 3, 4, 0, Math.PI * 2); ctx.fill()
    // 眼睛（朝向）
    const eo = [[0, -2], [2, 0], [0, 2], [-2, 0]][player.facing]
    ctx.fillStyle = '#0a0c18'
    ctx.beginPath(); ctx.arc(cx + eo[0] - 1.5, cy - 3 + eo[1], 1, 0, Math.PI * 2); ctx.arc(cx + eo[0] + 1.5, cy - 3 + eo[1], 1, 0, Math.PI * 2); ctx.fill()
    // 武器（朝向）
    const wd = [[0, -1], [1, 0], [0, 1], [-1, 0]][player.facing]
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(cx + wd[0] * 6, cy + wd[1] * 6); ctx.lineTo(cx + wd[0] * 11, cy + wd[1] * 11); ctx.stroke()
    ctx.restore()
    // 攻击特效
    if (attackFx > 0) {
      const ad = [[0, -1], [1, 0], [0, 1], [-1, 0]][player.facing]
      ctx.save()
      ctx.globalAlpha = attackFx / 8
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3
      ctx.shadowColor = '#a3e635'; ctx.shadowBlur = 10
      ctx.beginPath()
      ctx.arc(cx + ad[0] * 12, cy + ad[1] * 12, 10, Math.atan2(ad[1], ad[0]) - 0.6, Math.atan2(ad[1], ad[0]) + 0.6)
      ctx.stroke()
      ctx.restore()
    }
  }

  // 粒子
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
    if (p.text) {
      ctx.fillStyle = p.color; ctx.font = `bold ${p.size}px monospace`; ctx.textAlign = 'center'
      ctx.fillText(p.text, p.x, p.y)
    } else {
      ctx.fillStyle = p.color
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
  }

  ctx.restore()

  // 楼层切换闪光
  if (floorFlash > 0) {
    ctx.fillStyle = `rgba(163,230,53,${floorFlash / 60})`
    ctx.fillRect(0, 0, W, H)
  }

  // 小地图
  drawMinimap()
}

function drawMinimap() {
  const mw = COLS * 2, mh = ROWS * 2
  const mx = W - mw - 8, my = 8
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4)
  ctx.strokeStyle = 'rgba(163,230,53,0.4)'; ctx.lineWidth = 1
  ctx.strokeRect(mx - 2, my - 2, mw + 4, mh + 4)
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!explored[y][x]) continue
      if (grid[y][x] === 1) ctx.fillStyle = '#3a4060'
      else if (grid[y][x] === 2) ctx.fillStyle = '#a3e635'
      else ctx.fillStyle = '#1c1f33'
      ctx.fillRect(mx + x * 2, my + y * 2, 2, 2)
    }
  }
  // 玩家
  ctx.fillStyle = '#fff'
  ctx.fillRect(mx + player.x * 2 - 1, my + player.y * 2 - 1, 4, 4)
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
    title="地牢探险"
    :ratio="1.2"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#a3e635"
    instructions="WASD / 方向键移动 · 空格/J 攻击 · 踩楼梯下楼 · ESC 暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--life">HP <b>{{ hp }}/{{ maxHp }}</b></span>
      <span class="gs-chip">ATK <b>{{ atk }}</b></span>
      <span class="gs-chip">DEF <b>{{ def }}</b></span>
      <span class="gs-chip">金币 <b>{{ gold }}</b></span>
      <span class="gs-chip gs-chip--accent">层数 <b>{{ floor }}/{{ MAX_FLOOR }}</b></span>
      <span class="gs-chip">击杀 <b>{{ kills }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>深入地牢共 {{ MAX_FLOOR }} 层，击败怪物、收集道具，到达最底层即可通关。死亡即永久结束（permadeath）。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 或方向键移动</li>
          <li><kbd>空格</kbd> / <kbd>J</kbd> 前方近战攻击</li>
          <li>踩到 <span style="color:#a3e635">楼梯</span> 自动进入下一层</li>
          <li><kbd>ESC</kbd> 暂停</li>
        </ul>
        <h3>敌人</h3>
        <ul>
          <li><span style="color:#4ade80">史莱姆</span> — 缓慢追击，低血量</li>
          <li><span style="color:#e2e8f0">骷髅</span> — 远程射箭，保持距离</li>
          <li><span style="color:#ef4444">恶魔</span> — 快速高伤，三层后出现</li>
        </ul>
        <h3>最深层数</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⚔️</div>
          <h2 class="gs-title">地牢探险</h2>
          <p class="gs-sub">Roguelike · 程序化地牢 · 永久死亡</p>
          <button class="gs-btn" type="button" @click="start">开始探险</button>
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
          <h2 class="gs-title gs-title--lose">你死了</h2>
          <p class="gs-score">到达 <b>第 {{ floor }} 层</b></p>
          <p class="gs-sub">击杀 {{ kills }} · 金币 {{ gold }} · {{ newRecord ? '🎉 新纪录！' : `最深 ${best} 层` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关！</h2>
          <p class="gs-score">征服了 <b>{{ MAX_FLOOR }} 层</b>地牢</p>
          <p class="gs-sub">击杀 {{ kills }} · 金币 {{ gold }} · {{ newRecord ? '🎉 新纪录！' : `最深 ${best} 层` }}</p>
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
