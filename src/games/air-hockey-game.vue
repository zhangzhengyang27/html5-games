<script setup>
/**
 * 空气曲棍球（Air Hockey）— vs AI，用拍子击球进对方球门。
 * 圆形碰撞物理 + 摩擦力 + 拍子速度传递，先得 7 分获胜。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:air-hockey-game-best'
const W = 400
const H = 600
const MARGIN = 18
const GOAL_W = W / 3
const PUCK_R = 11
const PADDLE_R = 20
const MAX_PUCK_SPEED = 15
const WIN_SCORE = 7

const canvasRef = ref(null)
const playerScore = ref(0)
const aiScore = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 }
let player = { x: W / 2, y: H - 80, px: W / 2, py: H - 80 }
let ai = { x: W / 2, y: 80 }
let puckTrail = []
let goalFlash = 0
let goalFlashSide = 0 // -1 top, 1 bottom

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function inGoalX(x) {
  return x > W / 2 - GOAL_W / 2 && x < W / 2 + GOAL_W / 2
}

function fullReset() {
  playerScore.value = 0
  aiScore.value = 0
  newRecord.value = false
  resetPuck()
  player = { x: W / 2, y: H - 80, px: W / 2, py: H - 80 }
  ai = { x: W / 2, y: 80 }
  puckTrail = []
  goalFlash = 0
}

function resetPuck(dir) {
  puck.x = W / 2
  puck.y = H / 2
  puck.vx = (Math.random() - 0.5) * 2
  puck.vy = (dir || (Math.random() < 0.5 ? -1 : 1)) * 3
  puckTrail = []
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

function finish(playerWon) {
  status.value = playerWon ? 'won' : 'over'
  cancelAnimationFrame(raf)
  const total = playerScore.value + aiScore.value
  if (total > best.value) {
    best.value = total
    newRecord.value = true
    writeBest(best.value)
  }
  play(playerWon ? 'win' : 'gameover')
  draw()
}

function scoreGoal(isPlayer) {
  if (isPlayer) {
    playerScore.value++
    goalFlashSide = -1
    play('score')
  } else {
    aiScore.value++
    goalFlashSide = 1
    play('hit')
  }
  goalFlash = 30
  if (playerScore.value >= WIN_SCORE) { finish(true); return }
  if (aiScore.value >= WIN_SCORE) { finish(false); return }
  resetPuck(isPlayer ? 1 : -1)
}

function collidePaddle(paddle) {
  const dx = puck.x - paddle.x
  const dy = puck.y - paddle.y
  const dist = Math.hypot(dx, dy)
  const minDist = PUCK_R + PADDLE_R
  if (dist < minDist && dist > 0.01) {
    const nx = dx / dist
    const ny = dy / dist
    // 推出
    puck.x = paddle.x + nx * minDist
    puck.y = paddle.y + ny * minDist
    // 反射
    const dot = puck.vx * nx + puck.vy * ny
    puck.vx -= 2 * dot * nx
    puck.vy -= 2 * dot * ny
    // 传递拍子速度
    const pvx = (paddle.x - paddle.px) * 0.6
    const pvy = (paddle.y - paddle.py) * 0.6
    puck.vx += pvx * nx + pvx * 0.2
    puck.vy += pvy * ny + pvy * 0.2
    // 限速
    const sp = Math.hypot(puck.vx, puck.vy)
    if (sp > MAX_PUCK_SPEED) {
      puck.vx *= MAX_PUCK_SPEED / sp
      puck.vy *= MAX_PUCK_SPEED / sp
    }
    if (sp > 1) play('block')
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

function update(dt) {
  // 记录玩家拍子前一帧位置
  player.px = player.x
  player.py = player.y

  // AI 逻辑
  const aiPrevX = ai.x, aiPrevY = ai.y
  if (puck.y < H / 2) {
    // 冰球在 AI 半场，移动拦截
    const leadX = puck.x + puck.vx * 4
    const targetX = Math.max(MARGIN + PADDLE_R, Math.min(W - MARGIN - PADDLE_R, leadX))
    const targetY = Math.max(MARGIN + PADDLE_R, Math.min(H / 2 - PADDLE_R - 5, puck.y - 28))
    const ddx = targetX - ai.x
    const ddy = targetY - ai.y
    const dd = Math.hypot(ddx, ddy)
    if (dd > 1) {
      const spd = Math.min(dd, 4.5)
      ai.x += (ddx / dd) * spd * dt
      ai.y += (ddy / dd) * spd * dt
    }
  } else {
    // 回防
    const targetX = W / 2
    const targetY = H / 4
    const ddx = targetX - ai.x
    const ddy = targetY - ai.y
    const dd = Math.hypot(ddx, ddy)
    if (dd > 1) {
      ai.x += (ddx / dd) * 2.5 * dt
      ai.y += (ddy / dd) * 2.5 * dt
    }
  }
  ai.px = aiPrevX
  ai.py = aiPrevY

  // 冰球物理
  puck.x += puck.vx * dt
  puck.y += puck.vy * dt
  // 摩擦
  const fr = Math.pow(0.995, dt)
  puck.vx *= fr
  puck.vy *= fr

  // 左右墙
  if (puck.x - PUCK_R < MARGIN) {
    puck.x = MARGIN + PUCK_R
    puck.vx = Math.abs(puck.vx)
    play('block')
  }
  if (puck.x + PUCK_R > W - MARGIN) {
    puck.x = W - MARGIN - PUCK_R
    puck.vx = -Math.abs(puck.vx)
    play('block')
  }
  // 上墙（球门区除外）
  if (puck.y - PUCK_R < MARGIN && !inGoalX(puck.x)) {
    puck.y = MARGIN + PUCK_R
    puck.vy = Math.abs(puck.vy)
    play('block')
  }
  // 下墙（球门区除外）
  if (puck.y + PUCK_R > H - MARGIN && !inGoalX(puck.x)) {
    puck.y = H - MARGIN - PUCK_R
    puck.vy = -Math.abs(puck.vy)
    play('block')
  }

  // 进球检测
  if (puck.y < -PUCK_R * 2) {
    scoreGoal(true)
    return
  }
  if (puck.y > H + PUCK_R * 2) {
    scoreGoal(false)
    return
  }

  // 拍子碰撞
  collidePaddle(player)
  collidePaddle(ai)

  // 拖尾
  puckTrail.push({ x: puck.x, y: puck.y })
  if (puckTrail.length > 10) puckTrail.shift()

  if (goalFlash > 0) goalFlash -= dt
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  // 冰面背景
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0c2d48')
  bg.addColorStop(0.5, '#0a1f33')
  bg.addColorStop(1, '#0c2d48')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 冰面纹理
  ctx.fillStyle = 'rgba(255,255,255,0.02)'
  for (let i = 0; i < 20; i++) {
    ctx.beginPath()
    ctx.arc((i * 67) % W, (i * 43) % H, 15 + (i % 3) * 10, 0, Math.PI * 2)
    ctx.fill()
  }

  // 场地边界
  ctx.strokeStyle = '#0ea5e9'
  ctx.lineWidth = 3
  ctx.shadowColor = '#0ea5e9'
  ctx.shadowBlur = 8
  roundRect(MARGIN, MARGIN, W - MARGIN * 2, H - MARGIN * 2, 12)
  ctx.stroke()
  ctx.shadowBlur = 0

  // 中线
  ctx.strokeStyle = 'rgba(14,165,233,0.4)'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  ctx.beginPath()
  ctx.moveTo(MARGIN, H / 2)
  ctx.lineTo(W - MARGIN, H / 2)
  ctx.stroke()
  ctx.setLineDash([])

  // 中圈
  ctx.strokeStyle = 'rgba(14,165,233,0.3)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(W / 2, H / 2, 45, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(W / 2, H / 2, 4, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(14,165,233,0.5)'
  ctx.fill()

  // 球门
  const gx = W / 2 - GOAL_W / 2
  // 上球门（AI 的门，玩家得分）
  ctx.fillStyle = goalFlashSide === -1 && goalFlash > 0 ? 'rgba(52,211,153,0.4)' : 'rgba(14,165,233,0.15)'
  ctx.fillRect(gx, MARGIN - 4, GOAL_W, 8)
  ctx.strokeStyle = '#0ea5e9'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(gx, MARGIN)
  ctx.lineTo(gx + GOAL_W, MARGIN)
  ctx.stroke()
  // 下球门（玩家的门，AI 得分）
  ctx.fillStyle = goalFlashSide === 1 && goalFlash > 0 ? 'rgba(248,113,113,0.4)' : 'rgba(14,165,233,0.15)'
  ctx.fillRect(gx, H - MARGIN - 4, GOAL_W, 8)
  ctx.beginPath()
  ctx.moveTo(gx, H - MARGIN)
  ctx.lineTo(gx + GOAL_W, H - MARGIN)
  ctx.stroke()

  // 球门网纹
  ctx.strokeStyle = 'rgba(14,165,233,0.2)'
  ctx.lineWidth = 1
  for (let i = 0; i < 6; i++) {
    const lx = gx + (i + 0.5) * (GOAL_W / 6)
    ctx.beginPath()
    ctx.moveTo(lx, MARGIN - 4)
    ctx.lineTo(lx, MARGIN + 4)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(lx, H - MARGIN - 4)
    ctx.lineTo(lx, H - MARGIN + 4)
    ctx.stroke()
  }

  // 冰球拖尾
  for (let i = 0; i < puckTrail.length; i++) {
    const t = puckTrail[i]
    const alpha = (i / puckTrail.length) * 0.3
    ctx.fillStyle = `rgba(255,255,255,${alpha})`
    ctx.beginPath()
    ctx.arc(t.x, t.y, PUCK_R * (i / puckTrail.length) * 0.8, 0, Math.PI * 2)
    ctx.fill()
  }

  // 冰球
  ctx.save()
  ctx.shadowColor = '#fff'
  ctx.shadowBlur = 12
  const puckGrad = ctx.createRadialGradient(puck.x - 3, puck.y - 3, 2, puck.x, puck.y, PUCK_R)
  puckGrad.addColorStop(0, '#ffffff')
  puckGrad.addColorStop(0.6, '#e2e8f0')
  puckGrad.addColorStop(1, '#94a3b8')
  ctx.fillStyle = puckGrad
  ctx.beginPath()
  ctx.arc(puck.x, puck.y, PUCK_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // AI 拍子（顶部，红色调）
  drawPaddle(ai.x, ai.y, '#f87171')

  // 玩家拍子（底部，蓝色调）
  drawPaddle(player.x, player.y, '#0ea5e9')
}

function drawPaddle(x, y, color) {
  ctx.save()
  // 外发光
  ctx.shadowColor = color
  ctx.shadowBlur = 14
  // 底座
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.arc(x, y, PADDLE_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.stroke()
  // 内圈
  ctx.shadowBlur = 6
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, PADDLE_R * 0.55, 0, Math.PI * 2)
  ctx.fill()
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.beginPath()
  ctx.arc(x - 4, y - 4, PADDLE_R * 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onPointer(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  // 限制在己方半场
  player.x = Math.max(MARGIN + PADDLE_R, Math.min(W - MARGIN - PADDLE_R, x))
  player.y = Math.max(H / 2 + PADDLE_R + 5, Math.min(H - MARGIN - PADDLE_R, y))
}

function onKeyDown(e) {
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
    title="空气曲棍球"
    :ratio="400 / 600"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#0ea5e9"
    instructions="鼠标/手指控制底部拍子 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">玩家 <b>{{ playerScore }}</b></span>
      <span class="gs-chip" style="opacity:0.5">VS</span>
      <span class="gs-chip gs-chip--life">AI <b>{{ aiScore }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">先到 <b>{{ WIN_SCORE }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
      @pointermove="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>用底部拍子将冰球打入上方球门得分，先得 {{ WIN_SCORE }} 分获胜。AI 控制上方拍子。</p>
        <h3>操作</h3>
        <ul>
          <li>鼠标 / 手指拖动控制底部拍子</li>
          <li>拍子只能在己方半场（下半区）移动</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>物理</h3>
        <ul>
          <li>冰球受摩擦力逐渐减速</li>
          <li>拍子挥动速度会传递给冰球</li>
          <li>冰球与墙壁、拍子均为弹性碰撞</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏒</div>
          <h2 class="gs-title">空气曲棍球</h2>
          <p class="gs-sub">vs AI · 先得 {{ WIN_SCORE }} 分获胜</p>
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
          <h2 class="gs-title gs-title--lose">AI 获胜</h2>
          <p class="gs-score">{{ playerScore }} : {{ aiScore }}</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高总得分 ${best}` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">你赢了！</h2>
          <p class="gs-score">{{ playerScore }} : {{ aiScore }}</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高总得分 ${best}` }}</p>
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
  cursor: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
</style>
