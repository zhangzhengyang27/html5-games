<script setup>
/**
 * 射线投射 FPS — Wolfenstein 3D 风格
 * DDA 射线投射渲染墙面、精灵敌人深度缓冲、武器系统、小地图。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:fps-raycast-game-best'
const W = 600
const H = 400
const MAP_SIZE = 16
const FOV_PLANE = 0.66
const TOTAL_ENEMIES = 7

const canvasRef = ref(null)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const hp = ref(100)
const maxHp = ref(100)
const ammo = ref(30)
const kills = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

let map = []
let zBuffer = new Float32Array(W)
let player = null
let enemies = []
let pickups = []
let particles = []
let beams = []
let keys = {}
let muzzleFlash = 0
let hurtFx = 0
let pointerLocked = false

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

/* ─── 地图生成 ─── */
function genMap() {
  const m = []
  for (let y = 0; y < MAP_SIZE; y++) { m[y] = []; for (let x = 0; x < MAP_SIZE; x++) m[y][x] = 1 }
  const rooms = [
    { x: 1, y: 1, w: 5, h: 4 },
    { x: 8, y: 1, w: 6, h: 4 },
    { x: 1, y: 7, w: 4, h: 5 },
    { x: 7, y: 7, w: 7, h: 5 },
    { x: 1, y: 13, w: 13, h: 2 },
  ]
  for (const r of rooms)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) m[y][x] = 0
  // 走廊
  for (let x = 6; x <= 7; x++) m[2][x] = 0
  for (let y = 5; y <= 6; y++) m[y][3] = 0
  for (let y = 5; y <= 6; y++) m[y][11] = 0
  for (let x = 5; x <= 6; x++) m[9][x] = 0
  m[12][3] = 0
  m[12][10] = 0
  // 出口
  m[14][13] = 2
  return m
}

/* ─── 重置 ─── */
function fullReset() {
  map = genMap()
  hp.value = 100; maxHp.value = 100; ammo.value = 30; kills.value = 0
  newRecord.value = false
  player = { x: 2.5, y: 2.5, dirX: 1, dirY: 0, planeX: 0, planeY: FOV_PLANE, moveSpeed: 0.055, rotSpeed: 0.04, shootCd: 0, invincible: 0 }
  enemies = [
    { x: 11, y: 2.5, type: 'zombie', hp: 30, maxHp: 30, alive: true, atkCd: 0 },
    { x: 12.5, y: 3, type: 'skeleton', hp: 20, maxHp: 20, alive: true, atkCd: 0 },
    { x: 2.5, y: 9, type: 'zombie', hp: 30, maxHp: 30, alive: true, atkCd: 0 },
    { x: 10, y: 9, type: 'skeleton', hp: 20, maxHp: 20, alive: true, atkCd: 0 },
    { x: 12, y: 10, type: 'zombie', hp: 30, maxHp: 30, alive: true, atkCd: 0 },
    { x: 5, y: 14, type: 'skeleton', hp: 20, maxHp: 20, alive: true, atkCd: 0 },
    { x: 9, y: 14, type: 'zombie', hp: 30, maxHp: 30, alive: true, atkCd: 0 },
  ]
  pickups = [
    { x: 3.5, y: 2.5, type: 'ammo', taken: false },
    { x: 11, y: 2.5, type: 'health', taken: false },
    { x: 2.5, y: 10, type: 'ammo', taken: false },
    { x: 11, y: 9.5, type: 'health', taken: false },
    { x: 7, y: 14, type: 'ammo', taken: false },
  ]
  particles = []
  beams = []
  muzzleFlash = 0
  hurtFx = 0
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
function pause() {
  if (status.value === 'running') {
    status.value = 'paused'
    cancelAnimationFrame(raf)
    if (pointerLocked && document.exitPointerLock) document.exitPointerLock()
  }
}
function togglePause() { if (status.value === 'running') pause(); else if (status.value === 'paused') resume() }
function restart() { cancelAnimationFrame(raf); start() }

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (pointerLocked && document.exitPointerLock) document.exitPointerLock()
  const score = kills.value * 100 + (win ? 500 : 0) + Math.floor(hp.value)
  if (score > best.value) { best.value = score; newRecord.value = true; writeBest(best.value) }
  play(win ? 'win' : 'gameover')
}

