<script setup>
/**
 * 银河恶魔城 — 横版平台动作
 * 4×3 互联房间、二段跳/冲刺能力解锁、能力门、敌人巡逻、Boss 战。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:metroidvania-game-best'
const W = 576
const H = 384
const TILE = 24
const COLS = 24
const ROWS = 16
const ROOM_COLS = 4
const ROOM_ROWS = 3

const canvasRef = ref(null)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const hp = ref(6)
const maxHp = ref(6)
const kills = ref(0)
const hasDoubleJump = ref(false)
const hasDash = ref(false)
const roomName = ref('')

let ctx = null
let raf = 0
let lastTs = 0

let roomStates = []
let currentRoom = 0
let collected = new Set()
let player = null
let boss = null
let particles = []
let keys = {}
let transitionFx = 0
let exploredRooms = new Set()

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

/* ─── 房间定义 ─── */
// doors: [left, right, up, down]
// platforms: [x, y, w]  walls: [x, topY, h]  gaps: [x, w]
// enemies: [x, y, type]  pickups: [x, y, type]  spawn: [x, y]
const ROOM_DEFS = [
  // 0 (0,0) 起始
  { doors: [0, 1, 0, 1], platforms: [[8, 11, 4], [15, 8, 3]], walls: [], gaps: [],
    enemies: [[10, 13, 'walker']], pickups: [], spawn: [3, 13], name: '入口大厅' },
  // 1 (1,0) 二段跳
  { doors: [1, 1, 0, 1], platforms: [[4, 10, 3], [10, 7, 4], [17, 10, 3]], walls: [], gaps: [],
    enemies: [[6, 13, 'walker'], [18, 13, 'walker']], pickups: [[11, 5, 'doubleJump']], spawn: [2, 13], name: '跃升之厅' },
  // 2 (2,0) 高墙门
  { doors: [1, 1, 0, 0], platforms: [], walls: [[12, 10, 4]], gaps: [],
    enemies: [[5, 13, 'walker']], pickups: [], spawn: [2, 13], name: '高墙隘口' },
  // 3 (3,0) 生命上限
  { doors: [1, 0, 0, 0], platforms: [[10, 10, 4]], walls: [], gaps: [],
    enemies: [[15, 13, 'walker']], pickups: [[11, 8, 'hpUp']], spawn: [2, 13], name: '生命圣坛' },
  // 4 (0,1) 连接
  { doors: [0, 1, 1, 0], platforms: [[6, 11, 4], [14, 9, 3]], walls: [], gaps: [],
    enemies: [[8, 13, 'walker']], pickups: [], spawn: [11, 2], name: '西侧通道' },
  // 5 (1,1) 冲刺枢纽
  { doors: [1, 1, 1, 1], platforms: [[4, 11, 3], [17, 11, 3], [10, 7, 4]], walls: [], gaps: [],
    enemies: [[6, 13, 'walker'], [18, 13, 'walker']], pickups: [[11, 5, 'dash']], spawn: [2, 13], name: '疾风枢纽' },
  // 6 (2,1) 冲刺门
  { doors: [1, 1, 0, 0], platforms: [], walls: [], gaps: [[10, 5]],
    enemies: [[5, 13, 'walker']], pickups: [], spawn: [2, 13], name: '断崖裂隙' },
  // 7 (3,1) 敌人房
  { doors: [1, 0, 0, 1], platforms: [[6, 10, 3], [15, 8, 4]], walls: [], gaps: [],
    enemies: [[8, 13, 'walker'], [17, 13, 'walker'], [12, 5, 'flyer']], pickups: [], spawn: [2, 13], name: '巢穴' },
  // 8 (0,2) 左下
  { doors: [0, 1, 0, 0], platforms: [[8, 11, 4]], walls: [], gaps: [],
    enemies: [[10, 13, 'walker']], pickups: [[9, 9, 'hpUp']], spawn: [2, 13], name: '废弃储藏室' },
  // 9 (1,2) 中下
  { doors: [1, 1, 1, 0], platforms: [[6, 10, 3], [15, 10, 3]], walls: [], gaps: [],
    enemies: [[8, 13, 'walker'], [17, 13, 'walker']], pickups: [], spawn: [2, 13], name: '地下干道' },
  // 10 (2,2) 右下（高墙）
  { doors: [1, 1, 0, 0], platforms: [[6, 9, 3], [17, 9, 3]], walls: [[12, 10, 4]], gaps: [],
    enemies: [[8, 13, 'walker']], pickups: [], spawn: [2, 13], name: '封锁通道' },
  // 11 (3,2) BOSS
  { doors: [1, 0, 1, 0], platforms: [[4, 10, 3], [17, 10, 3]], walls: [], gaps: [],
    enemies: [], pickups: [], spawn: [2, 13], name: '深渊王座', boss: true },
]

