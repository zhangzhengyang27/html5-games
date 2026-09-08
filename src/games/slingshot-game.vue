<script setup>
/**
 * 弹弓小鸟 — Angry Birds 风格
 * 拖拽弹弓发射小鸟，物理撞击破坏结构消灭小猪，3 关三星评价。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:slingshot-game-best'
const W = 640
const H = 480
const GRAVITY = 0.4
const GROUND_Y = 420
const SLING_X = 110
const SLING_Y = 370
const MAX_PULL = 90
const POWER = 0.18

// 关卡定义
const LEVELS = [
  {
    birds: [{ type: 'red' }, { type: 'red' }, { type: 'red' }],
    blocks: [
      { x: 420, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 500, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 410, y: 360, w: 120, h: 20, mat: 'wood', hp: 2 },
    ],
    pigs: [{ x: 470, y: 340, r: 16 }],
  },
  {
    birds: [{ type: 'red' }, { type: 'yellow' }, { type: 'red' }, { type: 'blue' }],
    blocks: [
      { x: 380, y: 380, w: 20, h: 60, mat: 'ice', hp: 1 },
      { x: 440, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 500, y: 380, w: 20, h: 60, mat: 'ice', hp: 1 },
      { x: 370, y: 360, w: 80, h: 20, mat: 'wood', hp: 2 },
      { x: 490, y: 360, w: 80, h: 20, mat: 'wood', hp: 2 },
      { x: 430, y: 300, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 420, y: 280, w: 60, h: 20, mat: 'ice', hp: 1 },
    ],
    pigs: [
      { x: 410, y: 340, r: 14 },
      { x: 530, y: 340, r: 14 },
      { x: 450, y: 260, r: 14 },
    ],
  },
  {
    birds: [{ type: 'red' }, { type: 'yellow' }, { type: 'blue' }, { type: 'red' }, { type: 'yellow' }],
    blocks: [
      { x: 350, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 410, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 470, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 530, y: 380, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 340, y: 360, w: 220, h: 20, mat: 'ice', hp: 1 },
      { x: 380, y: 300, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 500, y: 300, w: 20, h: 60, mat: 'wood', hp: 2 },
      { x: 370, y: 280, w: 160, h: 20, mat: 'wood', hp: 2 },
      { x: 440, y: 220, w: 20, h: 60, mat: 'ice', hp: 1 },
      { x: 430, y: 200, w: 60, h: 20, mat: 'wood', hp: 2 },
    ],
    pigs: [
      { x: 370, y: 340, r: 14 },
      { x: 450, y: 340, r: 14 },
      { x: 530, y: 340, r: 14 },
      { x: 410, y: 260, r: 14 },
      { x: 470, y: 260, r: 14 },
      { x: 460, y: 180, r: 14 },
    ],
  },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const level = ref(1)
const status = ref('idle')
const newRecord = ref(false)
const stars = ref(0)
const levelComplete = ref(false)

let ctx = null
let raf = 0
let lastTs = 0

let birds = [] // 待发射队列
let flyingBirds = [] // 飞行中的鸟
let blocks = []
let pigs = []
let particles = []
let currentBird = null // 弹弓上的鸟
let isDragging = false
let dragPos = { x: SLING_X, y: SLING_Y }
let birdIndex = 0
let waitingTimer = 0 // 等待结算
let levelScore = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function loadLevel(lv) {
  const def = LEVELS[lv - 1]
  birds = def.birds.map(b => ({ ...b }))
  blocks = def.blocks.map(b => ({ ...b, vx: 0, vy: 0, alive: true }))
  pigs = def.pigs.map(p => ({ ...p, vx: 0, vy: 0, alive: true, hp: 1 }))
  flyingBirds = []
  particles = []
  birdIndex = 0
  currentBird = null
  isDragging = false
  waitingTimer = 0
  levelScore = 0
  levelComplete.value = false
  loadNextBird()
}

function loadNextBird() {
  if (birdIndex < birds.length) {
    const b = birds[birdIndex]
    currentBird = {
      type: b.type,
      x: SLING_X,
      y: SLING_Y,
      vx: 0, vy: 0,
      r: 14,
      launched: false,
      used: false, // 特殊能力是否已用
    }
  } else {
    currentBird = null
  }
}

function fullReset() {
  score.value = 0
  level.value = 1
  newRecord.value = false
  stars.value = 0
  loadLevel(1)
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

function nextLevel() {
  if (level.value >= LEVELS.length) {
    finish(true)
    return
  }
  level.value++
  loadLevel(level.value)
  play('coin')
}

/* ─── 发射 ─── */
function launchBird() {
  if (!currentBird) return
  const dx = SLING_X - dragPos.x
  const dy = SLING_Y - dragPos.y
  const dist = Math.hypot(dx, dy)
  if (dist < 10) return // 拉力太小不发射

  currentBird.vx = dx * POWER
  currentBird.vy = dy * POWER
  currentBird.launched = true
  flyingBirds.push(currentBird)
  birdIndex++
  currentBird = null
  isDragging = false
  play('shoot')
}