/* ─── 主循环 ─── */
function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  render()
  raf = requestAnimationFrame(loop)
}

function isWall(x, y) {
  const mx = Math.floor(x), my = Math.floor(y)
  if (mx < 0 || my < 0 || mx >= MAP_SIZE || my >= MAP_SIZE) return true
  return map[my][mx] === 1
}
function tileAt(x, y) {
  const mx = Math.floor(x), my = Math.floor(y)
  if (mx < 0 || my < 0 || mx >= MAP_SIZE || my >= MAP_SIZE) return 1
  return map[my][mx]
}

function update(dt) {
  const p = player
  if (p.shootCd > 0) p.shootCd -= dt
  if (p.invincible > 0) p.invincible -= dt
  if (muzzleFlash > 0) muzzleFlash -= dt
  if (hurtFx > 0) hurtFx -= dt

  // 转向
  if (keys['arrowleft']) rotate(-p.rotSpeed * dt)
  if (keys['arrowright']) rotate(p.rotSpeed * dt)

  // 移动
  let mx = 0, my = 0
  if (keys['w'] || keys['arrowup']) { mx += p.dirX; my += p.dirY }
  if (keys['s'] || keys['arrowdown']) { mx -= p.dirX; my -= p.dirY }
  if (keys['a']) { mx += p.planeX; my += p.planeY }
  if (keys['d']) { mx -= p.planeX; my -= p.planeY }
  const len = Math.hypot(mx, my)
  if (len > 0) {
    mx = mx / len * p.moveSpeed * dt
    my = my / len * p.moveSpeed * dt
    // 分轴碰撞
    const nx = p.x + mx
    if (!isWall(nx + Math.sign(mx) * 0.2, p.y) && !isWall(nx + Math.sign(mx) * 0.2, p.y + 0.2) && !isWall(nx + Math.sign(mx) * 0.2, p.y - 0.2)) p.x = nx
    const ny = p.y + my
    if (!isWall(p.x, ny + Math.sign(my) * 0.2) && !isWall(p.x + 0.2, ny + Math.sign(my) * 0.2) && !isWall(p.x - 0.2, ny + Math.sign(my) * 0.2)) p.y = ny
  }

  // 射击
  if ((keys[' '] || keys['mouse']) && p.shootCd <= 0 && ammo.value > 0) {
    p.shootCd = 18
    ammo.value--
    muzzleFlash = 5
    play('shoot')
    shoot()
  }

  // 敌人 AI
  for (const e of enemies) {
    if (!e.alive) continue
    if (e.atkCd > 0) e.atkCd -= dt
    const dx = p.x - e.x, dy = p.y - e.y
    const dist = Math.hypot(dx, dy)
    const canSee = dist < 10 && hasLineOfSight(e.x, e.y, p.x, p.y)

    if (e.type === 'zombie') {
      if (canSee && dist > 0.7) {
        const spd = 0.02 * dt
        const nx = e.x + dx / dist * spd
        const ny = e.y + dy / dist * spd
        if (!isWall(nx, e.y)) e.x = nx
        if (!isWall(e.x, ny)) e.y = ny
      }
      if (dist < 0.9 && e.atkCd <= 0 && p.invincible <= 0) {
        e.atkCd = 50
        hurtPlayer(10)
        if (status.value !== 'running') return
      }
    } else {
      // skeleton: 保持距离，远程射击
      if (canSee) {
        if (dist < 3) {
          const spd = 0.015 * dt
          if (!isWall(e.x - dx / dist * spd, e.y)) e.x -= dx / dist * spd
          if (!isWall(e.x, e.y - dy / dist * spd)) e.y -= dy / dist * spd
        } else if (dist > 5) {
          const spd = 0.015 * dt
          if (!isWall(e.x + dx / dist * spd, e.y)) e.x += dx / dist * spd
          if (!isWall(e.x, e.y + dy / dist * spd)) e.y += dy / dist * spd
        }
        if (e.atkCd <= 0 && p.invincible <= 0) {
          e.atkCd = 80
          beams.push({ x1: e.x, y1: e.y, x2: p.x, y2: p.y, life: 8 })
          hurtPlayer(8)
          play('hit')
          if (status.value !== 'running') return
        }
      }
    }
  }

  // 拾取
  for (const pk of pickups) {
    if (pk.taken) continue
    if (Math.hypot(pk.x - p.x, pk.y - p.y) < 0.5) {
      pk.taken = true
      if (pk.type === 'ammo') { ammo.value = Math.min(99, ammo.value + 10); spawnText(p.x, p.y - 0.3, '+10 弹药', '#fbbf24') }
      else { hp.value = Math.min(maxHp.value, hp.value + 25); spawnText(p.x, p.y - 0.3, '+25 HP', '#4ade80') }
      play('coin')
      spawnParticles(pk.x, pk.y, pk.type === 'ammo' ? '#fbbf24' : '#4ade80', 8)
    }
  }

  // 出口
  if (tileAt(p.x, p.y) === 2) {
    finish(true)
    return
  }
  // 全灭
  if (enemies.every(e => !e.alive)) {
    finish(true)
    return
  }

  // 粒子
  for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt }
  particles = particles.filter(pt => pt.life > 0)
  for (const b of beams) b.life -= dt
  beams = beams.filter(b => b.life > 0)
}