function buildGrid(def) {
  const g = []
  for (let y = 0; y < ROWS; y++) { g[y] = []; for (let x = 0; x < COLS; x++) g[y][x] = 0 }
  // 地板
  for (let x = 0; x < COLS; x++) { g[14][x] = 1; g[15][x] = 1 }
  // 天花板
  for (let x = 0; x < COLS; x++) g[0][x] = 1
  // 左右墙
  for (let y = 0; y < ROWS; y++) { g[y][0] = 1; g[y][COLS - 1] = 1 }
  // 门（开口）
  const [dl, dr, du, dd] = def.doors
  if (dl) { g[11][0] = 0; g[12][0] = 0; g[13][0] = 0 }
  if (dr) { g[11][COLS - 1] = 0; g[12][COLS - 1] = 0; g[13][COLS - 1] = 0 }
  if (du) { g[0][11] = 0; g[0][12] = 0 }
  if (dd) { g[14][11] = 0; g[14][12] = 0; g[15][11] = 0; g[15][12] = 0 }
  // 平台
  for (const [px, py, pw] of def.platforms)
    for (let x = px; x < px + pw; x++) if (x >= 0 && x < COLS) g[py][x] = 1
  // 高墙
  for (const [wx, wy, wh] of def.walls)
    for (let y = wy; y < wy + wh; y++) if (y >= 0 && y < ROWS) g[y][wx] = 1
  // 地板缺口
  for (const [gx, gw] of def.gaps)
    for (let x = gx; x < gx + gw; x++) { g[14][x] = 0; g[15][x] = 0 }
  return g
}

function initRoomStates() {
  roomStates = []
  for (let i = 0; i < ROOM_DEFS.length; i++) {
    const def = ROOM_DEFS[i]
    const enemies = def.enemies.map(([x, y, type]) => ({
      x: x * TILE, y: y * TILE, type,
      hp: type === 'flyer' ? 2 : 3, maxHp: type === 'flyer' ? 2 : 3,
      dir: Math.random() < 0.5 ? -1 : 1,
      baseY: y * TILE, phase: Math.random() * Math.PI * 2,
      alive: true,
    }))
    roomStates.push({ grid: buildGrid(def), enemies })
  }
}

/* ─── 重置 ─── */
function fullReset() {
  hp.value = 6; maxHp.value = 6; kills.value = 0
  hasDoubleJump.value = false; hasDash.value = false
  newRecord.value = false
  collected = new Set()
  exploredRooms = new Set()
  initRoomStates()
  currentRoom = 0
  exploredRooms.add(0)
  roomName.value = ROOM_DEFS[0].name
  const sp = ROOM_DEFS[0].spawn
  player = {
    x: sp[0] * TILE, y: sp[1] * TILE, w: 14, h: 20,
    vx: 0, vy: 0, facing: 1, onGround: false,
    jumpsUsed: 0, attackCd: 0, attackFx: 0,
    dashCd: 0, dashing: 0, invincible: 0, hurtFx: 0,
  }
  boss = null
  particles = []
}