/* ─── 特殊能力 ─── */
function useSpecial(bird) {
  if (bird.used) return
  bird.used = true
  if (bird.type === 'blue') {
    // 分裂成3只
    const angles = [-0.3, 0, 0.3]
    const speed = Math.hypot(bird.vx, bird.vy)
    const baseAngle = Math.atan2(bird.vy, bird.vx)
    for (const a of angles) {
      flyingBirds.push({
        type: 'blue',
        x: bird.x, y: bird.y,
        vx: Math.cos(baseAngle + a) * speed,
        vy: Math.sin(baseAngle + a) * speed,
        r: 10,
        launched: true,
        used: true,
      })
    }
    // 移除原鸟
    const idx = flyingBirds.indexOf(bird)
    if (idx >= 0) flyingBirds.splice(idx, 1)
    play('pop')
  } else if (bird.type === 'yellow') {
    // 加速冲刺
    const speed = Math.hypot(bird.vx, bird.vy)
    if (speed > 0) {
      bird.vx *= 2.2
      bird.vy *= 2.2
    }
    play('shoot')
  }
}

/* ─── 碰撞检测 ─── */
function circleRectCollide(cx, cy, cr, rx, ry, rw, rh) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw))
  const closestY = Math.max(ry, Math.min(cy, ry + rh))
  const dx = cx - closestX
  const dy = cy - closestY
  return dx * dx + dy * dy < cr * cr
}

/* ─── 更新 ─── */
function update(dt) {
  // 飞行中的鸟
  for (let i = flyingBirds.length - 1; i >= 0; i--) {
    const b = flyingBirds[i]
    b.vy += GRAVITY * dt
    b.x += b.vx * dt
    b.y += b.vy * dt

    // 地面
    if (b.y + b.r > GROUND_Y) {
      b.y = GROUND_Y - b.r
      b.vy *= -0.4
      b.vx *= 0.7
      if (Math.abs(b.vy) < 1) b.vy = 0
    }

    // 出界
    if (b.x < -50 || b.x > W + 50 || b.y > H + 50) {
      flyingBirds.splice(i, 1)
      continue
    }

    // 与方块碰撞
    for (const block of blocks) {
      if (!block.alive) continue
      if (circleRectCollide(b.x, b.y, b.r, block.x, block.y, block.w, block.h)) {
        const speed = Math.hypot(b.vx, b.vy)
        // 反射
        const cx = block.x + block.w / 2
        const cy = block.y + block.h / 2
        const dx = b.x - cx
        const dy = b.y - cy
        if (Math.abs(dx / block.w) > Math.abs(dy / block.h)) {
          b.vx = -b.vx * 0.5
          b.x += dx > 0 ? 3 : -3
        } else {
          b.vy = -b.vy * 0.5
          b.y += dy > 0 ? 3 : -3
        }
        // 方块受伤
        block.hp -= speed > 8 ? 2 : 1
        if (block.hp <= 0) {
          block.alive = false
          levelScore += 50
          spawnBreakParticles(block)
          play('block')
        } else {
          play('hit')
        }
      }
    }

    // 与猪碰撞
    for (const pig of pigs) {
      if (!pig.alive) continue
      const dist = Math.hypot(b.x - pig.x, b.y - pig.y)
      if (dist < b.r + pig.r) {
        const speed = Math.hypot(b.vx, b.vy)
        if (speed > 3) {
          pig.alive = false
          levelScore += 500
          score.value += 500
          spawnPigParticles(pig)
          play('pop')
          // 反弹
          const angle = Math.atan2(b.y - pig.y, b.x - pig.x)
          b.vx = Math.cos(angle) * speed * 0.3
          b.vy = Math.sin(angle) * speed * 0.3
        }
      }
    }
  }

  // 方块物理（简单：被摧毁的上方方块下落）
  for (const block of blocks) {
    if (!block.alive) continue
    // 检查下方是否有支撑
    let supported = block.y + block.h >= GROUND_Y - 1
    if (!supported) {
      for (const other of blocks) {
        if (other === block || !other.alive) continue
        if (
          block.x < other.x + other.w &&
          block.x + block.w > other.x &&
          Math.abs((block.y + block.h) - other.y) < 5
        ) {
          supported = true
          break
        }
      }
    }
    if (!supported) {
      block.vy += GRAVITY * dt
      block.y += block.vy * dt
      if (block.y + block.h > GROUND_Y) {
        block.y = GROUND_Y - block.h
        block.vy = 0
      }
    }
  }

  // 猪的物理
  for (const pig of pigs) {
    if (!pig.alive) continue
    // 检查支撑
    let supported = pig.y + pig.r >= GROUND_Y - 1
    if (!supported) {
      for (const block of blocks) {
        if (!block.alive) continue
        if (
          pig.x > block.x && pig.x < block.x + block.w &&
          Math.abs((pig.y + pig.r) - block.y) < 5
        ) {
          supported = true
          break
        }
      }
    }
    if (!supported) {
      pig.vy += GRAVITY * dt
      pig.y += pig.vy * dt
      if (pig.y + pig.r > GROUND_Y) {
        pig.y = GROUND_Y - pig.r
        pig.vy = 0
      }
    }
  }

  // 粒子
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.vy += GRAVITY * 0.5 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
    if (p.life <= 0) particles.splice(i, 1)
  }

  // 检查关卡完成
  const alivePigs = pigs.filter(p => p.alive).length
  if (alivePigs === 0 && !levelComplete.value) {
    levelComplete.value = true
    // 剩余鸟加分
    const remaining = birds.length - birdIndex + (currentBird ? 1 : 0)
    const bonus = remaining * 1000
    score.value += bonus
    levelScore += bonus
    // 星级
    if (remaining >= 2) stars.value = 3
    else if (remaining >= 1) stars.value = 2
    else stars.value = 1
    score.value += levelScore
    waitingTimer = 90
    play('win')
  }

  if (levelComplete.value) {
    waitingTimer -= dt
    if (waitingTimer <= 0) {
      if (level.value >= LEVELS.length) {
        finish(true)
      } else {
        nextLevel()
      }
    }
    return
  }

  // 检查是否所有鸟都用完且没有飞行中的鸟
  if (!currentBird && flyingBirds.length === 0 && birdIndex >= birds.length) {
    waitingTimer -= dt
    if (waitingTimer <= 0) {
      if (alivePigs > 0) {
        // 失败：重试本关
        score.value -= levelScore
        if (score.value < 0) score.value = 0
        loadLevel(level.value)
        play('error')
      }
    }
  } else {
    waitingTimer = 60
  }
}