function rotate(angle) {
  const p = player
  const oldDirX = p.dirX
  p.dirX = p.dirX * Math.cos(angle) - p.dirY * Math.sin(angle)
  p.dirY = oldDirX * Math.sin(angle) + p.dirY * Math.cos(angle)
  const oldPlaneX = p.planeX
  p.planeX = p.planeX * Math.cos(angle) - p.planeY * Math.sin(angle)
  p.planeY = oldPlaneX * Math.sin(angle) + p.planeY * Math.cos(angle)
}

function hasLineOfSight(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0
  const dist = Math.hypot(dx, dy)
  const steps = Math.ceil(dist * 4)
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    if (isWall(x0 + dx * t, y0 + dy * t)) return false
  }
  return true
}

function shoot() {
  const p = player
  // 沿朝向射线，找最近敌人
  let bestDist = 100, bestEnemy = null
  for (const e of enemies) {
    if (!e.alive) continue
    const dx = e.x - p.x, dy = e.y - p.y
    const proj = dx * p.dirX + dy * p.dirY
    if (proj <= 0 || proj > 12) continue
    const perp = Math.abs(dx * (-p.dirY) + dy * p.dirX)
    if (perp < 0.4 && proj < bestDist) {
      if (hasLineOfSight(p.x, p.y, e.x, e.y)) {
        bestDist = proj
        bestEnemy = e
      }
    }
  }
  if (bestEnemy) {
    bestEnemy.hp -= 15
    spawnParticles(bestEnemy.x, bestEnemy.y, '#ef4444', 8)
    if (bestEnemy.hp <= 0) {
      bestEnemy.alive = false
      kills.value++
      spawnParticles(bestEnemy.x, bestEnemy.y, '#ef4444', 16)
      play('explode')
    } else {
      play('hit')
    }
  }
}

function hurtPlayer(dmg) {
  if (player.invincible > 0) return
  hp.value -= dmg
  player.invincible = 30
  hurtFx = 12
  play('hit')
  if (hp.value <= 0) { hp.value = 0; finish(false) }
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 0.01 + Math.random() * 0.03
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 20 + Math.random() * 15, maxLife: 35, color, size: 3 + Math.random() * 3 })
  }
}
function spawnText(x, y, text, color) {
  particles.push({ x, y, vx: 0, vy: -0.015, life: 50, maxLife: 50, text, color, size: 12 })
}

