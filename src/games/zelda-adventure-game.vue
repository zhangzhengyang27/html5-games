<script setup>
/**
 * 塞尔达冒险 — 俯视角 2D 动作冒险
 * 纯 Canvas：4×4 房间网格、八方向移动、挥剑攻击、敌人 AI、门/钥匙、宝箱、小地图、黑屏过渡。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:zelda-adventure-game-best'
const W = 480
const H = 360
const WALL = 16
const DOOR_W = 48
const GRID = 4

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const kills = ref(0)
const keysHeld = ref(0)
const hp = ref(6)
const maxHp = 6
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let player = null
let rooms = []
let curRoom = { x: 0, y: 0 }
let enemies = []
let drops = []
let obstacles = []
let treasure = null
let explored = []
let transition = 0 // 0=none, >0=fade out, <0=fade in
let transitionDir = null
let keys = { up: false, down: false, left: false, right: false, attack: false }
let particles = []

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

// ─── 房间定义 ───
// doors: n/s/e/w = 'open' | 'locked' | null
function buildRooms() {
  const R = []
  for (let y = 0; y < GRID; y++) {
    R[y] = []
    for (let x = 0; x < GRID; x++) {
      R[y][x] = { doors: {}, enemies: [], obstacles: [], treasure: null, cleared: false }
    }
  }
  // 连接门
  const conn = (x1, y1, x2, y2, locked = false) => {
    const d = locked ? 'locked' : 'open'
    if (x2 > x1) { R[y1][x1].doors.e = d; R[y2][x2].doors.w = d }
    else if (x2 < x1) { R[y1][x1].doors.w = d; R[y2][x2].doors.e = d }
    else if (y2 > y1) { R[y1][x1].doors.s = d; R[y2][x2].doors.n = d }
    else { R[y1][x1].doors.n = d; R[y2][x2].doors.s = d }
  }
  // 4x4 地图连通
  conn(0,0,1,0); conn(1,0,2,0); conn(2,0,3,0)
  conn(0,0,0,1); conn(1,0,1,1); conn(2,0,2,1); conn(3,0,3,1)
  conn(0,1,1,1); conn(1,1,2,1); conn(2,1,3,1, true) // 锁门通往最终
  conn(0,1,0,2); conn(1,1,1,2); conn(2,1,2,2); conn(3,1,3,2)
  conn(0,2,1,2); conn(1,2,2,2); conn(2,2,3,2)
  conn(0,2,0,3); conn(1,2,1,3); conn(2,2,2,3); conn(3,2,3,3)
  conn(0,3,1,3); conn(1,3,2,3); conn(2,3,3,3)

  // 敌人布置
  const addE = (x, y, list) => { R[y][x].enemies = list }
  addE(1,0, [{type:'slime',x:200,y:180},{type:'bat',x:300,y:120}])
  addE(2,0, [{type:'skeleton',x:240,y:200},{type:'slime',x:150,y:250}])
  addE(3,0, [{type:'bat',x:200,y:150},{type:'bat',x:300,y:200},{type:'slime',x:250,y:250}])
  addE(0,1, [{type:'slime',x:200,y:200},{type:'skeleton',x:300,y:180}])
  addE(1,1, [{type:'bat',x:240,y:150}])
  addE(2,1, [{type:'skeleton',x:200,y:200},{type:'skeleton',x:300,y:220}])
  addE(0,2, [{type:'slime',x:180,y:180},{type:'slime',x:280,y:220},{type:'bat',x:240,y:140}])
  addE(1,2, [{type:'skeleton',x:220,y:200}])
  addE(2,2, [{type:'bat',x:200,y:160},{type:'bat',x:300,y:180}])
  addE(3,2, [{type:'skeleton',x:240,y:200},{type:'slime',x:180,y:240}])
  addE(0,3, [{type:'slime',x:200,y:200}])
  addE(1,3, [{type:'skeleton',x:220,y:180},{type:'bat',x:300,y:200}])
  addE(2,3, [{type:'slime',x:200,y:200},{type:'skeleton',x:300,y:220}])
  addE(3,3, [{type:'skeleton',x:200,y:180},{type:'skeleton',x:280,y:200},{type:'bat',x:240,y:140}])

  // 障碍物（石头/罐子）
  const addO = (x, y, list) => { R[y][x].obstacles = list }
  addO(1,0, [{x:160,y:120,w:24,h:24},{x:320,y:240,w:24,h:24}])
  addO(2,0, [{x:120,y:200,w:24,h:24},{x:360,y:160,w:24,h:24}])
  addO(0,1, [{x:240,y:120,w:24,h:24}])
  addO(2,1, [{x:160,y:240,w:24,h:24},{x:320,y:120,w:24,h:24}])
  addO(0,2, [{x:300,y:160,w:24,h:24}])
  addO(1,2, [{x:160,y:160,w:24,h:24},{x:320,y:240,w:24,h:24}])
  addO(3,2, [{x:200,y:260,w:24,h:24}])
  addO(1,3, [{x:280,y:240,w:24,h:24}])
  addO(2,3, [{x:160,y:180,w:24,h:24}])

  // 宝箱：钥匙房 (2,0)，红心房 (2,2)，最终宝物 (3,3)
  R[0][2].treasure = { type: 'key', x: 240, y: 180, taken: false }
  R[2][2].treasure = { type: 'heart', x: 240, y: 180, taken: false }
  R[3][3].treasure = { type: 'item', x: 240, y: 180, taken: false }

  return R
}

function loadRoom(x, y) {
  curRoom = { x, y }
  const r = rooms[y][x]
  enemies = r.enemies.map(e => makeEnemy(e.type, e.x, e.y))
  drops = []
  obstacles = r.obstacles.map(o => ({ ...o }))
  treasure = r.treasure ? { ...r.treasure } : null
  explored[y][x] = true
}

function makeEnemy(type, x, y) {
  if (type === 'slime') return { type, x, y, w: 20, h: 16, hp: 2, vx: 0, vy: 0, hitFlash: 0, bob: Math.random() * 6 }
  if (type === 'bat') return { type, x, y, w: 18, h: 14, hp: 1, vx: 0, vy: 0, hitFlash: 0, zig: Math.random() * Math.PI * 2 }
  return { type, x, y, w: 20, h: 22, hp: 3, vx: 0, vy: 0, hitFlash: 0, patrolDir: Math.random() > 0.5 ? 1 : -1, patrolTimer: 0 }
}

function fullReset() {
  score.value = 0
  kills.value = 0
  keysHeld.value = 0
  hp.value = maxHp
  newRecord.value = false
  rooms = buildRooms()
  explored = Array.from({ length: GRID }, () => Array(GRID).fill(false))
  curRoom = { x: 0, y: 0 }
  loadRoom(0, 0)
  player = {
    x: W / 2, y: H / 2, w: 18, h: 20,
    dir: 'down', attacking: false, attackTimer: 0, attackCd: 0,
    invuln: 0, walkFrame: 0,
  }
  transition = 0
  particles = []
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
  if (status.value === 'paused') { status.value = 'running'; lastTs = 0; loop() }
}
function pause() {
  if (status.value === 'running') { status.value = 'paused'; cancelAnimationFrame(raf) }
}
function togglePause() {
  if (status.value === 'running') pause()
  else if (status.value === 'paused') resume()
}
function restart() { cancelAnimationFrame(raf); start() }

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) { best.value = score.value; newRecord.value = true; writeBest(best.value) }
  play(win ? 'win' : 'gameover')
}

function rectOverlap(a, b) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2
}

function collideObstacles(ent) {
  for (const o of obstacles) {
    if (Math.abs(ent.x - (o.x + o.w / 2)) < (ent.w + o.w) / 2 &&
        Math.abs(ent.y - (o.y + o.h / 2)) < (ent.h + o.h) / 2) {
      return true
    }
  }
  return false
}

function update(dt) {
  // 过渡
  if (transition !== 0) {
    transition += transition > 0 ? dt * 0.08 : -dt * 0.08
    if (transition > 0 && transition >= 1) {
      // 切换房间
      doTransition()
      transition = -1
    } else if (transition < 0 && transition >= 0) {
      transition = 0
    }
    if (transition < 0 && transition > -0.01) transition = 0
    draw()
    return
  }

  // 玩家移动
  let mx = 0, my = 0
  if (keys.left) mx -= 1
  if (keys.right) mx += 1
  if (keys.up) my -= 1
  if (keys.down) my += 1
  if (mx !== 0 && my !== 0) { mx *= 0.707; my *= 0.707 }
  const speed = 2.4
  player.x += mx * speed * dt
  player.y += my * speed * dt
  if (mx !== 0 || my !== 0) {
    player.walkFrame += dt * 0.25
    if (Math.abs(mx) > Math.abs(my)) player.dir = mx > 0 ? 'right' : 'left'
    else player.dir = my > 0 ? 'down' : 'up'
  }

  // 边界
  player.x = Math.max(WALL + player.w / 2, Math.min(W - WALL - player.w / 2, player.x))
  player.y = Math.max(WALL + player.h / 2, Math.min(H - WALL - player.h / 2, player.y))

  // 障碍物碰撞（简单推回）
  if (collideObstacles(player)) {
    player.x -= mx * speed * dt
    player.y -= my * speed * dt
  }

  // 攻击
  if (player.attackCd > 0) player.attackCd -= dt
  if (keys.attack && player.attackCd <= 0 && !player.attacking) {
    player.attacking = true
    player.attackTimer = 12
    player.attackCd = 24
    play('shoot')
  }
  if (player.attacking) {
    player.attackTimer -= dt
    if (player.attackTimer <= 0) player.attacking = false
  }

  // 无敌帧
  if (player.invuln > 0) player.invuln -= dt

  // 敌人
  for (const e of enemies) {
    if (e.hp <= 0) continue
    if (e.hitFlash > 0) e.hitFlash -= dt
    const dx = player.x - e.x
    const dy = player.y - e.y
    const dist = Math.sqrt(dx * dx + dy * dy)

    if (e.type === 'slime') {
      e.bob += dt * 0.15
      if (dist < 200) {
        e.vx = (dx / dist) * 0.8
        e.vy = (dy / dist) * 0.8
      } else {
        e.vx *= 0.95; e.vy *= 0.95
      }
    } else if (e.type === 'bat') {
      e.zig += dt * 0.2
      if (dist < 250) {
        const perp = Math.atan2(dy, dx) + Math.PI / 2
        e.vx = (dx / dist) * 1.4 + Math.cos(e.zig * 3) * 0.8 + Math.cos(perp) * Math.sin(e.zig * 2) * 0.5
        e.vy = (dy / dist) * 1.4 + Math.sin(e.zig * 3) * 0.8 + Math.sin(perp) * Math.sin(e.zig * 2) * 0.5
      }
    } else { // skeleton
      e.patrolTimer -= dt
      if (dist < 150) {
        e.vx = (dx / dist) * 1.2
        e.vy = (dy / dist) * 1.2
      } else {
        if (e.patrolTimer <= 0) { e.patrolDir = Math.random() > 0.5 ? 1 : -1; e.patrolTimer = 60 + Math.random() * 60 }
        e.vx = e.patrolDir * 0.6
        e.vy = 0
      }
    }

    e.x += e.vx * dt
    e.y += e.vy * dt
    e.x = Math.max(WALL + e.w / 2, Math.min(W - WALL - e.w / 2, e.x))
    e.y = Math.max(WALL + e.h / 2, Math.min(H - WALL - e.h / 2, e.y))
    if (collideObstacles(e)) {
      e.x -= e.vx * dt
      e.y -= e.vy * dt
      if (e.type === 'skeleton') e.patrolDir *= -1
    }

    // 剑攻击判定
    if (player.attacking && player.attackTimer > 4) {
      const range = 36
      let inArc = false
      if (player.dir === 'up' && dy < 0 && Math.abs(dx) < range && dist < range + 10) inArc = true
      if (player.dir === 'down' && dy > 0 && Math.abs(dx) < range && dist < range + 10) inArc = true
      if (player.dir === 'left' && dx < 0 && Math.abs(dy) < range && dist < range + 10) inArc = true
      if (player.dir === 'right' && dx > 0 && Math.abs(dy) < range && dist < range + 10) inArc = true
      if (inArc && e.hitFlash <= 0) {
        e.hp -= 1
        e.hitFlash = 8
        play('hit')
        // 击退
        e.x += (dx / (dist || 1)) * -8
        e.y += (dy / (dist || 1)) * -8
        if (e.hp <= 0) {
          kills.value++
          score.value += 50
          play('pop')
          spawnParticles(e.x, e.y, e.type === 'bat' ? '#a78bfa' : e.type === 'slime' ? '#4ade80' : '#e2e8f0')
          // 掉落
          if (Math.random() < 0.3) drops.push({ type: 'heart', x: e.x, y: e.y, bob: 0 })
          else if (Math.random() < 0.15) drops.push({ type: 'key', x: e.x, y: e.y, bob: 0 })
        }
      }
    }

    // 接触伤害
    if (player.invuln <= 0 && rectOverlap(player, e)) {
      hurtPlayer()
    }
  }

  // 清理死敌
  enemies = enemies.filter(e => e.hp > 0)
  if (enemies.length === 0) rooms[curRoom.y][curRoom.x].cleared = true

  // 掉落物
  for (const d of drops) {
    d.bob += dt * 0.1
    if (Math.abs(player.x - d.x) < 18 && Math.abs(player.y - d.y) < 18) {
      if (d.type === 'heart') { hp.value = Math.min(maxHp, hp.value + 2); play('eat') }
      else if (d.type === 'key') { keysHeld.value++; play('coin') }
      d.taken = true
    }
  }
  drops = drops.filter(d => !d.taken)

  // 宝箱
  if (treasure && !treasure.taken && Math.abs(player.x - treasure.x) < 22 && Math.abs(player.y - treasure.y) < 22) {
    treasure.taken = true
    rooms[curRoom.y][curRoom.x].treasure.taken = true
    if (treasure.type === 'key') { keysHeld.value++; score.value += 100; play('coin') }
    else if (treasure.type === 'heart') { hp.value = maxHp; score.value += 100; play('eat') }
    else if (treasure.type === 'item') { score.value += 500; play('win'); finish(true); return }
  }

  // 门检测
  checkDoors()

  // 粒子
  for (const p of particles) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
  }
  particles = particles.filter(p => p.life > 0)
}

function spawnParticles(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2
    const s = 1 + Math.random() * 2
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 20 + Math.random() * 15, color })
  }
}

function hurtPlayer() {
  hp.value -= 2
  player.invuln = 60
  play('hit')
  if (hp.value <= 0) { hp.value = 0; finish(false) }
}

function checkDoors() {
  const r = rooms[curRoom.y][curRoom.x]
  const cx = W / 2
  // 北门
  if (r.doors.n && player.y < WALL + 4 && Math.abs(player.x - cx) < DOOR_W / 2) {
    tryTransition('n', r.doors.n)
  }
  if (r.doors.s && player.y > H - WALL - 4 && Math.abs(player.x - cx) < DOOR_W / 2) {
    tryTransition('s', r.doors.s)
  }
  if (r.doors.w && player.x < WALL + 4 && Math.abs(player.y - H / 2) < DOOR_W / 2) {
    tryTransition('w', r.doors.w)
  }
  if (r.doors.e && player.x > W - WALL - 4 && Math.abs(player.y - H / 2) < DOOR_W / 2) {
    tryTransition('e', r.doors.e)
  }
}

function tryTransition(dir, doorType) {
  if (doorType === 'locked') {
    if (keysHeld.value > 0) {
      keysHeld.value--
      // 解锁
      const r = rooms[curRoom.y][curRoom.x]
      r.doors[dir] = 'open'
      const opp = { n: 's', s: 'n', e: 'w', w: 'e' }[dir]
      const nx = curRoom.x + (dir === 'e' ? 1 : dir === 'w' ? -1 : 0)
      const ny = curRoom.y + (dir === 's' ? 1 : dir === 'n' ? -1 : 0)
      if (rooms[ny] && rooms[ny][nx]) rooms[ny][nx].doors[opp] = 'open'
      play('select')
    } else {
      play('error')
      return
    }
  }
  transitionDir = dir
  transition = 0.01
}

function doTransition() {
  const dir = transitionDir
  let nx = curRoom.x, ny = curRoom.y
  if (dir === 'n') ny--
  else if (dir === 's') ny++
  else if (dir === 'e') nx++
  else if (dir === 'w') nx--
  loadRoom(nx, ny)
  // 玩家从对侧门出现
  if (dir === 'n') { player.y = H - WALL - player.h / 2 - 6; player.x = W / 2 }
  else if (dir === 's') { player.y = WALL + player.h / 2 + 6; player.x = W / 2 }
  else if (dir === 'e') { player.x = WALL + player.w / 2 + 6; player.y = H / 2 }
  else if (dir === 'w') { player.x = W - WALL - player.w / 2 - 6; player.y = H / 2 }
  play('move')
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // 地面
  ctx.fillStyle = '#0a1a12'
  ctx.fillRect(0, 0, W, H)
  // 地板纹理
  ctx.fillStyle = 'rgba(74,222,128,0.04)'
  for (let y = WALL; y < H - WALL; y += 32) {
    for (let x = WALL; x < W - WALL; x += 32) {
      if ((x + y) % 64 === 0) ctx.fillRect(x, y, 32, 32)
    }
  }

  // 墙
  const r = rooms[curRoom.y]?.[curRoom.x]
  ctx.fillStyle = '#1e3a2a'
  ctx.fillRect(0, 0, W, WALL)
  ctx.fillRect(0, H - WALL, W, WALL)
  ctx.fillRect(0, 0, WALL, H)
  ctx.fillRect(W - WALL, 0, WALL, H)
  // 墙砖纹
  ctx.fillStyle = '#2d5a3e'
  for (let x = 0; x < W; x += 32) {
    ctx.fillRect(x + 1, 2, 30, 3)
    ctx.fillRect(x + 1, H - WALL + 2, 30, 3)
  }
  for (let y = 0; y < H; y += 32) {
    ctx.fillRect(2, y + 1, 3, 30)
    ctx.fillRect(W - WALL + 2, y + 1, 3, 30)
  }

  // 门
  if (r) {
    const doorColors = { open: '#4ade80', locked: '#f87171' }
    const drawDoor = (side, type) => {
      ctx.fillStyle = doorColors[type] || '#4ade80'
      ctx.save()
      ctx.shadowColor = ctx.fillStyle
      ctx.shadowBlur = 8
      if (side === 'n') ctx.fillRect(W / 2 - DOOR_W / 2, 0, DOOR_W, WALL)
      if (side === 's') ctx.fillRect(W / 2 - DOOR_W / 2, H - WALL, DOOR_W, WALL)
      if (side === 'w') ctx.fillRect(0, H / 2 - DOOR_W / 2, WALL, DOOR_W)
      if (side === 'e') ctx.fillRect(W - WALL, H / 2 - DOOR_W / 2, WALL, DOOR_W)
      ctx.restore()
      if (type === 'locked') {
        ctx.fillStyle = '#fff'
        ctx.font = '10px monospace'
        ctx.textAlign = 'center'
        if (side === 'n') ctx.fillText('🔒', W / 2, WALL - 4)
        if (side === 's') ctx.fillText('🔒', W / 2, H - 4)
        if (side === 'w') ctx.fillText('🔒', WALL - 2, H / 2 + 4)
        if (side === 'e') ctx.fillText('🔒', W - WALL + 14, H / 2 + 4)
      }
    }
    if (r.doors.n) drawDoor('n', r.doors.n)
    if (r.doors.s) drawDoor('s', r.doors.s)
    if (r.doors.w) drawDoor('w', r.doors.w)
    if (r.doors.e) drawDoor('e', r.doors.e)
  }

  // 障碍物
  for (const o of obstacles) {
    ctx.fillStyle = '#4b5563'
    ctx.fillRect(o.x, o.y, o.w, o.h)
    ctx.fillStyle = '#6b7280'
    ctx.fillRect(o.x + 2, o.y + 2, o.w - 4, 4)
  }

  // 宝箱
  if (treasure && !treasure.taken) {
    ctx.save()
    const glow = treasure.type === 'item' ? '#fbbf24' : treasure.type === 'key' ? '#fbbf24' : '#f87171'
    ctx.shadowColor = glow
    ctx.shadowBlur = 12
    ctx.fillStyle = '#92400e'
    ctx.fillRect(treasure.x - 14, treasure.y - 10, 28, 20)
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(treasure.x - 14, treasure.y - 10, 28, 6)
    ctx.fillStyle = '#fde68a'
    ctx.fillRect(treasure.x - 3, treasure.y - 4, 6, 8)
    ctx.restore()
  }

  // 掉落物
  for (const d of drops) {
    const by = d.y + Math.sin(d.bob) * 3
    if (d.type === 'heart') {
      ctx.fillStyle = '#f87171'
      ctx.save()
      ctx.shadowColor = '#f87171'
      ctx.shadowBlur = 8
      ctx.font = '16px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('♥', d.x, by + 5)
      ctx.restore()
    } else {
      ctx.fillStyle = '#fbbf24'
      ctx.save()
      ctx.shadowColor = '#fbbf24'
      ctx.shadowBlur = 8
      ctx.font = '14px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('🔑', d.x, by + 5)
      ctx.restore()
    }
  }

  // 敌人
  for (const e of enemies) drawEnemy(e)

  // 玩家
  drawPlayer()

  // 粒子
  for (const p of particles) {
    ctx.globalAlpha = Math.min(1, p.life / 20)
    ctx.fillStyle = p.color
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4)
  }
  ctx.globalAlpha = 1

  // 小地图
  drawMinimap()

  // 过渡黑屏
  if (transition !== 0) {
    const alpha = transition > 0 ? transition : -transition
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, alpha)})`
    ctx.fillRect(0, 0, W, H)
  }
}

function drawPlayer() {
  const p = player
  if (p.invuln > 0 && Math.floor(p.invuln / 3) % 2 === 0) return
  const x = p.x - p.w / 2
  const y = p.y - p.h / 2
  const bob = Math.sin(p.walkFrame) * 1
  // 身体（绿衣）
  ctx.fillStyle = '#16a34a'
  ctx.fillRect(x + 2, y + 8 + bob, p.w - 4, p.h - 10)
  // 头
  ctx.fillStyle = '#fcd9b6'
  ctx.fillRect(x + 3, y + bob, p.w - 6, 9)
  // 帽子
  ctx.fillStyle = '#15803d'
  ctx.fillRect(x + 2, y - 1 + bob, p.w - 4, 4)
  // 眼睛（根据方向）
  ctx.fillStyle = '#000'
  if (p.dir === 'down') {
    ctx.fillRect(x + 5, y + 4 + bob, 2, 2)
    ctx.fillRect(x + p.w - 7, y + 4 + bob, 2, 2)
  } else if (p.dir === 'up') {
    // 不画眼睛
  } else if (p.dir === 'left') {
    ctx.fillRect(x + 3, y + 4 + bob, 2, 2)
  } else {
    ctx.fillRect(x + p.w - 5, y + 4 + bob, 2, 2)
  }
  // 剑
  if (p.attacking) {
    ctx.save()
    ctx.translate(p.x, p.y)
    const angles = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 }
    const baseAngle = angles[p.dir]
    const swing = (1 - p.attackTimer / 12) * Math.PI * 0.8 - Math.PI * 0.4
    ctx.rotate(baseAngle + swing)
    ctx.fillStyle = '#e2e8f0'
    ctx.shadowColor = '#4ade80'
    ctx.shadowBlur = 10
    ctx.fillRect(8, -2, 28, 4)
    ctx.fillStyle = '#92400e'
    ctx.fillRect(4, -3, 6, 6)
    ctx.restore()
  }
}

function drawEnemy(e) {
  const flash = e.hitFlash > 0
  if (e.type === 'slime') {
    const bob = Math.sin(e.bob) * 2
    ctx.fillStyle = flash ? '#fff' : '#22c55e'
    ctx.beginPath()
    ctx.ellipse(e.x, e.y + bob, e.w / 2, e.h / 2 + bob * 0.3, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#000'
    ctx.fillRect(e.x - 5, e.y - 2 + bob, 3, 3)
    ctx.fillRect(e.x + 2, e.y - 2 + bob, 3, 3)
  } else if (e.type === 'bat') {
    const wing = Math.sin(e.zig * 4) * 4
    ctx.fillStyle = flash ? '#fff' : '#7c3aed'
    ctx.beginPath()
    ctx.ellipse(e.x, e.y, 6, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    // 翅膀
    ctx.beginPath()
    ctx.moveTo(e.x - 4, e.y)
    ctx.lineTo(e.x - 12, e.y - wing)
    ctx.lineTo(e.x - 6, e.y + 2)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(e.x + 4, e.y)
    ctx.lineTo(e.x + 12, e.y - wing)
    ctx.lineTo(e.x + 6, e.y + 2)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(e.x - 3, e.y - 2, 2, 2)
    ctx.fillRect(e.x + 1, e.y - 2, 2, 2)
  } else { // skeleton
    ctx.fillStyle = flash ? '#fff' : '#e2e8f0'
    // 头骨
    ctx.beginPath()
    ctx.arc(e.x, e.y - 4, 7, 0, Math.PI * 2)
    ctx.fill()
    // 身体
    ctx.fillRect(e.x - 5, e.y + 2, 10, 10)
    // 眼窝
    ctx.fillStyle = '#000'
    ctx.fillRect(e.x - 4, e.y - 6, 3, 3)
    ctx.fillRect(e.x + 1, e.y - 6, 3, 3)
    // 剑
    ctx.fillStyle = '#94a3b8'
    ctx.fillRect(e.x + 6, e.y - 2, 10, 2)
  }
}

function drawMinimap() {
  const mmSize = 8
  const mmGap = 2
  const mmX = W - (GRID * (mmSize + mmGap)) - 10
  const mmY = 10
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fillRect(mmX - 4, mmY - 4, GRID * (mmSize + mmGap) + 4, GRID * (mmSize + mmGap) + 4)
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const px = mmX + x * (mmSize + mmGap)
      const py = mmY + y * (mmSize + mmGap)
      if (explored[y][x]) {
        ctx.fillStyle = curRoom.x === x && curRoom.y === y ? '#4ade80' : 'rgba(74,222,128,0.3)'
        ctx.fillRect(px, py, mmSize, mmSize)
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.05)'
        ctx.fillRect(px, py, mmSize, mmSize)
      }
    }
  }
}

function onKey(down, e) {
  const k = e.key.toLowerCase()
  if (k === 'arrowup' || k === 'w') keys.up = down
  if (k === 'arrowdown' || k === 's') keys.down = down
  if (k === 'arrowleft' || k === 'a') keys.left = down
  if (k === 'arrowright' || k === 'd') keys.right = down
  if (k === ' ' || k === 'j') { keys.attack = down; if (down) e.preventDefault() }
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

function onGlobalKey(e) {
  if (e.key === 'Enter') {
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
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
    title="塞尔达冒险"
    :ratio="1.33"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#4ade80"
    instructions="WASD / 方向键 八方向移动 · 空格 / J 挥剑 · Enter 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(Math.ceil(hp / 2)) }}{{ hp % 2 === 1 ? '♡' : '' }}</b></span>
      <span class="gs-chip">钥匙 <b>{{ keysHeld }}</b></span>
      <span class="gs-chip">击杀 <b>{{ kills }}</b></span>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在 4×4 房间迷宫中探索，找到钥匙解锁红门，进入最终房间获取宝物即通关。3 颗心（6 点血量）。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>WASD</kbd> / 方向键 八方向移动</li>
          <li><kbd>空格</kbd> / <kbd>J</kbd> 挥剑攻击（前方扇形）</li>
          <li>绿色门可通行，红色门需要钥匙</li>
          <li>消灭敌人有几率掉落红心或钥匙</li>
        </ul>
        <h3>敌人</h3>
        <ul>
          <li><b>史莱姆</b>：缓慢追击，2 血</li>
          <li><b>蝙蝠</b>：折线飞行，1 血</li>
          <li><b>骷髅</b>：巡逻+追击，3 血</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⚔️</div>
          <h2 class="gs-title">塞尔达冒险</h2>
          <p class="gs-sub">俯视角动作冒险 · 探索迷宫</p>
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
          <h2 class="gs-title gs-title--win">找到宝物！</h2>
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
  touch-action: none;
}
</style>