function spawnBreakParticles(block) {
  const color = block.mat === 'ice' ? '#93c5fd' : '#92400e'
  for (let i = 0; i < 8; i++) {
    particles.push({
      x: block.x + block.w / 2,
      y: block.y + block.h / 2,
      vx: (Math.random() - 0.5) * 6,
      vy: -Math.random() * 5,
      r: 3 + Math.random() * 4,
      color,
      life: 30,
    })
  }
}

function spawnPigParticles(pig) {
  for (let i = 0; i < 12; i++) {
    particles.push({
      x: pig.x, y: pig.y,
      vx: (Math.random() - 0.5) * 7,
      vy: -Math.random() * 6,
      r: 3 + Math.random() * 4,
      color: '#22c55e',
      life: 35,
    })
  }
}

/* ─── 轨迹预测 ─── */
function predictTrajectory() {
  if (!isDragging || !currentBird) return []
  const dx = SLING_X - dragPos.x
  const dy = SLING_Y - dragPos.y
  let vx = dx * POWER
  let vy = dy * POWER
  let x = SLING_X
  let y = SLING_Y
  const points = []
  for (let i = 0; i < 40; i++) {
    vy += GRAVITY
    x += vx
    y += vy
    if (y > GROUND_Y || x > W || x < 0) break
    if (i % 3 === 0) points.push({ x, y })
  }
  return points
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

  // 天空渐变
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#0c1929')
  sky.addColorStop(0.7, '#0b1020')
  sky.addColorStop(1, '#05070f')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)

  // 地面
  ctx.fillStyle = '#166534'
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y)
  ctx.fillStyle = '#15803d'
  ctx.fillRect(0, GROUND_Y, W, 6)

  drawSlingshot()
  drawBlocks()
  drawPigs()
  drawBirds()
  drawParticles()
  drawTrajectory()

  // 关卡完成提示
  if (levelComplete.value) {
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, 0, W, H)
    ctx.textAlign = 'center'
    ctx.font = 'bold 36px monospace'
    ctx.fillStyle = '#fbbf24'
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 15
    ctx.fillText(`关卡 ${level.value} 完成!`, W / 2, H / 2 - 20)
    ctx.font = '28px monospace'
    ctx.fillText('★'.repeat(stars.value) + '☆'.repeat(3 - stars.value), W / 2, H / 2 + 20)
    ctx.restore()
  }
}

