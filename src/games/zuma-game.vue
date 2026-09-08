<script setup>
/**
 * 祖玛（Zuma）— 青蛙炮台发射彩球到滚动链条，三消消除，阻止链条进洞。
 * 3 关不同路径，6 色珠子，炸弹/倒退特殊球，连锁消除加分。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:zuma-game-best'
const W = 480
const H = 640
const BALL_R = 13
const SPACING = BALL_R * 2 + 2
const SHOT_SPEED = 9
const SHOOTER = { x: W / 2, y: H - 36 }
const COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899']

// 3 关路径（折线点）
const LEVEL_PATHS = [
  [
    { x: 240, y: -30 }, { x: 240, y: 70 }, { x: 80, y: 70 },
    { x: 80, y: 200 }, { x: 400, y: 200 }, { x: 400, y: 330 },
    { x: 80, y: 330 }, { x: 80, y: 460 }, { x: 400, y: 460 },
    { x: 400, y: 550 }, { x: 240, y: 550 },
  ],
  [
    { x: 60, y: -30 }, { x: 60, y: 100 }, { x: 420, y: 100 },
    { x: 420, y: 200 }, { x: 120, y: 200 }, { x: 120, y: 300 },
    { x: 420, y: 300 }, { x: 420, y: 400 }, { x: 120, y: 400 },
    { x: 120, y: 500 }, { x: 420, y: 500 }, { x: 420, y: 570 },
    { x: 240, y: 570 },
  ],
  [
    { x: 240, y: -30 }, { x: 240, y: 50 }, { x: 60, y: 50 },
    { x: 60, y: 160 }, { x: 420, y: 160 }, { x: 420, y: 250 },
    { x: 100, y: 250 }, { x: 100, y: 340 }, { x: 420, y: 340 },
    { x: 420, y: 430 }, { x: 100, y: 430 }, { x: 100, y: 520 },
    { x: 380, y: 520 }, { x: 380, y: 575 }, { x: 240, y: 575 },
  ],
]
const LEVEL_SPEEDS = [0.55, 0.7, 0.85]
const LEVEL_BALLS = [22, 26, 30]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const level = ref(1)
const combo = ref(0)

let ctx = null
let raf = 0
let lastTs = 0
let currentPath = null
let pathTotal = 0
let balls = []
let shotBall = null
let currentColor = COLORS[0]
let nextColor = COLORS[1]
let mouseX = W / 2
let mouseY = H / 2
let reverseTimer = 0
let particles = []
let levelTransition = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function buildPath(waypoints) {
  const segs = []
  let total = 0
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i], b = waypoints[i + 1]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    segs.push({ a, b, len, start: total })
    total += len
  }
  return { waypoints, segs, total }
}

function posAtDist(dist) {
  if (dist <= 0) return { ...currentPath.waypoints[0] }
  if (dist >= pathTotal) return { ...currentPath.waypoints[currentPath.waypoints.length - 1] }
  for (const s of currentPath.segs) {
    if (dist <= s.start + s.len) {
      const t = (dist - s.start) / s.len
      return { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t }
    }
  }
  return { ...currentPath.waypoints[currentPath.waypoints.length - 1] }
}

function randColor() {
  return COLORS[Math.floor(Math.random() * COLORS.length)]
}

function initLevel(lv) {
  currentPath = buildPath(LEVEL_PATHS[lv - 1])
  pathTotal = currentPath.total
  balls = []
  const count = LEVEL_BALLS[lv - 1]
  // 从入口处向后排列
  let dist = -SPACING * 3
  for (let i = 0; i < count; i++) {
    const special = Math.random() < 0.06 ? (Math.random() < 0.5 ? 'bomb' : 'reverse') : null
    balls.push({ dist, color: randColor(), special })
    dist -= SPACING
  }
  // balls[0] 是最前面（离洞口最近）
  currentColor = randColor()
  nextColor = randColor()
  shotBall = null
  reverseTimer = 0
  particles = []
}

function fullReset() {
  score.value = 0
  level.value = 1
  combo.value = 0
  newRecord.value = false
  initLevel(1)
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
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(win ? 'win' : 'gameover')
  draw()
}

function addParticles(x, y, color, count = 6) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 5,
      vy: (Math.random() - 0.5) * 5,
      life: 1, size: 2 + Math.random() * 3, color,
    })
  }
}

function shoot() {
  if (shotBall || status.value !== 'running') return
  const dx = mouseX - SHOOTER.x
  const dy = mouseY - SHOOTER.y
  const dist = Math.hypot(dx, dy)
  if (dist < 10) return
  shotBall = {
    x: SHOOTER.x, y: SHOOTER.y,
    vx: (dx / dist) * SHOT_SPEED,
    vy: (dy / dist) * SHOT_SPEED,
    color: currentColor,
  }
  currentColor = nextColor
  nextColor = randColor()
  play('shoot')
}

function swapColors() {
  const tmp = currentColor
  currentColor = nextColor
  nextColor = tmp
  play('select')
}

function insertShotBall(hitIdx) {
  // 在 hitIdx 后面插入（离洞口更远）
  const newBall = { dist: balls[hitIdx].dist - SPACING, color: shotBall.color, special: null }
  balls.splice(hitIdx + 1, 0, newBall)
  // 将后面的珠子向后推以保持间距
  for (let i = hitIdx + 2; i < balls.length; i++) {
    balls[i].dist = balls[i - 1].dist - SPACING
  }
  shotBall = null
  // 检查消除
  checkMatches(hitIdx + 1)
}

function checkMatches(idx) {
  if (idx < 0 || idx >= balls.length) return
  if (balls[idx].special) return
  const color = balls[idx].color
  let left = idx, right = idx
  while (left > 0 && balls[left - 1].color === color && !balls[left - 1].special) left--
  while (right < balls.length - 1 && balls[right + 1].color === color && !balls[right + 1].special) right++
  const count = right - left + 1
  if (count >= 3) {
    let hasBomb = false, hasReverse = false
    for (let i = left; i <= right; i++) {
      const pos = posAtDist(balls[i].dist)
      addParticles(pos.x, pos.y, balls[i].color, 4)
      if (balls[i].special === 'bomb') hasBomb = true
      if (balls[i].special === 'reverse') hasReverse = true
    }
    balls.splice(left, count)
    combo.value++
    score.value += count * 10 * combo.value
    play('pop')
    if (hasBomb) triggerBomb(left)
    if (hasReverse) { reverseTimer = 240; play('select') }
    // 连锁消除
    checkMatches(left)
  } else {
    combo.value = 0
  }
}

function triggerBomb(idx) {
  if (idx >= balls.length) return
  const centerPos = posAtDist(balls[idx].dist)
  let rs = idx, re = idx
  while (rs > 0) {
    const p = posAtDist(balls[rs - 1].dist)
    if (Math.hypot(p.x - centerPos.x, p.y - centerPos.y) < 75) rs--
    else break
  }
  while (re < balls.length - 1) {
    const p = posAtDist(balls[re + 1].dist)
    if (Math.hypot(p.x - centerPos.x, p.y - centerPos.y) < 75) re++
    else break
  }
  for (let i = rs; i <= re; i++) {
    const p = posAtDist(balls[i].dist)
    addParticles(p.x, p.y, '#fbbf24', 5)
  }
  const removed = re - rs + 1
  balls.splice(rs, removed)
  score.value += removed * 15
  play('explode')
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  // 链条推进
  let speed = LEVEL_SPEEDS[level.value - 1]
  if (reverseTimer > 0) {
    speed *= -0.5
    reverseTimer -= dt
  }
  if (balls.length > 0) {
    balls[0].dist += speed * dt
    for (let i = 1; i < balls.length; i++) {
      balls[i].dist = Math.min(balls[i].dist + speed * dt, balls[i - 1].dist - SPACING)
    }
    // 检查进洞
    if (balls[0].dist >= pathTotal - 5) {
      finish(false)
      return
    }
  } else {
    // 本关清空
    if (level.value < 3) {
      levelTransition += dt
      if (levelTransition > 90) {
        level.value++
        initLevel(level.value)
        levelTransition = 0
        play('coin')
      }
    } else {
      finish(true)
      return
    }
  }

  // 发射球
  if (shotBall) {
    shotBall.x += shotBall.vx * dt
    shotBall.y += shotBall.vy * dt
    // 墙壁反弹
    if (shotBall.x < BALL_R) { shotBall.x = BALL_R; shotBall.vx *= -1 }
    if (shotBall.x > W - BALL_R) { shotBall.x = W - BALL_R; shotBall.vx *= -1 }
    if (shotBall.y < BALL_R) { shotBall.y = BALL_R; shotBall.vy *= -1 }
    // 出界
    if (shotBall.y > H + 50) { shotBall = null }
    // 碰撞链条
    if (shotBall) {
      for (let i = 0; i < balls.length; i++) {
        const pos = posAtDist(balls[i].dist)
        if (Math.hypot(shotBall.x - pos.x, shotBall.y - pos.y) < BALL_R * 2 - 2) {
          insertShotBall(i)
          break
        }
      }
    }
  }

  // 粒子
  for (const p of particles) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 0.1 * dt
    p.life -= 0.025 * dt
  }
  particles = particles.filter(p => p.life > 0)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1a0f00')
  bg.addColorStop(1, '#0d0800')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 路径
  if (currentPath) {
    ctx.strokeStyle = 'rgba(217,119,6,0.15)'
    ctx.lineWidth = BALL_R * 2 + 8
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i < currentPath.waypoints.length; i++) {
      const p = currentPath.waypoints[i]
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
    // 路径中心线
    ctx.strokeStyle = 'rgba(217,119,6,0.08)'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 6])
    ctx.stroke()
    ctx.setLineDash([])

    // 洞口
    const hole = currentPath.waypoints[currentPath.waypoints.length - 1]
    ctx.save()
    ctx.shadowColor = '#d97706'
    ctx.shadowBlur = 15
    ctx.fillStyle = '#1a0f00'
    ctx.beginPath()
    ctx.arc(hole.x, hole.y, BALL_R + 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#d97706'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }

  // 链条珠子
  for (const b of balls) {
    if (b.dist < -SPACING) continue
    const pos = posAtDist(b.dist)
    drawBall(pos.x, pos.y, b.color, b.special)
  }

  // 发射球
  if (shotBall) {
    drawBall(shotBall.x, shotBall.y, shotBall.color, null)
  }

  // 瞄准线
  if (status.value === 'running' && !shotBall) {
    const dx = mouseX - SHOOTER.x
    const dy = mouseY - SHOOTER.y
    const d = Math.hypot(dx, dy)
    if (d > 10) {
      ctx.strokeStyle = 'rgba(217,119,6,0.2)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 6])
      ctx.beginPath()
      ctx.moveTo(SHOOTER.x, SHOOTER.y)
      ctx.lineTo(SHOOTER.x + (dx / d) * 120, SHOOTER.y + (dy / d) * 120)
      ctx.stroke()
      ctx.setLineDash([])
    }
  }

  // 炮台（青蛙）
  drawShooter()

  // 下一个球预览
  ctx.save()
  ctx.shadowColor = nextColor
  ctx.shadowBlur = 6
  ctx.fillStyle = nextColor
  ctx.beginPath()
  ctx.arc(SHOOTER.x + 42, SHOOTER.y, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '9px Inter, system-ui'
  ctx.textAlign = 'center'
  ctx.fillText('NEXT', SHOOTER.x + 42, SHOOTER.y + 22)

  // 粒子
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = p.life
    ctx.fillStyle = p.color
    ctx.shadowColor = p.color
    ctx.shadowBlur = 4
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 关卡过渡
  if (levelTransition > 0 && balls.length === 0) {
    ctx.fillStyle = 'rgba(217,119,6,0.9)'
    ctx.font = '700 24px Inter, system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(`第 ${level.value + 1} 关`, W / 2, H / 2)
  }

  // 倒退效果提示
  if (reverseTimer > 0) {
    ctx.fillStyle = 'rgba(96,165,250,0.8)'
    ctx.font = '600 14px Inter, system-ui'
    ctx.textAlign = 'center'
    ctx.fillText('⏪ 链条倒退中', W / 2, 40)
  }
}

function drawBall(x, y, color, special) {
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = 8
  // 主体
  const grad = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, BALL_R)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.3, color)
  grad.addColorStop(1, shadeColor(color, -30))
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, BALL_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // 特殊球标记
  if (special === 'bomb') {
    ctx.fillStyle = '#1a1a1a'
    ctx.font = '700 12px Inter, system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('💣', x, y)
  } else if (special === 'reverse') {
    ctx.fillStyle = '#fff'
    ctx.font = '700 11px Inter, system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('⏪', x, y)
  }
}

function drawShooter() {
  const { x, y } = SHOOTER
  // 底座
  ctx.save()
  ctx.shadowColor = '#d97706'
  ctx.shadowBlur = 12
  ctx.fillStyle = '#1a1206'
  ctx.beginPath()
  ctx.arc(x, y, 24, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#d97706'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
  // 当前球
  ctx.save()
  ctx.shadowColor = currentColor
  ctx.shadowBlur = 8
  ctx.fillStyle = currentColor
  ctx.beginPath()
  ctx.arc(x, y, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.beginPath()
  ctx.arc(x - 4, y - 4, 4, 0, Math.PI * 2)
  ctx.fill()
}

function shadeColor(color, percent) {
  const num = parseInt(color.replace('#', ''), 16)
  const amt = Math.round(2.55 * percent)
  const R = Math.max(0, Math.min(255, (num >> 16) + amt))
  const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt))
  const B = Math.max(0, Math.min(255, (num & 0x0000ff) + amt))
  return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`
}

function onPointer(e) {
  unlock()
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  mouseX = ((e.clientX - rect.left) / rect.width) * W
  mouseY = ((e.clientY - rect.top) / rect.height) * H
  if (status.value === 'running' && e.type === 'pointerdown') {
    // 点击炮台附近切换颜色
    if (Math.hypot(mouseX - SHOOTER.x, mouseY - SHOOTER.y) < 28) {
      swapColors()
    } else {
      shoot()
    }
  }
}
function onPointerMove(e) {
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  mouseX = ((e.clientX - rect.left) / rect.width) * W
  mouseY = ((e.clientY - rect.top) / rect.height) * H
}

function onKeyDown(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
    return
  }
  if (status.value !== 'running') return
  if (e.key === 'Shift') swapColors()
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
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="祖玛"
    :ratio="480 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#d97706"
    instructions="鼠标瞄准点击发射 · 点击炮台切换球 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip gs-chip--combo" :class="{ 'is-on': combo >= 2 }">连击 <b>{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
      @pointermove="onPointerMove"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>发射彩球插入滚动链条，同色 ≥3 消除。阻止链条进入洞口，清空全部珠子即过关，共 3 关。</p>
        <h3>操作</h3>
        <ul>
          <li>鼠标移动瞄准，点击发射</li>
          <li>点击炮台或按 <kbd>Shift</kbd> 切换当前/下一个球</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>特殊球</h3>
        <ul>
          <li>💣 炸弹球：消除时引爆周围珠子</li>
          <li>⏪ 倒退球：消除时链条短暂倒退</li>
        </ul>
        <h3>规则</h3>
        <ul>
          <li>消除 3+ 同色珠，连锁消除加分翻倍</li>
          <li>链条进入洞口即失败</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐸</div>
          <h2 class="gs-title">祖玛</h2>
          <p class="gs-sub">彩球三消 · 3 关挑战 · 连锁加分</p>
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
          <h2 class="gs-title gs-title--lose">链条进洞！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b> · 第 <b>{{ level }}</b> 关</p>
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
  user-select: none;
  -webkit-user-select: none;
}
</style>