/* ─── 渲染 ─── */
function render() {
  if (!ctx) return
  const p = player

  // 天花板 + 地板渐变
  const ceilGrad = ctx.createLinearGradient(0, 0, 0, H / 2)
  ceilGrad.addColorStop(0, '#1a0a0a')
  ceilGrad.addColorStop(1, '#2a1515')
  ctx.fillStyle = ceilGrad
  ctx.fillRect(0, 0, W, H / 2)
  const floorGrad = ctx.createLinearGradient(0, H / 2, 0, H)
  floorGrad.addColorStop(0, '#1a1a1a')
  floorGrad.addColorStop(1, '#0a0a0a')
  ctx.fillStyle = floorGrad
  ctx.fillRect(0, H / 2, W, H / 2)

  // 射线投射墙面
  for (let x = 0; x < W; x++) {
    const cameraX = 2 * x / W - 1
    const rayDirX = p.dirX + p.planeX * cameraX
    const rayDirY = p.dirY + p.planeY * cameraX
    let mapX = Math.floor(p.x), mapY = Math.floor(p.y)
    const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX)
    const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY)
    let stepX, stepY, sideDistX, sideDistY
    if (rayDirX < 0) { stepX = -1; sideDistX = (p.x - mapX) * deltaDistX }
    else { stepX = 1; sideDistX = (mapX + 1 - p.x) * deltaDistX }
    if (rayDirY < 0) { stepY = -1; sideDistY = (p.y - mapY) * deltaDistY }
    else { stepY = 1; sideDistY = (mapY + 1 - p.y) * deltaDistY }
    let hit = 0, side = 0, tileVal = 1
    let guard = 0
    while (hit === 0 && guard++ < 64) {
      if (sideDistX < sideDistY) { sideDistX += deltaDistX; mapX += stepX; side = 0 }
      else { sideDistY += deltaDistY; mapY += stepY; side = 1 }
      if (mapX < 0 || mapY < 0 || mapX >= MAP_SIZE || mapY >= MAP_SIZE) { hit = 1; tileVal = 1; break }
      if (map[mapY][mapX] > 0) { hit = 1; tileVal = map[mapY][mapX] }
    }
    const perpWallDist = side === 0 ? (sideDistX - deltaDistX) : (sideDistY - deltaDistY)
    zBuffer[x] = perpWallDist
    const lineHeight = Math.min(H * 4, H / perpWallDist)
    const drawStart = Math.max(0, -lineHeight / 2 + H / 2)
    const drawEnd = Math.min(H, lineHeight / 2 + H / 2)
    // 颜色
    let r, g, b
    if (tileVal === 2) { r = 34; g = 197; b = 94 } // 出口绿
    else if (side === 1) { r = 120; g = 40; b = 40 }
    else { r = 160; g = 55; b = 55 }
    // 距离雾化
    const fog = Math.max(0, 1 - perpWallDist / 14)
    r = Math.floor(r * fog + 10 * (1 - fog))
    g = Math.floor(g * fog + 10 * (1 - fog))
    b = Math.floor(b * fog + 10 * (1 - fog))
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(x, drawStart, 1, drawEnd - drawStart)
    // 墙面纹理线
    if (fog > 0.3) {
      const wallX = side === 0 ? p.y + perpWallDist * rayDirY : p.x + perpWallDist * rayDirX
      const texX = Math.floor(wallX * 8) % 8
      if (texX === 0 || texX === 4) {
        ctx.fillStyle = `rgba(0,0,0,${0.15 * fog})`
        ctx.fillRect(x, drawStart, 1, drawEnd - drawStart)
      }
    }
  }

  // 敌人精灵（按距离远到近排序）
  const sprites = enemies.filter(e => e.alive).map(e => ({ ...e, dist: (e.x - p.x) ** 2 + (e.y - p.y) ** 2 }))
  sprites.sort((a, b) => b.dist - a.dist)
  for (const e of sprites) {
    const spriteX = e.x - p.x, spriteY = e.y - p.y
    const invDet = 1.0 / (p.planeX * p.dirY - p.dirX * p.planeY)
    const transformX = invDet * (p.dirY * spriteX - p.dirX * spriteY)
    const transformY = invDet * (-p.planeY * spriteX + p.planeX * spriteY)
    if (transformY <= 0) continue
    const spriteScreenX = Math.floor((W / 2) * (1 + transformX / transformY))
    const spriteHeight = Math.abs(Math.floor(H / transformY))
    const spriteWidth = Math.abs(Math.floor(H / transformY))
    const drawStartY = Math.max(0, -spriteHeight / 2 + H / 2)
    const drawEndY = Math.min(H, spriteHeight / 2 + H / 2)
    const drawStartX = Math.max(0, -spriteWidth / 2 + spriteScreenX)
    const drawEndX = Math.min(W - 1, spriteWidth / 2 + spriteScreenX)
    const fog = Math.max(0, 1 - transformY / 14)
    for (let sx = drawStartX; sx <= drawEndX; sx++) {
      if (transformY >= zBuffer[sx]) continue
      const tx = (sx - (-spriteWidth / 2 + spriteScreenX)) / spriteWidth // 0-1
      drawEnemyStripe(e, tx, sx, drawStartY, drawEndY, spriteHeight, fog)
    }
  }

  // 敌人攻击光束
  for (const b of beams) {
    ctx.save()
    ctx.globalAlpha = b.life / 8
    // 投影光束到屏幕（简化：从敌人方向画一条线）
    const dx = b.x2 - p.x, dy = b.y2 - p.y
    const ang = Math.atan2(dy, dx) - Math.atan2(p.dirY, p.dirX)
    const screenX = W / 2 + Math.tan(ang) * (W / 2) / FOV_PLANE
    const dist = Math.hypot(dx, dy)
    const beamH = H / dist
    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 3
    ctx.shadowColor = '#22d3ee'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.moveTo(screenX, H / 2 - beamH * 0.3)
    ctx.lineTo(screenX, H / 2 + beamH * 0.3)
    ctx.stroke()
    ctx.restore()
  }

  // 拾取物精灵
  for (const pk of pickups) {
    if (pk.taken) continue
    const spriteX = pk.x - p.x, spriteY = pk.y - p.y
    const invDet = 1.0 / (p.planeX * p.dirY - p.dirX * p.planeY)
    const transformX = invDet * (p.dirY * spriteX - p.dirX * spriteY)
    const transformY = invDet * (-p.planeY * spriteX + p.planeX * spriteY)
    if (transformY <= 0) continue
    const spriteScreenX = Math.floor((W / 2) * (1 + transformX / transformY))
    const spriteHeight = Math.abs(Math.floor(H / transformY * 0.4))
    const drawStartY = Math.max(0, -spriteHeight / 2 + H / 2 + spriteHeight * 0.5)
    const drawEndY = Math.min(H, spriteHeight / 2 + H / 2 + spriteHeight * 0.5)
    const drawStartX = Math.max(0, -spriteHeight / 2 + spriteScreenX)
    const drawEndX = Math.min(W - 1, spriteHeight / 2 + spriteScreenX)
    const fog = Math.max(0, 1 - transformY / 14)
    for (let sx = drawStartX; sx <= drawEndX; sx++) {
      if (transformY >= zBuffer[sx]) continue
      const tx = (sx - (-spriteHeight / 2 + spriteScreenX)) / spriteHeight
      const ty = 0.5
      const cx = tx - 0.5, cy = ty - 0.5
      if (cx * cx + cy * cy > 0.25) continue
      ctx.fillStyle = pk.type === 'ammo' ? `rgba(251,191,36,${fog})` : `rgba(74,222,128,${fog})`
      ctx.fillRect(sx, drawStartY, 1, drawEndY - drawStartY)
    }
  }

  // 武器
  drawWeapon()

  // 受伤红屏
  if (hurtFx > 0) {
    ctx.fillStyle = `rgba(239,68,68,${hurtFx / 30})`
    ctx.fillRect(0, 0, W, H)
  }

  // 准星
  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(W / 2 - 8, H / 2); ctx.lineTo(W / 2 - 3, H / 2)
  ctx.moveTo(W / 2 + 3, H / 2); ctx.lineTo(W / 2 + 8, H / 2)
  ctx.moveTo(W / 2, H / 2 - 8); ctx.lineTo(W / 2, H / 2 - 3)
  ctx.moveTo(W / 2, H / 2 + 3); ctx.lineTo(W / 2, H / 2 + 8)
  ctx.stroke()
  ctx.restore()

  // 小地图
  drawMinimap()
}