function drawSlingshot() {
  // 弹弓架
  ctx.save()
  ctx.strokeStyle = '#78350f'
  ctx.lineWidth = 8
  ctx.lineCap = 'round'
  ctx.shadowColor = '#92400e'
  ctx.shadowBlur = 4
  ctx.beginPath()
  ctx.moveTo(SLING_X - 12, GROUND_Y)
  ctx.lineTo(SLING_X - 8, SLING_Y + 10)
  ctx.moveTo(SLING_X + 12, GROUND_Y)
  ctx.lineTo(SLING_X + 8, SLING_Y + 10)
  ctx.stroke()
  ctx.restore()

  // 皮筋
  if (currentBird && isDragging) {
    ctx.save()
    ctx.strokeStyle = '#44403c'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(SLING_X - 8, SLING_Y + 10)
    ctx.lineTo(dragPos.x, dragPos.y)
    ctx.moveTo(SLING_X + 8, SLING_Y + 10)
    ctx.lineTo(dragPos.x, dragPos.y)
    ctx.stroke()
    ctx.restore()
  } else if (currentBird) {
    ctx.save()
    ctx.strokeStyle = '#44403c'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(SLING_X - 8, SLING_Y + 10)
    ctx.lineTo(SLING_X, SLING_Y)
    ctx.lineTo(SLING_X + 8, SLING_Y + 10)
    ctx.stroke()
    ctx.restore()
  }
}

