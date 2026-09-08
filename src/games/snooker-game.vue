<template>
  <GameShell
    title="花式桌球"
    :ratio="1.692"
    :show-restart="status !== 'idle'"
    accent="#10b981"
    instructions="从白球按住拖拽瞄准、松手击球 · 清空全部彩球即获胜"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >剩余 <b>{{ remaining }}</b></span
      >
      <span class="gs-chip"
        >杆数 <b>{{ shots }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最佳 <b>{{ best === Infinity ? '—' : best }}</b></span
      >
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="handleDown" />

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>
          用白球把 15 颗彩球全部打进袋。按住白球拖拽设定方向与力度，松手出杆。以最少的杆数清台。
        </p>
        <h3>操作</h3>
        <ul>
          <li>在白球上按住并拖动瞄准</li>
          <li>拖得越远力度越大，松手击球</li>
        </ul>
        <h3>最佳杆数</h3>
        <p class="gs-best">{{ best === Infinity ? '—' : best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎱</div>
          <h2 class="gs-title">花式桌球</h2>
          <p class="gs-sub">清台挑战 · 比拼杆数</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">清台！</h2>
          <p class="gs-score">
            用了 <b>{{ shots }}</b> 杆
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳 ${best} 杆` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { onMounted, ref, computed, watch, reactive } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useAnimationLoop } from '@/composables/useAnimationLoop'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:snooker-game-best'
const canvasRef = ref(null)
const shots = ref(0)
const status = ref('idle')
const newRecord = ref(false)
const best = ref(readBest())

let ctx = null
const balls = reactive([])
let aiming = false
let aimPoint = null
let collisionSoundBudget = 0
let lastTime = 0
const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const radius = 14
const pockets = [
  { x: 40, y: 40, r: 22 },
  { x: 440, y: 34, r: 20 },
  { x: 840, y: 40, r: 22 },
  { x: 40, y: 480, r: 22 },
  { x: 440, y: 486, r: 20 },
  { x: 840, y: 480, r: 22 },
]

const remaining = computed(() => balls.filter((b) => !b.isCue && b.active).length)

function readBest() {
  try {
    const v = Number(localStorage.getItem(BEST_KEY))
    return v > 0 ? v : Infinity
  } catch {
    return Infinity
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v))
  } catch {
    /* ignore */
  }
}

const getCueBall = () => balls.find((b) => b.isCue)
const allStopped = () => balls.every((b) => Math.hypot(b.vx, b.vy) < 0.08)
const createBall = (x, y, color, isCue = false) => ({
  x,
  y,
  vx: 0,
  vy: 0,
  color,
  isCue,
  active: true,
  radius,
})

function resetTable() {
  const list = [createBall(190, 260, '#f8fafc', true)]
  let row = 0
  for (let count = 5; count >= 1; count--) {
    for (let i = 0; i < count; i++) {
      list.push(
        createBall(
          600 + row * (radius * 1.9),
          260 - (count - 1) * radius + i * radius * 2,
          `hsl(${36 + row * 8 + i * 4}, 88%, 58%)`
        )
      )
    }
    row += 1
  }
  balls.splice(0, balls.length, ...list)
}
function start() {
  unlock()
  resetTable()
  shots.value = 0
  newRecord.value = false
  status.value = 'playing'
  play('start')
}
function win() {
  status.value = 'won'
  if (shots.value < best.value) {
    best.value = shots.value
    newRecord.value = true
    writeBest(shots.value)
  }
  play('win')
}

const moveBalls = (factor) => {
  balls.forEach((b) => {
    if (!b.active) return
    b.x += b.vx * factor
    b.y += b.vy * factor
    const damp = Math.pow(0.992, factor)
    b.vx *= damp
    b.vy *= damp
    if (Math.abs(b.vx) < 0.02) b.vx = 0
    if (Math.abs(b.vy) < 0.02) b.vy = 0
    if (b.x < 50 + b.radius || b.x > 830 - b.radius) {
      b.x = Math.max(50 + b.radius, Math.min(830 - b.radius, b.x))
      b.vx *= -0.95
    }
    if (b.y < 50 + b.radius || b.y > 470 - b.radius) {
      b.y = Math.max(50 + b.radius, Math.min(470 - b.radius, b.y))
      b.vy *= -0.95
    }
  })
}
const collideBalls = () => {
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i]
      const b = balls[j]
      if (!a.active || !b.active) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.hypot(dx, dy)
      if (!distance || distance >= a.radius + b.radius) continue
      const nx = dx / distance
      const ny = dy / distance
      const tx = -ny
      const ty = nx
      const dpTan1 = a.vx * tx + a.vy * ty
      const dpTan2 = b.vx * tx + b.vy * ty
      const dpNorm1 = a.vx * nx + a.vy * ny
      const dpNorm2 = b.vx * nx + b.vy * ny
      const impact = Math.abs(dpNorm2 - dpNorm1)
      a.vx = tx * dpTan1 + nx * dpNorm2
      a.vy = ty * dpTan1 + ny * dpNorm2
      b.vx = tx * dpTan2 + nx * dpNorm1
      b.vy = ty * dpTan2 + ny * dpNorm1
      const overlap = a.radius + b.radius - distance
      a.x -= nx * overlap * 0.5
      a.y -= ny * overlap * 0.5
      b.x += nx * overlap * 0.5
      b.y += ny * overlap * 0.5
      if (impact > 1.2 && collisionSoundBudget > 0) {
        collisionSoundBudget--
        play('hit')
      }
    }
  }
}
const pocketCheck = () => {
  balls.forEach((b) => {
    if (!b.active) return
    const pocket = pockets.find((p) => Math.hypot(p.x - b.x, p.y - b.y) < p.r)
    if (!pocket) return
    if (b.isCue) {
      b.x = 190
      b.y = 260
      b.vx = 0
      b.vy = 0
      play('error')
    } else {
      b.active = false
      play('coin')
    }
  })
  if (status.value === 'playing' && remaining.value === 0) win()
}
const drawTable = (canvas) => {
  ctx.fillStyle = '#4b2c14'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#0f6f4d'
  ctx.fillRect(42, 42, 796, 436)
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 2
  ctx.strokeRect(42, 42, 796, 436)
  pockets.forEach((p) => {
    ctx.fillStyle = '#020617'
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  })
}
const drawBall = (b) => {
  if (!b.active) return
  ctx.save()
  ctx.translate(b.x, b.y)
  ctx.fillStyle = b.color
  ctx.beginPath()
  ctx.arc(0, 0, b.radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.beginPath()
  ctx.arc(-4, -4, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
const drawAim = () => {
  if (!aiming || !aimPoint) return
  const cue = getCueBall()
  if (!cue) return
  ctx.save()
  const dx = cue.x - aimPoint.x
  const dy = cue.y - aimPoint.y
  const len = Math.min(140, Math.hypot(dx, dy))
  const nx = dx / (Math.hypot(dx, dy) || 1)
  const ny = dy / (Math.hypot(dx, dy) || 1)
  ctx.strokeStyle = '#f8fafc'
  ctx.setLineDash([8, 8])
  ctx.beginPath()
  ctx.moveTo(cue.x, cue.y)
  ctx.lineTo(cue.x + nx * len, cue.y + ny * len)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(866, 120, 10, 180)
  ctx.fillStyle = '#ef4444'
  ctx.fillRect(866, 300 - (len / 140) * 180, 10, (len / 140) * 180)
  ctx.restore()
}
const render = (time) => {
  const canvas = canvasRef.value
  if (!canvas || !ctx) return
  const delta = lastTime ? Math.min(time - lastTime, 100) : 16.67
  lastTime = time
  const factor = delta / 16.67
  collisionSoundBudget = 2
  drawTable(canvas)
  collideBalls()
  moveBalls(factor)
  pocketCheck()
  balls.forEach(drawBall)
  drawAim()
}
const getCanvasPoint = (event) => {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) * (880 / rect.width),
    y: (event.clientY - rect.top) * (520 / rect.height),
  }
}
const handleDown = (event) => {
  if (status.value !== 'playing' || !allStopped()) return
  const cue = getCueBall()
  if (!cue) return
  const point = getCanvasPoint(event)
  if (Math.hypot(point.x - cue.x, point.y - cue.y) > cue.radius + 24) return
  aiming = true
  aimPoint = point
}
const handleMove = (event) => {
  if (!aiming) return
  aimPoint = getCanvasPoint(event)
}
const handleUp = () => {
  if (!aiming || !aimPoint) return
  const cue = getCueBall()
  if (!cue) return
  const dx = cue.x - aimPoint.x
  const dy = cue.y - aimPoint.y
  const len = Math.min(140, Math.hypot(dx, dy))
  const scale = len / 32
  cue.vx = (dx / (len || 1)) * scale
  cue.vy = (dy / (len || 1)) * scale
  if (len > 6) {
    shots.value += 1
    play('shoot')
  }
  aiming = false
  aimPoint = null
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = 880 * dpr
  canvas.height = 520 * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  resetTable()
  registerTargetEvent(window, 'pointermove', handleMove)
  registerTargetEvent(window, 'pointerup', handleUp)
  startLoop(render)
})
watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}
</style>