function drawEnemyStripe(e, tx, sx, y0, y1, height, fog) {
  // tx: 0-1 横向位置，画敌人身体条纹
  const headTop = y0 + height * 0.05
  const headBot = y0 + height * 0.3
  const bodyTop = y0 + height * 0.3
  const bodyBot = y0 + height * 0.85
  const cx = tx - 0.5
  if (e.type === 'zombie') {
    // 头（圆）
    if (y0 < headBot && cx * cx < 0.06) {
      ctx.fillStyle = `rgba(80,140,80,${fog})`
      ctx.fillRect(sx, Math.max(y0, headTop), 1, Math.min(y1, headBot) - Math.max(y0, headTop))
    }
    // 身体
    if (y1 > bodyTop && y0 < bodyBot && Math.abs(cx) < 0.18) {
      ctx.fillStyle = `rgba(60,110,60,${fog})`
      ctx.fillRect(sx, Math.max(y0, bodyTop), 1, Math.min(y1, bodyBot) - Math.max(y0, bodyTop))
    }
    // 眼睛
    if (y0 < headBot && y1 > headTop && Math.abs(cx) < 0.04 && (tx < 0.35 || tx > 0.65)) {
      ctx.fillStyle = `rgba(255,0,0,${fog})`
      ctx.fillRect(sx, headTop + (headBot - headTop) * 0.4, 1, 3)
    }
  } else {
    // skeleton 头（白）
    if (y0 < headBot && cx * cx < 0.055) {
      ctx.fillStyle = `rgba(200,200,200,${fog})`
      ctx.fillRect(sx, Math.max(y0, headTop), 1, Math.min(y1, headBot) - Math.max(y0, headTop))
    }
    // 身体（灰袍）
    if (y1 > bodyTop && y0 < bodyBot && Math.abs(cx) < 0.16) {
      ctx.fillStyle = `rgba(140,140,150,${fog})`
      ctx.fillRect(sx, Math.max(y0, bodyTop), 1, Math.min(y1, bodyBot) - Math.max(y0, bodyTop))
    }
    // 眼窝（黑）
    if (y0 < headBot && y1 > headTop && Math.abs(cx) < 0.035 && (tx < 0.37 || tx > 0.63)) {
      ctx.fillStyle = `rgba(0,0,0,${fog})`
      ctx.fillRect(sx, headTop + (headBot - headTop) * 0.35, 1, 4)
    }
  }
  // 血条
  if (e.hp < e.maxHp && y0 < 0) {
    // 血条在精灵顶部
  }
}