function drawBlocks() {
  for (const block of blocks) {
    if (!block.alive) continue
    ctx.save()
    const isIce = block.mat === 'ice'
    ctx.shadowColor = isIce ? '#93c5fd' : '#92400e'
    ctx.shadowBlur = 6
    ctx.fillStyle = isIce ? '#bfdbfe' : '#a16207'
    ctx.fillRect(block.x, block.y, block.w, block.h)
    // 高光
    ctx.fillStyle = isIce ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.15)'
    ctx.fillRect(block.x, block.y, block.w, 3)
    // 损伤
    if (block.hp === 1 && !isIce) {
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(block.x + 3, block.y + block.h / 2)
      ctx.lineTo(block.x + block.w - 3, block.y + block.h / 3)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function drawPigs() {
  for (const pig of pigs) {
    if (!pig.alive) continue
    ctx.save()
    ctx.translate(pig.x, pig.y)
    ctx.shadowColor = '#22c55e'
    ctx.shadowBlur = 10
    // 身体
    ctx.fillStyle = '#4ade80'
    ctx.beginPath()
    ctx.arc(0, 0, pig.r, 0, Math.PI * 2)
    ctx.fill()
    // 耳朵
    ctx.fillStyle = '#22c55e'
    ctx.beginPath()
    ctx.moveTo(-pig.r * 0.5, -pig.r * 0.7)
    ctx.lineTo(-pig.r * 0.3, -pig.r * 1.1)
    ctx.lineTo(-pig.r * 0.1, -pig.r * 0.7)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(pig.r * 0.1, -pig.r * 0.7)
    ctx.lineTo(pig.r * 0.3, -pig.r * 1.1)
    ctx.lineTo(pig.r * 0.5, -pig.r * 0.7)
    ctx.fill()
    // 鼻子
    ctx.fillStyle = '#16a34a'
    ctx.beginPath()
    ctx.ellipse(0, pig.r * 0.2, pig.r * 0.35, pig.r * 0.25, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#14532d'
    ctx.beginPath()
    ctx.arc(-pig.r * 0.12, pig.r * 0.2, 2, 0, Math.PI * 2)
    ctx.arc(pig.r * 0.12, pig.r * 0.2, 2, 0, Math.PI * 2)
    ctx.fill()
    // 眼睛
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(-pig.r * 0.35, -pig.r * 0.2, 4, 0, Math.PI * 2)
    ctx.arc(pig.r * 0.35, -pig.r * 0.2, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1f2937'
    ctx.beginPath()
    ctx.arc(-pig.r * 0.35, -pig.r * 0.2, 2, 0, Math.PI * 2)
    ctx.arc(pig.r * 0.35, -pig.r * 0.2, 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

function drawBirds() {
  // 弹弓上的鸟
  if (currentBird && !currentBird.launched) {
    const bx = isDragging ? dragPos.x : SLING_X
    const by = isDragging ? dragPos.y : SLING_Y
    drawBird(bx, by, currentBird)
  }
  // 飞行中的鸟
  for (const b of flyingBirds) {
    drawBird(b.x, b.y, b)
  }
}

function drawBird(x, y, bird) {
  ctx.save()
  ctx.translate(x, y)
  let color = '#ef4444'
  if (bird.type === 'blue') color = '#3b82f6'
  else if (bird.type === 'yellow') color = '#eab308'
  ctx.shadowColor = color
  ctx.shadowBlur = 10
  // 身体
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(0, 0, bird.r, 0, Math.PI * 2)
  ctx.fill()
  // 肚子
  ctx.fillStyle = 'rgba(255,255,255,0.3)'
  ctx.beginPath()
  ctx.arc(0, bird.r * 0.3, bird.r * 0.5, 0, Math.PI * 2)
  ctx.fill()
  // 眼睛
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(bird.r * 0.3, -bird.r * 0.25, bird.r * 0.3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1f2937'
  ctx.beginPath()
  ctx.arc(bird.r * 0.38, -bird.r * 0.25, bird.r * 0.15, 0, Math.PI * 2)
  ctx.fill()
  // 嘴
  ctx.fillStyle = '#f97316'
  ctx.beginPath()
  ctx.moveTo(bird.r * 0.7, 0)
  ctx.lineTo(bird.r * 1.3, bird.r * 0.15)
  ctx.lineTo(bird.r * 0.7, bird.r * 0.3)
  ctx.closePath()
  ctx.fill()
  // 顶毛
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-bird.r * 0.2, -bird.r * 0.9)
  ctx.lineTo(-bird.r * 0.4, -bird.r * 1.3)
  ctx.moveTo(0, -bird.r * 0.95)
  ctx.lineTo(0, -bird.r * 1.4)
  ctx.moveTo(bird.r * 0.2, -bird.r * 0.9)
  ctx.lineTo(bird.r * 0.4, -bird.r * 1.3)
  ctx.stroke()
  ctx.restore()
}

function drawParticles() {
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, p.life / 20)
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

function drawTrajectory() {
  const points = predictTrajectory()
  ctx.save()
  ctx.fillStyle = 'rgba(6, 182, 212, 0.6)'
  for (const p of points) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/* ─── 输入 ─── */
function getCanvasPos(e) {
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  }
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running') return
  const pos = getCanvasPos(e)
  // 点击飞行中的鸟使用特殊能力
  for (const b of flyingBirds) {
    if (Math.hypot(pos.x - b.x, pos.y - b.y) < b.r + 15) {
      useSpecial(b)
      return
    }
  }
  // 拖拽弹弓上的鸟
  if (currentBird && !currentBird.launched) {
    if (Math.hypot(pos.x - SLING_X, pos.y - SLING_Y) < 60) {
      isDragging = true
      dragPos = { x: pos.x, y: pos.y }
    }
  }
}

function onPointerMove(e) {
  if (!isDragging) return
  const pos = getCanvasPos(e)
  const dx = pos.x - SLING_X
  const dy = pos.y - SLING_Y
  const dist = Math.hypot(dx, dy)
  if (dist > MAX_PULL) {
    dragPos = {
      x: SLING_X + (dx / dist) * MAX_PULL,
      y: SLING_Y + (dy / dist) * MAX_PULL,
    }
  } else {
    dragPos = pos
  }
}

function onPointerUp() {
  if (isDragging) {
    launchBird()
    loadNextBird()
  }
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
  loadLevel(1)
  draw()
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onGlobalKey)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="弹弓小鸟"
    :ratio="640 / 480"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#06b6d4"
    instructions="拖拽弹弓发射小鸟 · 点击飞行中的鸟触发特殊能力 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip">小鸟 <b>{{ Math.max(0, birds.length - birdIndex) }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>拖拽弹弓发射小鸟，撞击木块/冰块结构消灭所有绿色小猪。剩余小鸟越多，星级越高（最高 3 星）。</p>
        <h3>小鸟类型</h3>
        <ul>
          <li><span style="color:#ef4444">●</span> 红鸟：基础撞击</li>
          <li><span style="color:#3b82f6">●</span> 蓝鸟：飞行中点击分裂成 3 只</li>
          <li><span style="color:#eab308">●</span> 黄鸟：飞行中点击加速冲刺</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>鼠标按住小鸟向后拖拽，松开发射</li>
          <li>点击飞行中的特殊鸟触发能力</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐦</div>
          <h2 class="gs-title">弹弓小鸟</h2>
          <p class="gs-sub">Angry Birds 风格 · 3 关挑战</p>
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
