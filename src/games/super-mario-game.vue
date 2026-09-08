<script setup>
/**
 * 超级马里奥 — 横版平台跳跃
 * 纯 Canvas：tile-based 关卡、AABB 瓦片碰撞、可变跳跃、敌人 AI、相机跟随、2 关。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:super-mario-game-best'
const W = 480
const H = 320
const TILE = 32
const GRAVITY = 0.55
const JUMP_V = -9.5
const MOVE_ACCEL = 0.6
const MOVE_MAX = 3.2
const FRICTION = 0.82

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const coins = ref(0)
const lives = ref(3)
const levelIdx = ref(0)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let camX = 0
let tiles = []
let tileW = 0
let tileH = 0
let player = null
let enemies = []
let coinItems = []
let flagX = 0
let keys = { left: false, right: false, jump: false }
let jumpHeld = false
let levelComplete = false
let completeTimer = 0

// ─── 关卡数据 ───
// 字符: . 空  G 地面  B 砖块  ? 问号方块(金币)  p/q 管道顶左/右  P/Q 管道身左/右  C 金币  g 板栗仔  k 乌龟  F 旗杆  S 起点
const LEVELS = [
  [
    '................................................................',
    '................................................................',
    '........?C?..............C.C.C.............?B?B?.............',
    '................................................................',
    '....BBB.....................BBB????BBB........................',
    '................................................................',
    '..............pq..........................pq..................',
    '..............PQ..........................PQ.........F........',
    'GGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGG',
    'GGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGG',
  ],
  [
    '................................................................',
    '.........C.C.C..................?B?B?B?.......................',
    '................................................................',
    '....?B?................BBBB..................C.C.C............',
    '................................................................',
    '................pq....................pq......................',
    '................PQ....................PQ......................',
    '................PQ...........BBBB.....PQ........F.............',
    'GGGGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGGGGG',
    'GGGGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGGGGGGPQGGGGGGGGGGGGGGGGGGGG',
  ],
]

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function isSolid(ch) {
  return ch === 'G' || ch === 'B' || ch === '?' || ch === 'p' || ch === 'q' || ch === 'P' || ch === 'Q'
}

function loadLevel(idx) {
  const map = LEVELS[idx]
  tileH = map.length
  tileW = map[0].length
  tiles = []
  enemies = []
  coinItems = []
  flagX = 0
  levelComplete = false
  completeTimer = 0
  let startX = 64
  let startY = H - 96

  for (let r = 0; r < tileH; r++) {
    tiles[r] = []
    for (let c = 0; c < tileW; c++) {
      const ch = map[r][c]
      tiles[r][c] = ch
      const px = c * TILE
      const py = r * TILE
      if (ch === 'C') {
        coinItems.push({ x: px + TILE / 2, y: py + TILE / 2, collected: false, bob: Math.random() * Math.PI * 2 })
        tiles[r][c] = '.'
      } else if (ch === 'g') {
        enemies.push(makeEnemy('goomba', px, py))
        tiles[r][c] = '.'
      } else if (ch === 'k') {
        enemies.push(makeEnemy('koopa', px, py))
        tiles[r][c] = '.'
      } else if (ch === 'F') {
        flagX = px + TILE / 2
      } else if (ch === 'S') {
        startX = px
        startY = py
        tiles[r][c] = '.'
      }
    }
  }

  // 额外放置敌人
  const spawnGoomba = (cx) => {
    enemies.push(makeEnemy('goomba', cx * TILE, 6 * TILE))
  }
  if (idx === 0) {
    spawnGoomba(20); spawnGoomba(30); spawnGoomba(42)
    enemies.push(makeEnemy('koopa', 35 * TILE, 6 * TILE))
  } else {
    spawnGoomba(16); spawnGoomba(28); spawnGoomba(38); spawnGoomba(48)
    enemies.push(makeEnemy('koopa', 25 * TILE, 6 * TILE))
    enemies.push(makeEnemy('koopa', 45 * TILE, 6 * TILE))
  }

  player = {
    x: startX, y: startY, w: 20, h: 28,
    vx: 0, vy: 0, onGround: false, facing: 1,
    invuln: 0, walkFrame: 0,
  }
  camX = 0
}

function makeEnemy(type, x, y) {
  if (type === 'goomba') {
    return { type, x, y: y + 4, w: 24, h: 24, vx: -0.8, vy: 0, alive: true, squished: 0, onGround: false }
  }
  return { type, x, y: y + 2, w: 22, h: 28, vx: -0.6, vy: 0, alive: true, shell: false, shellMoving: 0, squished: 0, onGround: false }
}

function fullReset() {
  score.value = 0
  coins.value = 0
  lives.value = 3
  levelIdx.value = 0
  newRecord.value = false
  loadLevel(0)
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

function tileAt(px, py) {
  const c = Math.floor(px / TILE)
  const r = Math.floor(py / TILE)
  if (r < 0 || r >= tileH || c < 0 || c >= tileW) return '.'
  return tiles[r][c]
}

function solidAt(px, py) {
  return isSolid(tileAt(px, py))
}

function hitQuestionBlock(c, r) {
  if (tiles[r][c] === '?') {
    tiles[r][c] = 'B' // 变成已使用砖块
    coins.value++
    score.value += 100
    play('coin')
  }
}

function moveEntity(ent, dt) {
  // 水平
  ent.x += ent.vx * dt
  const hw = ent.w / 2
  if (ent.vx > 0) {
    if (solidAt(ent.x + hw, ent.y + 2) || solidAt(ent.x + hw, ent.y + ent.h - 2)) {
      ent.x = Math.floor((ent.x + hw) / TILE) * TILE - hw - 0.01
      ent.vx = 0
    }
  } else if (ent.vx < 0) {
    if (solidAt(ent.x - hw, ent.y + 2) || solidAt(ent.x - hw, ent.y + ent.h - 2)) {
      ent.x = (Math.floor((ent.x - hw) / TILE) + 1) * TILE + hw + 0.01
      ent.vx = 0
    }
  }
  // 垂直
  ent.vy += GRAVITY * dt
  ent.vy = Math.min(ent.vy, 12)
  ent.y += ent.vy * dt
  ent.onGround = false
  if (ent.vy > 0) {
    if (solidAt(ent.x - hw + 2, ent.y + ent.h) || solidAt(ent.x + hw - 2, ent.y + ent.h)) {
      ent.y = Math.floor((ent.y + ent.h) / TILE) * TILE - ent.h - 0.01
      ent.vy = 0
      ent.onGround = true
    }
  } else if (ent.vy < 0) {
    const topY = ent.y
    if (solidAt(ent.x - hw + 2, topY) || solidAt(ent.x + hw - 2, topY)) {
      const r = Math.floor(topY / TILE)
      const c1 = Math.floor((ent.x - hw + 2) / TILE)
      const c2 = Math.floor((ent.x + hw - 2) / TILE)
      if (ent === player) {
        if (tiles[r] && tiles[r][c1] === '?') hitQuestionBlock(c1, r)
        if (tiles[r] && tiles[r][c2] === '?' && c2 !== c1) hitQuestionBlock(c2, r)
      }
      ent.y = (r + 1) * TILE + 0.01
      ent.vy = 0
    }
  }
}

function update(dt) {
  if (levelComplete) {
    completeTimer += dt
    if (completeTimer > 90) {
      if (levelIdx.value < LEVELS.length - 1) {
        levelIdx.value++
        loadLevel(levelIdx.value)
      } else {
        finish(true)
      }
    }
    draw()
    return
  }

  // 玩家输入
  if (keys.left) { player.vx -= MOVE_ACCEL * dt; player.facing = -1 }
  if (keys.right) { player.vx += MOVE_ACCEL * dt; player.facing = 1 }
  if (!keys.left && !keys.right) player.vx *= Math.pow(FRICTION, dt)
  player.vx = Math.max(-MOVE_MAX, Math.min(MOVE_MAX, player.vx))

  // 跳跃
  if (keys.jump && player.onGround && !jumpHeld) {
    player.vy = JUMP_V
    player.onGround = false
    play('jump')
  }
  jumpHeld = keys.jump
  // 可变跳跃：松开时截断上升速度
  if (!jumpHeld && player.vy < -4) player.vy = -4

  moveEntity(player, dt)
  if (Math.abs(player.vx) > 0.3 && player.onGround) player.walkFrame += dt * 0.3

  // 掉落死亡
  if (player.y > H + 40) {
    loseLife()
    return
  }

  // 相机
  const targetCam = player.x - W / 2 + player.w / 2
  camX += (targetCam - camX) * 0.12 * dt
  camX = Math.max(0, Math.min(tileW * TILE - W, camX))

  // 无敌帧
  if (player.invuln > 0) player.invuln -= dt

  // 金币道具
  for (const ci of coinItems) {
    if (ci.collected) continue
    ci.bob += dt * 0.1
    if (Math.abs(player.x - ci.x) < 16 && Math.abs(player.y + player.h / 2 - ci.y) < 18) {
      ci.collected = true
      coins.value++
      score.value += 100
      play('coin')
    }
  }

  // 敌人
  for (const e of enemies) {
    if (!e.alive) {
      if (e.squished > 0) e.squished -= dt
      continue
    }
    // 只更新屏幕附近的敌人
    if (e.x < camX - 80 || e.x > camX + W + 80) continue

    if (e.type === 'koopa' && e.shell) {
      if (e.shellMoving !== 0) {
        e.vx = e.shellMoving * 3.5
      } else {
        e.vx = 0
      }
    }
    moveEntity(e, dt)
    // 敌人撞墙反向（非龟壳移动时）
    if (e.vx === 0 && !(e.type === 'koopa' && e.shell && e.shellMoving !== 0)) {
      if (e.type === 'goomba') e.vx = -0.8
      else if (!e.shell) e.vx = -0.6
    }
    // 龟壳移动撞墙
    if (e.type === 'koopa' && e.shell && e.shellMoving !== 0 && e.vx === 0) {
      e.shellMoving = 0
    }

    // 与玩家碰撞
    if (player.invuln <= 0 && aabb(player, e)) {
      const playerBottom = player.y + player.h
      const enemyTop = e.y
      if (player.vy > 0 && playerBottom - e.vy * dt < enemyTop + 10) {
        // 踩头
        if (e.type === 'goomba') {
          e.alive = false
          e.squished = 30
          score.value += 100
          play('pop')
        } else {
          if (!e.shell) {
            e.shell = true
            e.shellMoving = 0
            e.h = 20
            e.y += 8
            score.value += 100
            play('pop')
          } else if (e.shellMoving === 0) {
            e.shellMoving = player.x < e.x ? 1 : -1
            play('pop')
          } else {
            e.shellMoving = 0
            play('block')
          }
        }
        player.vy = JUMP_V * 0.55
      } else {
        // 受伤
        if (e.type === 'koopa' && e.shell && e.shellMoving === 0) {
          e.shellMoving = player.x < e.x ? 1 : -1
          play('pop')
        } else {
          hurtPlayer()
        }
      }
    }
  }

  // 龟壳撞敌人
  for (const e of enemies) {
    if (!e.alive || !(e.type === 'koopa' && e.shell && e.shellMoving !== 0)) continue
    for (const other of enemies) {
      if (other === e || !other.alive) continue
      if (aabb(e, other)) {
        other.alive = false
        other.squished = 30
        score.value += 100
        play('pop')
      }
    }
  }

  // 旗杆
  if (flagX > 0 && player.x + player.w / 2 >= flagX && !levelComplete) {
    levelComplete = true
    score.value += 500
    play('score')
  }
}

function aabb(a, b) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < (a.h + b.h) / 2
}

function hurtPlayer() {
  player.invuln = 90
  player.vy = -5
  play('hit')
  loseLife()
}

function loseLife() {
  lives.value--
  if (lives.value <= 0) {
    finish(false)
  } else {
    // 重置到关卡起点
    const p = player
    p.x = 64; p.y = H - 96; p.vx = 0; p.vy = 0
    camX = 0
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // 天空渐变
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0c1a2e')
  bg.addColorStop(1, '#061018')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 远景山（视差）
  ctx.fillStyle = 'rgba(74,222,128,0.08)'
  const par = camX * 0.3
  for (let i = 0; i < 6; i++) {
    const mx = ((i * 200 - par) % (W + 200) + W + 200) % (W + 200) - 100
    ctx.beginPath()
    ctx.moveTo(mx, H - 64)
    ctx.lineTo(mx + 100, H - 160)
    ctx.lineTo(mx + 200, H - 64)
    ctx.closePath()
    ctx.fill()
  }

  ctx.save()
  ctx.translate(-camX, 0)

  // 瓦片
  const startC = Math.max(0, Math.floor(camX / TILE) - 1)
  const endC = Math.min(tileW, Math.ceil((camX + W) / TILE) + 1)
  for (let r = 0; r < tileH; r++) {
    for (let c = startC; c < endC; c++) {
      const ch = tiles[r][c]
      if (ch === '.') continue
      const x = c * TILE
      const y = r * TILE
      drawTile(ch, x, y)
    }
  }

  // 旗杆
  if (flagX > 0) {
    ctx.fillStyle = '#888'
    ctx.fillRect(flagX - 2, 32, 4, H - 96)
    ctx.save()
    ctx.shadowColor = '#f87171'
    ctx.shadowBlur = 10
    ctx.fillStyle = '#f87171'
    ctx.beginPath()
    ctx.moveTo(flagX + 2, 40)
    ctx.lineTo(flagX + 28, 52)
    ctx.lineTo(flagX + 2, 64)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // 金币道具
  for (const ci of coinItems) {
    if (ci.collected) continue
    const by = ci.y + Math.sin(ci.bob) * 3
    ctx.save()
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 8
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.arc(ci.x, by, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fde68a'
    ctx.beginPath()
    ctx.arc(ci.x, by, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 敌人
  for (const e of enemies) {
    if (!e.alive) {
      if (e.squished > 0) drawGoomba(e, true)
      continue
    }
    if (e.x < camX - 60 || e.x > camX + W + 60) continue
    if (e.type === 'goomba') drawGoomba(e, false)
    else drawKoopa(e)
  }

  // 玩家
  drawMario()

  ctx.restore()

  // 关卡完成提示
  if (levelComplete) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, H / 2 - 30, W, 60)
    ctx.fillStyle = '#4ade80'
    ctx.font = 'bold 22px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(levelIdx.value < LEVELS.length - 1 ? '关卡完成！' : '通关！', W / 2, H / 2 + 8)
  }
}

function drawTile(ch, x, y) {
  if (ch === 'G') {
    ctx.fillStyle = '#6b4423'
    ctx.fillRect(x, y, TILE, TILE)
    ctx.fillStyle = '#4ade80'
    ctx.fillRect(x, y, TILE, 6)
    ctx.fillStyle = '#8b5a2b'
    ctx.fillRect(x + 4, y + 10, 6, 6)
    ctx.fillRect(x + 20, y + 18, 6, 6)
  } else if (ch === 'B') {
    ctx.fillStyle = '#c2410c'
    ctx.fillRect(x, y, TILE, TILE)
    ctx.strokeStyle = '#7c2d12'
    ctx.lineWidth = 2
    ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2)
    ctx.beginPath()
    ctx.moveTo(x, y + 16); ctx.lineTo(x + TILE, y + 16)
    ctx.moveTo(x + 16, y); ctx.lineTo(x + 16, y + 16)
    ctx.moveTo(x + 8, y + 16); ctx.lineTo(x + 8, y + TILE)
    ctx.moveTo(x + 24, y + 16); ctx.lineTo(x + 24, y + TILE)
    ctx.stroke()
  } else if (ch === '?') {
    ctx.save()
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 8
    ctx.fillStyle = '#f59e0b'
    ctx.fillRect(x, y, TILE, TILE)
    ctx.restore()
    ctx.strokeStyle = '#92400e'
    ctx.lineWidth = 2
    ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 18px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('?', x + TILE / 2, y + TILE / 2 + 6)
  } else if (ch === 'p' || ch === 'q') {
    ctx.fillStyle = '#16a34a'
    ctx.fillRect(x, y, TILE, TILE)
    ctx.fillStyle = '#22c55e'
    ctx.fillRect(x + 2, y + 2, TILE - 4, 6)
    ctx.fillStyle = '#15803d'
    ctx.fillRect(x + (ch === 'p' ? 0 : TILE - 4), y, 4, TILE)
  } else if (ch === 'P' || ch === 'Q') {
    ctx.fillStyle = '#16a34a'
    ctx.fillRect(x, y, TILE, TILE)
    ctx.fillStyle = '#15803d'
    ctx.fillRect(x + (ch === 'P' ? 0 : TILE - 4), y, 4, TILE)
  }
}

function drawMario() {
  const p = player
  if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) return
  const x = p.x - p.w / 2
  const y = p.y
  ctx.save()
  if (p.facing === -1) {
    ctx.translate(p.x + p.w / 2, 0)
    ctx.scale(-1, 1)
    ctx.translate(-p.x - p.w / 2, 0)
  }
  // 帽子
  ctx.fillStyle = '#dc2626'
  ctx.fillRect(x + 2, y, 16, 5)
  ctx.fillRect(x, y + 3, 20, 4)
  // 脸
  ctx.fillStyle = '#fcd9b6'
  ctx.fillRect(x + 3, y + 7, 14, 7)
  // 眼睛
  ctx.fillStyle = '#000'
  ctx.fillRect(x + 12, y + 8, 2, 3)
  // 胡子
  ctx.fillStyle = '#7c2d12'
  ctx.fillRect(x + 8, y + 12, 8, 2)
  // 身体（蓝衣）
  ctx.fillStyle = '#2563eb'
  ctx.fillRect(x + 1, y + 14, 18, 8)
  // 背带
  ctx.fillStyle = '#dc2626'
  ctx.fillRect(x + 4, y + 14, 3, 8)
  ctx.fillRect(x + 13, y + 14, 3, 8)
  // 扣子
  ctx.fillStyle = '#fbbf24'
  ctx.fillRect(x + 4, y + 17, 2, 2)
  ctx.fillRect(x + 14, y + 17, 2, 2)
  // 腿
  const legOff = p.onGround && Math.abs(p.vx) > 0.3 ? Math.sin(p.walkFrame) * 2 : 0
  ctx.fillStyle = '#1e40af'
  ctx.fillRect(x + 2, y + 22, 7, 6 + legOff)
  ctx.fillRect(x + 11, y + 22, 7, 6 - legOff)
  // 鞋
  ctx.fillStyle = '#7c2d12'
  ctx.fillRect(x + 1, y + 26 + legOff, 8, 2)
  ctx.fillRect(x + 11, y + 26 - legOff, 8, 2)
  ctx.restore()
}

function drawGoomba(e, squished) {
  const x = e.x - e.w / 2
  const y = e.y
  if (squished) {
    ctx.fillStyle = '#78350f'
    ctx.fillRect(x, y + e.h - 6, e.w, 6)
    return
  }
  // 蘑菇头
  ctx.fillStyle = '#92400e'
  ctx.beginPath()
  ctx.ellipse(e.x, y + 10, 12, 10, 0, 0, Math.PI * 2)
  ctx.fill()
  // 身体
  ctx.fillStyle = '#78350f'
  ctx.fillRect(x + 2, y + 14, e.w - 4, 8)
  // 眼睛
  ctx.fillStyle = '#fff'
  ctx.fillRect(x + 5, y + 6, 4, 5)
  ctx.fillRect(x + 15, y + 6, 4, 5)
  ctx.fillStyle = '#000'
  ctx.fillRect(x + 7, y + 7, 2, 3)
  ctx.fillRect(x + 16, y + 7, 2, 3)
  // 脚
  ctx.fillStyle = '#451a03'
  ctx.fillRect(x, y + 20, 8, 4)
  ctx.fillRect(x + e.w - 8, y + 20, 8, 4)
}

function drawKoopa(e) {
  const x = e.x - e.w / 2
  const y = e.y
  if (e.shell) {
    // 龟壳
    ctx.save()
    ctx.shadowColor = '#22c55e'
    ctx.shadowBlur = 6
    ctx.fillStyle = '#16a34a'
    ctx.beginPath()
    ctx.ellipse(e.x, y + e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = '#15803d'
    ctx.beginPath()
    ctx.ellipse(e.x, y + e.h / 2, e.w / 3, e.h / 3, 0, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  // 头
  ctx.fillStyle = '#fcd9b6'
  ctx.beginPath()
  ctx.arc(e.x + (e.vx < 0 ? -4 : 4), y + 5, 6, 0, Math.PI * 2)
  ctx.fill()
  // 眼睛
  ctx.fillStyle = '#000'
  ctx.fillRect(e.x + (e.vx < 0 ? -6 : 2), y + 3, 2, 2)
  // 壳
  ctx.fillStyle = '#16a34a'
  ctx.fillRect(x + 2, y + 8, e.w - 4, 14)
  ctx.fillStyle = '#15803d'
  ctx.fillRect(x + 5, y + 11, e.w - 10, 8)
  // 脚
  ctx.fillStyle = '#fcd9b6'
  ctx.fillRect(x + 3, y + 22, 6, 4)
  ctx.fillRect(x + e.w - 9, y + 22, 6, 4)
}

function onKey(down, e) {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = down
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = down
  if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
    keys.jump = down
    if (down) e.preventDefault()
  }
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
  loadLevel(0)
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
    title="超级马里奥"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#f87171"
    instructions="← → / A D 移动 · 空格 / ↑ / W 跳跃（按住跳更高）· Enter 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">金币 <b>{{ coins }}</b></span>
      <span class="gs-chip">关卡 <b>{{ levelIdx + 1 }}/2</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>横版闯关，收集金币、踩扁敌人，到达旗杆完成关卡。共 2 关，3 条命。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> 或 <kbd>A</kbd><kbd>D</kbd> 移动</li>
          <li><kbd>空格</kbd>/<kbd>↑</kbd>/<kbd>W</kbd> 跳跃，按住跳更高</li>
          <li>顶 <b>?</b> 方块出金币，踩板栗仔/乌龟消灭</li>
          <li>乌龟踩后变龟壳，可踢出去撞其他敌人</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🍄</div>
          <h2 class="gs-title">超级马里奥</h2>
          <p class="gs-sub">横版平台跳跃 · 2 关挑战</p>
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
  touch-action: none;
}
</style>