function drawWeapon() {
  const cx = W / 2
  const gunY = H - 90
  ctx.save()
  // 枪身
  ctx.fillStyle = '#2a2a2a'
  ctx.fillRect(cx - 8, gunY + 20, 16, 50)
  ctx.fillStyle = '#3a3a3a'
  ctx.fillRect(cx - 12, gunY + 30, 24, 20)
  // 枪管
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(cx - 4, gunY, 8, 30)
  // 握把
  ctx.fillStyle = '#3d2817'
  ctx.fillRect(cx - 5, gunY + 55, 10, 35)
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fillRect(cx - 8, gunY + 20, 3, 50)
  // 枪口闪光
  if (muzzleFlash > 0) {
    ctx.save()
    ctx.globalAlpha = muzzleFlash / 5
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 20
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.moveTo(cx, gunY - 5)
    ctx.lineTo(cx - 12, gunY - 20)
    ctx.lineTo(cx - 5, gunY - 12)
    ctx.lineTo(cx, gunY - 25)
    ctx.lineTo(cx + 5, gunY - 12)
    ctx.lineTo(cx + 12, gunY - 20)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(cx, gunY - 10, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}

function drawMinimap() {
  const scale = 7
  const mw = MAP_SIZE * scale, mh = MAP_SIZE * scale
  const mx = W - mw - 10, my = 10
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  ctx.fillRect(mx - 3, my - 3, mw + 6, mh + 6)
  ctx.strokeStyle = 'rgba(239,68,68,0.5)'
  ctx.lineWidth = 1
  ctx.strokeRect(mx - 3, my - 3, mw + 6, mh + 6)
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      if (map[y][x] === 1) ctx.fillStyle = '#4a1a1a'
      else if (map[y][x] === 2) ctx.fillStyle = '#22c55e'
      else ctx.fillStyle = '#1a1a1a'
      ctx.fillRect(mx + x * scale, my + y * scale, scale, scale)
    }
  }
  // 敌人
  for (const e of enemies) {
    if (!e.alive) continue
    ctx.fillStyle = e.type === 'zombie' ? '#4ade80' : '#e2e8f0'
    ctx.fillRect(mx + e.x * scale - 2, my + e.y * scale - 2, 4, 4)
  }
  // 玩家
  ctx.fillStyle = '#ef4444'
  ctx.beginPath()
  ctx.arc(mx + player.x * scale, my + player.y * scale, 3, 0, Math.PI * 2)
  ctx.fill()
  // 朝向
  ctx.strokeStyle = '#ef4444'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(mx + player.x * scale, my + player.y * scale)
  ctx.lineTo(mx + (player.x + player.dirX * 1.5) * scale, my + (player.y + player.dirY * 1.5) * scale)
  ctx.stroke()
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

function onCanvasClick() {
  unlock()
  if (status.value === 'idle' || status.value === 'over' || status.value === 'won') { start(); return }
  if (status.value === 'running') {
    keys['mouse'] = true
    setTimeout(() => { keys['mouse'] = false }, 50)
    if (canvasRef.value && canvasRef.value.requestPointerLock && !pointerLocked) {
      canvasRef.value.requestPointerLock()
    }
  }
}
function onMouseMove(e) {
  if (pointerLocked && status.value === 'running') {
    rotate(e.movementX * 0.003)
  }
}
function onPointerLockChange() {
  pointerLocked = document.pointerLockElement === canvasRef.value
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
  render()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('keydown', onGlobalKey)
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('pointerlockchange', onPointerLockChange)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('keydown', onGlobalKey)
  document.removeEventListener('mousemove', onMouseMove)
  document.removeEventListener('pointerlockchange', onPointerLockChange)
  if (pointerLocked && document.exitPointerLock) document.exitPointerLock()
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="射线投射 FPS"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#ef4444"
    instructions="WASD 移动 · 鼠标/← → 转向 · 点击/空格 射击 · 消灭敌人或到达绿色出口"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--life">HP <b>{{ hp }}</b></span>
      <span class="gs-chip">弹药 <b>{{ ammo }}</b></span>
      <span class="gs-chip">击杀 <b>{{ kills }}/{{ TOTAL_ENEMIES }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @click="onCanvasClick" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>消灭所有敌人，或到达 <span style="color:#22c55e">绿色出口</span> 通关。注意弹药和生命值。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 / 横移</li>
          <li>鼠标移动 或 <kbd>←</kbd><kbd>→</kbd> 转向</li>
          <li>鼠标点击 或 <kbd>空格</kbd> 射击</li>
          <li>点击画布可锁定鼠标</li>
          <li><kbd>ESC</kbd> 暂停 / 解锁鼠标</li>
        </ul>
        <h3>敌人</h3>
        <ul>
          <li><span style="color:#4ade80">僵尸</span> — 近战追击，血厚</li>
          <li><span style="color:#e2e8f0">骷髅</span> — 远程射击，保持距离</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔫</div>
          <h2 class="gs-title">射线投射 FPS</h2>
          <p class="gs-sub">Wolfenstein 风格 · DDA 射线投射</p>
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
          <h2 class="gs-title gs-title--lose">你阵亡了</h2>
          <p class="gs-score">击杀 <b>{{ kills }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">任务完成！</h2>
          <p class="gs-score">击杀 <b>{{ kills }}</b> · 剩余 HP <b>{{ hp }}</b></p>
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