function enterRoom(idx, fromDir) {
  currentRoom = idx
  exploredRooms.add(idx)
  roomName.value = ROOM_DEFS[idx].name
  transitionFx = 15
  const def = ROOM_DEFS[idx]
  // 根据来源方向放置玩家
  if (fromDir === 'right') { player.x = 4; player.y = 11 * TILE }
  else if (fromDir === 'left') { player.x = W - player.w - 4; player.y = 11 * TILE }
  else if (fromDir === 'down') { player.x = 11 * TILE; player.y = 4 }
  else if (fromDir === 'up') { player.x = 11 * TILE; player.y = H - player.h - 4 }
  player.vx = 0; player.vy = 0
  // Boss
  if (def.boss && !boss) {
    boss = { x: 16 * TILE, y: 11 * TILE, w: 36, h: 36, vx: 0, vy: 0, hp: 25, maxHp: 25, onGround: false, actionCd: 60, facing: -1, hurtFx: 0 }
  }
  play('select')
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
  const score = kills.value + (win ? 50 : 0)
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

function tileAt(gx, gy) {
  const grid = roomStates[currentRoom].grid
  if (gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS) return 1
  return grid[gy][gx]
}

function collideX(p) {
  const dir = p.vx > 0 ? 1 : -1
  const checkX = dir > 0 ? p.x + p.w : p.x
  const gx = Math.floor(checkX / TILE)
  const gy0 = Math.floor(p.y / TILE)
  const gy1 = Math.floor((p.y + p.h - 1) / TILE)
  for (let gy = gy0; gy <= gy1; gy++) {
    if (tileAt(gx, gy) === 1) {
      if (dir > 0) p.x = gx * TILE - p.w - 0.01
      else p.x = (gx + 1) * TILE + 0.01
      p.vx = 0
      return true
    }
  }
  return false
}

function collideY(p) {
  const dir = p.vy > 0 ? 1 : -1
  const checkY = dir > 0 ? p.y + p.h : p.y
  const gy = Math.floor(checkY / TILE)
  const gx0 = Math.floor(p.x / TILE)
  const gx1 = Math.floor((p.x + p.w - 1) / TILE)
  for (let gx = gx0; gx <= gx1; gx++) {
    if (tileAt(gx, gy) === 1) {
      if (dir > 0) { p.y = gy * TILE - p.h - 0.01; p.onGround = true }
      else p.y = (gy + 1) * TILE + 0.01
      p.vy = 0
      return true
    }
  }
  return false
}

function update(dt) {
  if (transitionFx > 0) transitionFx -= dt
  const p = player
  const def = ROOM_DEFS[currentRoom]

  // 计时器
  if (p.attackCd > 0) p.attackCd -= dt
  if (p.attackFx > 0) p.attackFx -= dt
  if (p.dashCd > 0) p.dashCd -= dt
  if (p.invincible > 0) p.invincible -= dt
  if (p.hurtFx > 0) p.hurtFx -= dt

  // 冲刺中
  if (p.dashing > 0) {
    p.dashing -= dt
    p.vx = p.facing * 8
    p.vy = 0
  } else {
    // 水平移动
    const speed = 2.5
    if (keys['arrowleft'] || keys['a']) { p.vx = -speed; p.facing = -1 }
    else if (keys['arrowright'] || keys['d']) { p.vx = speed; p.facing = 1 }
    else p.vx = 0
    // 重力
    p.vy += 0.35 * dt
    if (p.vy > 10) p.vy = 10
  }

  // 移动 + 碰撞
  p.onGround = false
  p.x += p.vx * dt
  collideX(p)
  p.y += p.vy * dt
  collideY(p)
  if (p.onGround) p.jumpsUsed = 0

  // 掉出地图
  if (p.y > H + 50) {
    hurtPlayer(2)
    if (status.value !== 'running') return
    const sp = def.spawn
    p.x = sp[0] * TILE; p.y = sp[1] * TILE; p.vx = 0; p.vy = 0
  }

  // 房间切换
  const [dl, dr, du, dd] = def.doors
  if (dr && p.x + p.w > W - 1) { enterRoom(currentRoom + 1, 'right'); return }
  if (dl && p.x < 1) { enterRoom(currentRoom - 1, 'left'); return }
  if (dd && p.y + p.h > H - 1) { enterRoom(currentRoom + ROOM_COLS, 'up'); return }
  if (du && p.y < 1) { enterRoom(currentRoom - ROOM_COLS, 'down'); return }

  // 攻击
  if ((keys['j'] || keys['k']) && p.attackCd <= 0) {
    p.attackCd = 22; p.attackFx = 8
    play('shoot')
    const hb = { x: p.facing > 0 ? p.x + p.w : p.x - 22, y: p.y - 2, w: 22, h: p.h + 4 }
    const rs = roomStates[currentRoom]
    for (const e of rs.enemies) {
      if (!e.alive) continue
      if (hb.x < e.x + 16 && hb.x + hb.w > e.x && hb.y < e.y + 20 && hb.y + hb.h > e.y) {
        e.hp -= 2
        spawnParticles(e.x + 8, e.y + 8, '#fb7185', 5)
        if (e.hp <= 0) { e.alive = false; kills.value++; play('explode'); spawnParticles(e.x + 8, e.y + 8, '#fb7185', 10) }
        else play('hit')
      }
    }
    // Boss
    if (boss && currentRoom === 11 && boss.hp > 0) {
      if (hb.x < boss.x + boss.w && hb.x + hb.w > boss.x && hb.y < boss.y + boss.h && hb.y + hb.h > boss.y) {
        boss.hp -= 1; boss.hurtFx = 8
        spawnParticles(boss.x + boss.w / 2, boss.y + boss.h / 2, '#fb7185', 6)
        play('hit')
        if (boss.hp <= 0) {
          spawnParticles(boss.x + boss.w / 2, boss.y + boss.h / 2, '#fb7185', 25)
          boss = null
          finish(true)
          return
        }
      }
    }
  }

  // 敌人
  const rs = roomStates[currentRoom]
  for (const e of rs.enemies) {
    if (!e.alive) continue
    if (e.type === 'walker') {
      e.x += e.dir * 0.8 * dt
      // 边缘检测 / 墙检测
      const footX = e.dir > 0 ? e.x + 18 : e.x - 2
      const gx = Math.floor(footX / TILE)
      const gyFoot = Math.floor((e.y + 22) / TILE)
      const gyBody = Math.floor((e.y + 10) / TILE)
      if (tileAt(gx, gyBody) === 1 || tileAt(gx, gyFoot) === 0) e.dir *= -1
    } else {
      e.phase += 0.05 * dt
      e.y = e.baseY + Math.sin(e.phase) * 20
      e.x += e.dir * 0.5 * dt
      if (e.x < TILE * 2 || e.x > W - TILE * 3) e.dir *= -1
    }
    // 接触伤害
    if (p.invincible <= 0 && p.x < e.x + 16 && p.x + p.w > e.x && p.y < e.y + 20 && p.y + p.h > e.y) {
      hurtPlayer(1)
      if (status.value !== 'running') return
    }
  }

  // Boss AI
  if (boss && currentRoom === 11 && boss.hp > 0) {
    if (boss.hurtFx > 0) boss.hurtFx -= dt
    boss.actionCd -= dt
    boss.facing = p.x < boss.x ? -1 : 1
    if (boss.onGround) {
      boss.vx = boss.facing * 1.2
      if (boss.actionCd <= 0) {
        boss.vy = -7.5
        boss.vx = boss.facing * 3
        boss.actionCd = 80 + Math.random() * 40
        play('jump')
      }
    }
    boss.vy += 0.35 * dt
    if (boss.vy > 10) boss.vy = 10
    boss.onGround = false
    boss.x += boss.vx * dt
    // boss X 碰撞
    const bdir = boss.vx > 0 ? 1 : -1
    const bgx = Math.floor((bdir > 0 ? boss.x + boss.w : boss.x) / TILE)
    for (let by = Math.floor(boss.y / TILE); by <= Math.floor((boss.y + boss.h - 1) / TILE); by++) {
      if (tileAt(bgx, by) === 1) {
        if (bdir > 0) boss.x = bgx * TILE - boss.w - 0.01
        else boss.x = (bgx + 1) * TILE + 0.01
        boss.vx = 0
      }
    }
    boss.y += boss.vy * dt
    const bgy = Math.floor((boss.vy > 0 ? boss.y + boss.h : boss.y) / TILE)
    for (let bx = Math.floor(boss.x / TILE); bx <= Math.floor((boss.x + boss.w - 1) / TILE); bx++) {
      if (tileAt(bx, bgy) === 1) {
        if (boss.vy > 0) { boss.y = bgy * TILE - boss.h - 0.01; boss.onGround = true }
        else boss.y = (bgy + 1) * TILE + 0.01
        boss.vy = 0
      }
    }
    // 接触伤害
    if (p.invincible <= 0 && p.x < boss.x + boss.w && p.x + p.w > boss.x && p.y < boss.y + boss.h && p.y + p.h > boss.y) {
      hurtPlayer(2)
      if (status.value !== 'running') return
    }
  }

  // 道具拾取
  for (let i = 0; i < def.pickups.length; i++) {
    const key = currentRoom + '-' + i
    if (collected.has(key)) continue
    const [px, py, type] = def.pickups[i]
    const ix = px * TILE, iy = py * TILE
    if (p.x < ix + 20 && p.x + p.w > ix + 4 && p.y < iy + 20 && p.y + p.h > iy + 4) {
      collected.add(key)
      if (type === 'doubleJump') { hasDoubleJump.value = true; spawnText(ix + 10, iy, '二段跳!', '#fb7185') }
      else if (type === 'dash') { hasDash.value = true; spawnText(ix + 10, iy, '冲刺!', '#fb7185') }
      else if (type === 'hpUp') { maxHp.value += 2; hp.value = maxHp.value; spawnText(ix + 10, iy, 'HP+2', '#4ade80') }
      play('coin')
      spawnParticles(ix + 10, iy + 10, '#fb7185', 12)
    }
  }

  // 粒子
  for (const pt of particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 0.15 * dt; pt.life -= dt
  }
  particles = particles.filter(pt => pt.life > 0)
}

function hurtPlayer(dmg) {
  if (player.invincible > 0) return
  hp.value -= dmg
  player.invincible = 60
  player.hurtFx = 15
  player.vy = -4
  player.vx = -player.facing * 3
  play('hit')
  spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#f87171', 6)
  if (hp.value <= 0) { hp.value = 0; finish(false) }
}

// 跳跃（在 keydown 事件中处理，需要边沿触发）
function tryJump() {
  const p = player
  if (p.dashing > 0) return
  if (p.onGround) {
    p.vy = -7; p.jumpsUsed = 1; p.onGround = false
    play('jump')
  } else if (hasDoubleJump.value && p.jumpsUsed < 2) {
    p.vy = -6.5; p.jumpsUsed = 2
    play('jump')
    spawnParticles(p.x + p.w / 2, p.y + p.h, '#fb7185', 6)
  }
}
function tryDash() {
  const p = player
  if (!hasDash.value || p.dashCd > 0 || p.dashing > 0) return
  p.dashing = 8; p.dashCd = 25; p.invincible = Math.max(p.invincible, 10)
  play('shoot')
  spawnParticles(p.x + p.w / 2, p.y + p.h / 2, '#fb7185', 8)
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1 + Math.random() * 2.5
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 1, life: 20 + Math.random() * 15, maxLife: 35, color, size: 2 + Math.random() * 2 })
  }
}
function spawnText(x, y, text, color) {
  particles.push({ x, y, vx: 0, vy: -1.2, life: 50, maxLife: 50, text, color, size: 12 })
}

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const grid = roomStates[currentRoom].grid
  const def = ROOM_DEFS[currentRoom]

  // 背景
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1a0a14')
  bg.addColorStop(1, '#0a0508')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // 背景装饰
  ctx.fillStyle = 'rgba(251,113,133,0.03)'
  for (let i = 0; i < 8; i++) {
    ctx.beginPath()
    ctx.arc((i * 97 + 30) % W, (i * 53 + 20) % H, 30 + i * 5, 0, Math.PI * 2)
    ctx.fill()
  }

  // 瓦片
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (grid[y][x] !== 1) continue
      const px = x * TILE, py = y * TILE
      const isFloor = y >= 14
      const isWall = x === 0 || x === COLS - 1
      ctx.fillStyle = isFloor ? '#3d2833' : isWall ? '#2a1a24' : '#33202b'
      ctx.fillRect(px, py, TILE, TILE)
      // 顶部高光
      if (y > 0 && grid[y - 1][x] === 0) {
        ctx.fillStyle = '#5a3a48'
        ctx.fillRect(px, py, TILE, 3)
      }
      // 纹理
      ctx.fillStyle = 'rgba(0,0,0,0.15)'
      ctx.fillRect(px + 2, py + TILE - 4, TILE - 4, 2)
    }
  }

  // 门指示
  const [dl, dr, du, dd] = def.doors
  ctx.save()
  ctx.shadowColor = '#fb7185'; ctx.shadowBlur = 8
  if (dr) { ctx.fillStyle = '#fb7185'; ctx.fillRect(W - 4, 11 * TILE, 4, 3 * TILE) }
  if (dl) { ctx.fillStyle = '#fb7185'; ctx.fillRect(0, 11 * TILE, 4, 3 * TILE) }
  if (du) { ctx.fillStyle = '#fb7185'; ctx.fillRect(11 * TILE, 0, 2 * TILE, 4) }
  if (dd) { ctx.fillStyle = '#fb7185'; ctx.fillRect(11 * TILE, H - 4, 2 * TILE, 4) }
  ctx.restore()

  // 道具
  for (let i = 0; i < def.pickups.length; i++) {
    if (collected.has(currentRoom + '-' + i)) continue
    const [px, py, type] = def.pickups[i]
    const cx = px * TILE + TILE / 2, cy = py * TILE + TILE / 2 + Math.sin(Date.now() / 300 + i) * 3
    ctx.save()
    ctx.shadowColor = '#fb7185'; ctx.shadowBlur = 14
    if (type === 'doubleJump') {
      ctx.fillStyle = '#fb7185'
      ctx.beginPath(); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 7, cy + 2); ctx.lineTo(cx + 3, cy + 2); ctx.lineTo(cx + 3, cy + 7); ctx.lineTo(cx - 3, cy + 7); ctx.lineTo(cx - 3, cy + 2); ctx.lineTo(cx - 7, cy + 2); ctx.closePath(); ctx.fill()
    } else if (type === 'dash') {
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath(); ctx.moveTo(cx - 6, cy - 6); ctx.lineTo(cx + 4, cy - 1); ctx.lineTo(cx, cy); ctx.lineTo(cx + 6, cy + 6); ctx.lineTo(cx - 2, cy + 1); ctx.lineTo(cx - 6, cy + 6); ctx.lineTo(cx - 2, cy); ctx.closePath(); ctx.fill()
    } else {
      ctx.fillStyle = '#4ade80'
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.fillRect(cx - 1.5, cy - 5, 3, 10); ctx.fillRect(cx - 5, cy - 1.5, 10, 3)
    }
    ctx.restore()
  }

  // 敌人
  const rs = roomStates[currentRoom]
  for (const e of rs.enemies) {
    if (!e.alive) continue
    ctx.save()
    if (e.type === 'walker') {
      ctx.shadowColor = '#a78bfa'; ctx.shadowBlur = 6
      ctx.fillStyle = '#7c3aed'
      ctx.fillRect(e.x, e.y + 4, 16, 14)
      ctx.fillStyle = '#c4b5fd'
      ctx.beginPath(); ctx.arc(e.x + 8, e.y + 4, 7, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#1a0a14'
      ctx.fillRect(e.x + 4 + (e.dir > 0 ? 2 : 0), e.y + 2, 2, 2)
      ctx.fillRect(e.x + 10 + (e.dir > 0 ? 2 : 0), e.y + 2, 2, 2)
    } else {
      ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 8
      ctx.fillStyle = '#db2777'
      ctx.beginPath(); ctx.arc(e.x + 8, e.y + 8, 8, 0, Math.PI * 2); ctx.fill()
      // 翅膀
      ctx.fillStyle = '#f9a8d4'
      const wf = Math.sin(e.phase * 3) * 3
      ctx.beginPath(); ctx.ellipse(e.x - 2, e.y + 5 + wf, 5, 3, -0.3, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.ellipse(e.x + 18, e.y + 5 + wf, 5, 3, 0.3, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(e.x + 5, e.y + 6, 2, 0, Math.PI * 2); ctx.arc(e.x + 11, e.y + 6, 2, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(e.x + 5, e.y + 6, 1, 0, Math.PI * 2); ctx.arc(e.x + 11, e.y + 6, 1, 0, Math.PI * 2); ctx.fill()
    }
    // 血条
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#1f2937'; ctx.fillRect(e.x, e.y - 6, 16, 3)
      ctx.fillStyle = '#f87171'; ctx.fillRect(e.x, e.y - 6, 16 * (e.hp / e.maxHp), 3)
    }
    ctx.restore()
  }

  // Boss
  if (boss && currentRoom === 11 && boss.hp > 0) {
    ctx.save()
    if (boss.hurtFx > 0) ctx.globalAlpha = 0.5
    ctx.shadowColor = '#dc2626'; ctx.shadowBlur = 16
    // 身体
    ctx.fillStyle = '#991b1b'
    ctx.fillRect(boss.x, boss.y + 8, boss.w, boss.h - 8)
    // 头
    ctx.fillStyle = '#b91c1c'
    ctx.beginPath(); ctx.arc(boss.x + boss.w / 2, boss.y + 10, 14, 0, Math.PI * 2); ctx.fill()
    // 角
    ctx.fillStyle = '#450a0a'
    ctx.beginPath(); ctx.moveTo(boss.x + 6, boss.y + 2); ctx.lineTo(boss.x + 2, boss.y - 8); ctx.lineTo(boss.x + 12, boss.y + 4); ctx.fill()
    ctx.beginPath(); ctx.moveTo(boss.x + boss.w - 6, boss.y + 2); ctx.lineTo(boss.x + boss.w - 2, boss.y - 8); ctx.lineTo(boss.x + boss.w - 12, boss.y + 4); ctx.fill()
    // 眼睛
    ctx.fillStyle = '#fef08a'
    ctx.beginPath(); ctx.arc(boss.x + boss.w / 2 - 5, boss.y + 8, 3, 0, Math.PI * 2); ctx.arc(boss.x + boss.w / 2 + 5, boss.y + 8, 3, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#000'
    ctx.beginPath(); ctx.arc(boss.x + boss.w / 2 - 5 + boss.facing, boss.y + 8, 1.5, 0, Math.PI * 2); ctx.arc(boss.x + boss.w / 2 + 5 + boss.facing, boss.y + 8, 1.5, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    // Boss 血条
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(W / 2 - 80, 12, 160, 10)
    ctx.fillStyle = '#dc2626'; ctx.fillRect(W / 2 - 80, 12, 160 * (boss.hp / boss.maxHp), 10)
    ctx.strokeStyle = '#fb7185'; ctx.lineWidth = 1; ctx.strokeRect(W / 2 - 80, 12, 160, 10)
    ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'
    ctx.fillText('深渊领主', W / 2, 10)
  }

  // 玩家
  {
    const p = player
    ctx.save()
    if (p.hurtFx > 0 && Math.floor(p.hurtFx / 2) % 2 === 0) ctx.globalAlpha = 0.4
    if (p.invincible > 0 && p.dashing <= 0 && Math.floor(p.invincible / 3) % 2 === 0) ctx.globalAlpha = 0.5
    const cx = p.x + p.w / 2
    // 斗篷
    ctx.fillStyle = '#be123c'
    ctx.beginPath()
    ctx.moveTo(cx - p.facing * 2, p.y + 4)
    ctx.lineTo(cx - p.facing * 10, p.y + p.h)
    ctx.lineTo(cx + p.facing * 4, p.y + p.h)
    ctx.lineTo(cx + p.facing * 2, p.y + 8)
    ctx.closePath(); ctx.fill()
    // 身体
    ctx.shadowColor = p.dashing > 0 ? '#fbbf24' : '#fb7185'
    ctx.shadowBlur = p.dashing > 0 ? 16 : 8
    ctx.fillStyle = '#f43f5e'
    ctx.fillRect(p.x, p.y + 6, p.w, p.h - 6)
    // 头
    ctx.fillStyle = '#fda4af'
    ctx.beginPath(); ctx.arc(cx, p.y + 5, 6, 0, Math.PI * 2); ctx.fill()
    // 眼睛
    ctx.fillStyle = '#1a0a14'
    ctx.fillRect(cx + p.facing * 1 - 2, p.y + 3, 2, 2)
    ctx.fillRect(cx + p.facing * 1 + 2, p.y + 3, 2, 2)
    // 剑
    if (p.attackFx > 0) {
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 3
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 10
      ctx.beginPath()
      const sx = p.facing > 0 ? p.x + p.w : p.x
      ctx.moveTo(sx, p.y + 4)
      ctx.lineTo(sx + p.facing * 20, p.y + 10)
      ctx.stroke()
    } else {
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(cx + p.facing * 6, p.y + 10)
      ctx.lineTo(cx + p.facing * 6, p.y + p.h + 2)
      ctx.stroke()
    }
    ctx.restore()
    // 冲刺残影
    if (p.dashing > 0) {
      ctx.save()
      ctx.globalAlpha = 0.3
      ctx.fillStyle = '#fbbf24'
      ctx.fillRect(p.x - p.facing * 8, p.y + 6, p.w, p.h - 6)
      ctx.restore()
    }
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

  // 房间切换闪光
  if (transitionFx > 0) {
    ctx.fillStyle = `rgba(251,113,133,${transitionFx / 30})`
    ctx.fillRect(0, 0, W, H)
  }

  // 房间名
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.font = 'bold 11px monospace'
  ctx.textAlign = 'center'
  ctx.fillText(roomName.value, W / 2, H - 8)
  ctx.restore()

  // 小地图
  drawMinimap()
}

function drawMinimap() {
  const cellW = 22, cellH = 16
  const mw = ROOM_COLS * cellW, mh = ROOM_ROWS * cellH
  const mx = W - mw - 8, my = 8
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  ctx.fillRect(mx - 3, my - 3, mw + 6, mh + 6)
  for (let r = 0; r < ROOM_DEFS.length; r++) {
    const col = r % ROOM_COLS, row = Math.floor(r / ROOM_COLS)
    const rx = mx + col * cellW, ry = my + row * cellH
    const explored = exploredRooms.has(r)
    const isCurrent = r === currentRoom
    ctx.fillStyle = isCurrent ? '#fb7185' : explored ? '#4a3540' : '#1a1015'
    ctx.fillRect(rx + 1, ry + 1, cellW - 2, cellH - 2)
    if (explored) {
      // 门
      const [dl, dr, du, dd] = ROOM_DEFS[r].doors
      ctx.fillStyle = isCurrent ? '#fff' : '#fb7185'
      if (dr) ctx.fillRect(rx + cellW - 2, ry + cellH / 2 - 2, 2, 4)
      if (dl) ctx.fillRect(rx, ry + cellH / 2 - 2, 2, 4)
      if (du) ctx.fillRect(rx + cellW / 2 - 2, ry, 4, 2)
      if (dd) ctx.fillRect(rx + cellW / 2 - 2, ry + cellH - 2, 4, 2)
    }
    if (ROOM_DEFS[r].boss && explored) {
      ctx.fillStyle = '#dc2626'
      ctx.beginPath(); ctx.arc(rx + cellW / 2, ry + cellH / 2, 3, 0, Math.PI * 2); ctx.fill()
    }
  }
  ctx.restore()
}

/* ─── 输入 ─── */
function onKeyDown(e) {
  const k = e.key.toLowerCase()
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault()
  if (k === ' ' || k === 'arrowup' || k === 'w') {
    if (status.value === 'running' && !keys[k]) tryJump()
  }
  if (k === 'shift') {
    if (status.value === 'running') tryDash()
  }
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
    title="银河恶魔城"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#fb7185"
    instructions="← → / A D 移动 · 空格/W 跳跃 · Shift 冲刺 · J 攻击 · ESC 暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--life">HP <b>{{ '♥'.repeat(hp) }}{{ '♡'.repeat(maxHp - hp) }}</b></span>
      <span class="gs-chip" :class="{ 'gs-chip--accent': hasDoubleJump }" :title="hasDoubleJump ? '已获得二段跳' : '未获得二段跳'">
        <b style="opacity:{{ hasDoubleJump ? 1 : 0.35 }}">⇈二段跳</b>
      </span>
      <span class="gs-chip" :class="{ 'gs-chip--accent': hasDash }" :title="hasDash ? '已获得冲刺' : '未获得冲刺'">
        <b style="opacity:{{ hasDash ? 1 : 0.35 }}">⚡冲刺</b>
      </span>
      <span class="gs-chip">击杀 <b>{{ kills }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>探索 12 个互联房间，收集 <span style="color:#fb7185">二段跳</span> 和 <span style="color:#fbbf24">冲刺</span> 能力，穿越能力门，击败深渊领主通关。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> 或 <kbd>A</kbd><kbd>D</kbd> 移动</li>
          <li><kbd>空格</kbd> / <kbd>W</kbd> / <kbd>↑</kbd> 跳跃（获得二段跳后可空中再跳）</li>
          <li><kbd>Shift</kbd> 冲刺（获得后，短暂无敌+高速）</li>
          <li><kbd>J</kbd> 挥剑攻击</li>
          <li><kbd>ESC</kbd> 暂停</li>
        </ul>
        <h3>能力门</h3>
        <ul>
          <li><span style="color:#fb7185">高墙</span> — 需二段跳翻越</li>
          <li><span style="color:#fbbf24">断崖</span> — 需冲刺跨越</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🗡️</div>
          <h2 class="gs-title">银河恶魔城</h2>
          <p class="gs-sub">Metroidvania · 能力解锁 · Boss 战</p>
          <button class="gs-btn" type="button" @click="start">开始冒险</button>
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
          <h2 class="gs-title gs-title--lose">你倒下了</h2>
          <p class="gs-score">击杀 <b>{{ kills }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关！</h2>
          <p class="gs-score">击败深渊领主 · 击杀 <b>{{ kills }}</b></p>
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
