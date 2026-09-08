<template>
  <GameShell
    title="极速飞车"
    :ratio="1.667"
    :show-restart="status !== 'idle'"
    accent="#f97316"
    instructions="↑ 加速 · ↓ 刹车 · ← → 转向 · 触屏用底部按键 · 60 秒冲出最远距离！"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >距离 <b>{{ Math.round(distance) }}m</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ Math.round(best) }}m</b></span
      >
      <span class="gs-chip"
        >速度 <b>{{ Math.round(speedKmh) }}</b></span
      >
      <span class="gs-chip" :class="{ 'is-low': timeLeft < 10 }"
        >剩余 <b>{{ Math.ceil(timeLeft) }}s</b></span
      >
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" />
      <!-- 触屏虚拟按键：左右转向 + 长按加速（仅触屏设备显示） -->
      <div class="touch-controls" aria-label="触屏操作按键">
        <button
          type="button"
          class="tc-btn"
          aria-label="左转"
          @pointerdown.prevent="pressKey('left', true)"
          @pointerup="pressKey('left', false)"
          @pointercancel="pressKey('left', false)"
          @pointerleave="pressKey('left', false)"
        >
          ◀
        </button>
        <button
          type="button"
          class="tc-btn tc-btn--gas"
          aria-label="加速（按住）"
          @pointerdown.prevent="pressKey('up', true)"
          @pointerup="pressKey('up', false)"
          @pointercancel="pressKey('up', false)"
          @pointerleave="pressKey('up', false)"
        >
          <span class="tc-btn-gas-label">GAS</span>
        </button>
        <button
          type="button"
          class="tc-btn"
          aria-label="右转"
          @pointerdown.prevent="pressKey('right', true)"
          @pointerup="pressKey('right', false)"
          @pointercancel="pressKey('right', false)"
          @pointerleave="pressKey('right', false)"
        >
          ▶
        </button>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>60 秒限时冲刺：加速前进、过弯减速，冲出尽量远的距离刷新纪录。冲出赛道边缘会明显掉速。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>↑</kbd> 加速 · <kbd>↓</kbd> 刹车</li>
          <li><kbd>←</kbd><kbd>→</kbd> 左右转向</li>
          <li>触屏：底部 ◀ / GAS / ▶ 按键</li>
        </ul>
        <h3>最高纪录</h3>
        <p class="gs-best">{{ Math.round(best) }} m</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏎️</div>
          <h2 class="gs-title">极速飞车</h2>
          <p class="gs-sub">60 秒限时距离挑战</p>
          <button class="gs-btn" type="button" @click="start">出发</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">时间到！</h2>
          <p class="gs-score">
            本局 <b>{{ Math.round(distance) }}m</b>
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${Math.round(best)}m` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useAnimationLoop } from '@/composables/useAnimationLoop'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:racer-game-best'
const canvasRef = ref(null)
const status = ref('idle')
const distance = ref(0)
const best = ref(readBest())
const timeLeft = ref(60)
const newRecord = ref(false)
const speedKmh = ref(0)

let ctx = null
let bgCanvas = null
let bgCtx = null
let patternCanvas = null
let patternCtx = null
let lastFrame = 0
let lastTs = 0
let nextMilestone = 1000
const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const WIDTH = 750
const HEIGHT = 450

const game = {
  colors: {
    sky: '#d4f5fe',
    mountains: '#83cace',
    ground: '#8fc04c',
    groundDark: '#73b043',
    road: '#606a7c',
    roadLine: '#ffffff',
    hud: '#ffffff',
  },
  settings: {
    fps: 60,
    skySize: 120,
    ground: { size: 350, min: 4, max: 120 },
    road: { min: 76, max: 700 },
  },
  state: {
    bgpos: 0,
    offset: 0,
    startDark: true,
    curve: 0,
    currentCurve: 0,
    turn: 1,
    speed: 27,
    xpos: 0,
    section: 50,
    car: { maxSpeed: 50, friction: 0.4, acc: 0.85, deAcc: 0.5 },
    keypress: { up: false, left: false, right: false, down: false },
  },
}

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0
  } catch {
    return 0
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v))
  } catch {
    /* ignore */
  }
}

const clamp = (v, min, max) => Math.min(Math.max(v, min), max)
const norm = (v, min, max) => (v - min) / (max - min)
const lerp = (f, min, max) => (max - min) * f + min
const randomRange = (min, max) => min + Math.random() * (max - min)
const getCirclePoint = (x, y, radius, angle) => {
  const radian = (angle / 180) * Math.PI
  return { x: x + radius * Math.cos(radian), y: y + radius * Math.sin(radian) }
}
const roundedRect = (context, color, x, y, width, height, radius, turn = false, effect = 0) => {
  const skew = turn ? game.state.turn * effect : 0
  context.fillStyle = color
  context.beginPath()
  context.moveTo(x + radius, y - skew)
  context.lineTo(x + width - radius, y + skew)
  context.arcTo(x + width, y + skew, x + width, y + radius + skew, radius)
  context.lineTo(x + width, y + radius + skew)
  context.lineTo(x + width, y + height + skew - radius)
  context.arcTo(x + width, y + height + skew, x + width - radius, y + height + skew, radius)
  context.lineTo(x + width - radius, y + height + skew)
  context.lineTo(x + radius, y + height - skew)
  context.arcTo(x, y + height - skew, x, y + height - skew - radius, radius)
  context.lineTo(x, y + radius - skew)
  context.arcTo(x, y - skew, x + radius, y - skew, radius)
  context.closePath()
  context.fill()
}
const drawTig = (context, x, y, radius, angle, size) => {
  const s = getCirclePoint(x, y, radius - 4, angle)
  const e = getCirclePoint(x, y, radius - size, angle)
  context.beginPath()
  context.lineCap = 'round'
  context.moveTo(s.x, s.y)
  context.lineTo(e.x, e.y)
  context.stroke()
}
const drawPointer = (context, color, radius, cx, cy, angle) => {
  const p = getCirclePoint(cx, cy, radius - 20, angle)
  const p2 = getCirclePoint(cx, cy, 2, angle + 90)
  const p3 = getCirclePoint(cx, cy, 2, angle - 90)
  context.beginPath()
  context.strokeStyle = '#ff9166'
  context.lineCap = 'round'
  context.lineWidth = 4
  context.moveTo(p2.x, p2.y)
  context.lineTo(p.x, p.y)
  context.lineTo(p3.x, p3.y)
  context.stroke()
  context.beginPath()
  context.arc(cx, cy, 9, 0, 2 * Math.PI, false)
  context.fillStyle = color
  context.fill()
}
const drawHUD = () => {
  const radius = 50
  const tigs = [0, 90, 135, 180, 225, 270, 315]
  ctx.beginPath()
  ctx.arc(630, 340, radius, 0, 2 * Math.PI, false)
  ctx.lineWidth = 7
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'
  ctx.fill()
  ctx.strokeStyle = game.colors.hud
  ctx.stroke()
  tigs.forEach((a) => drawTig(ctx, 630, 340, radius, a, 7))
  const pointerAngle = lerp(norm(game.state.speed, 0, game.state.car.maxSpeed), 90, 360)
  drawPointer(ctx, game.colors.hud, 50, 630, 340, pointerAngle)
}
const drawMountain = (pos, height, width) => {
  bgCtx.fillStyle = game.colors.mountains
  bgCtx.strokeStyle = game.colors.mountains
  bgCtx.lineJoin = 'round'
  bgCtx.lineWidth = 20
  bgCtx.beginPath()
  bgCtx.moveTo(pos, game.settings.skySize)
  bgCtx.lineTo(pos + width / 2, game.settings.skySize - height)
  bgCtx.lineTo(pos + width, game.settings.skySize)
  bgCtx.closePath()
  bgCtx.stroke()
  bgCtx.fill()
}
const drawBg = () => {
  bgCtx.clearRect(0, 0, WIDTH, HEIGHT)
  bgCtx.fillStyle = game.colors.sky
  bgCtx.fillRect(0, 0, WIDTH, game.settings.skySize)
  drawMountain(0, 60, 200)
  drawMountain(280, 40, 200)
  drawMountain(400, 80, 200)
  drawMountain(550, 60, 200)
}
const drawGround = (context, offset, lightColor, darkColor, width) => {
  let pos = game.settings.skySize - game.settings.ground.min + offset
  let stepSize = 1
  let drawDark = game.state.startDark
  let firstRow = true
  context.fillStyle = lightColor
  context.fillRect(0, game.settings.skySize, width, game.settings.ground.size)
  context.fillStyle = darkColor
  while (pos <= HEIGHT) {
    stepSize = norm(pos, game.settings.skySize, HEIGHT) * game.settings.ground.max
    if (stepSize < game.settings.ground.min) stepSize = game.settings.ground.min
    if (drawDark) {
      if (firstRow) {
        context.fillRect(
          0,
          game.settings.skySize,
          width,
          stepSize -
            (offset > game.settings.ground.min
              ? game.settings.ground.min
              : game.settings.ground.min - offset)
        )
      } else {
        context.fillRect(
          0,
          pos < game.settings.skySize ? game.settings.skySize : pos,
          width,
          stepSize
        )
      }
    }
    firstRow = false
    pos += stepSize
    drawDark = !drawDark
  }
}
const drawRoad = (min, max, squishFactor, color) => {
  const basePos = WIDTH + game.state.xpos
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo((basePos + min) / 2 - game.state.currentCurve * 3, game.settings.skySize)
  ctx.quadraticCurveTo(
    basePos / 2 + min + game.state.currentCurve / 3 + squishFactor,
    game.settings.skySize + 52,
    (basePos + max) / 2,
    HEIGHT
  )
  ctx.lineTo((basePos - max) / 2, HEIGHT)
  ctx.quadraticCurveTo(
    basePos / 2 - min + game.state.currentCurve / 3 - squishFactor,
    game.settings.skySize + 52,
    (basePos - min) / 2 - game.state.currentCurve * 3,
    game.settings.skySize
  )
  ctx.closePath()
  ctx.fill()
}
const drawCarBody = () => {
  const startX = 299
  const startY = 311
  const lights = [10, 26, 134, 152]
  let lightsY = 0
  roundedRect(ctx, '#c2c2c2', startX + 6 + game.state.turn * 1.1, startY - 18, 146, 40, 18)
  ctx.beginPath()
  ctx.lineWidth = 12
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#ffffff'
  ctx.moveTo(startX + 30, startY)
  ctx.lineTo(startX + 46 + game.state.turn, startY - 25)
  ctx.lineTo(startX + 114 + game.state.turn, startY - 25)
  ctx.lineTo(startX + 130, startY)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.lineWidth = 12
  ctx.lineCap = 'round'
  ctx.fillStyle = '#dee0e2'
  ctx.strokeStyle = '#dee0e2'
  ctx.moveTo(startX + 2, startY + 12 + game.state.turn * 0.2)
  ctx.lineTo(startX + 159, startY + 12 + game.state.turn * 0.2)
  ctx.quadraticCurveTo(startX + 166, startY + 35, startX + 159, startY + 55 + game.state.turn * 0.2)
  ctx.lineTo(startX + 2, startY + 55 - game.state.turn * 0.2)
  ctx.quadraticCurveTo(startX - 5, startY + 32, startX + 2, startY + 12 - game.state.turn * 0.2)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.lineWidth = 12
  ctx.fillStyle = '#dee0e2'
  ctx.strokeStyle = '#dee0e2'
  ctx.moveTo(startX + 30, startY)
  ctx.lineTo(startX + 40 + game.state.turn * 0.7, startY - 15)
  ctx.lineTo(startX + 120 + game.state.turn * 0.7, startY - 15)
  ctx.lineTo(startX + 130, startY)
  ctx.fill()
  ctx.stroke()
  roundedRect(ctx, '#474747', startX - 4, startY, 169, 10, 3, true, 0.2)
  roundedRect(ctx, '#474747', startX + 40, startY + 5, 80, 10, 5, true, 0.1)
  ctx.fillStyle = '#ff9166'
  lights.forEach((xPos) => {
    ctx.beginPath()
    ctx.arc(startX + xPos, startY + 20 + lightsY, 6, 0, Math.PI * 2, true)
    ctx.closePath()
    ctx.fill()
    lightsY += game.state.turn * 0.05
  })
  roundedRect(ctx, '#ffffff', startX + 60, startY + 25, 40, 18, 3, true, 0.05)
}
const drawCar = () => {
  const carWidth = 160
  const carHeight = 50
  const carX = WIDTH / 2 - carWidth / 2
  const carY = 320
  roundedRect(
    ctx,
    'rgba(0, 0, 0, 0.35)',
    carX - 1 + game.state.turn,
    carY + carHeight - 35,
    carWidth + 10,
    carHeight,
    9
  )
  roundedRect(ctx, '#111111', carX, carY + carHeight - 30, 30, 40, 6)
  roundedRect(ctx, '#111111', carX - 22 + carWidth, carY + carHeight - 30, 30, 40, 6)
  drawCarBody()
}
function calcMovement() {
  const move = game.state.speed * 0.01
  let newCurve = 0
  if (game.state.keypress.up) game.state.speed += game.state.car.acc - game.state.speed * 0.015
  else if (game.state.speed > 0) game.state.speed -= game.state.car.friction
  if (game.state.keypress.down && game.state.speed > 0) game.state.speed -= 1
  game.state.xpos -= game.state.currentCurve * game.state.speed * 0.005
  if (game.state.speed) {
    if (game.state.keypress.left) {
      game.state.xpos +=
        (Math.abs(game.state.turn) +
          7 +
          (game.state.speed > game.state.car.maxSpeed / 4
            ? game.state.car.maxSpeed - game.state.speed / 2
            : game.state.speed)) *
        0.2
      game.state.turn -= 1
    }
    if (game.state.keypress.right) {
      game.state.xpos -=
        (Math.abs(game.state.turn) +
          7 +
          (game.state.speed > game.state.car.maxSpeed / 4
            ? game.state.car.maxSpeed - game.state.speed / 2
            : game.state.speed)) *
        0.2
      game.state.turn += 1
    }
    if (game.state.turn !== 0 && !game.state.keypress.left && !game.state.keypress.right)
      game.state.turn += game.state.turn > 0 ? -0.25 : 0.25
  }
  game.state.turn = clamp(game.state.turn, -5, 5)
  game.state.speed = clamp(game.state.speed, 0, game.state.car.maxSpeed)
  game.state.section -= game.state.speed
  if (game.state.section < 0) {
    game.state.section = randomRange(1000, 9000)
    newCurve = randomRange(-50, 50)
    if (Math.abs(game.state.curve - newCurve) < 20) newCurve = randomRange(-50, 50)
    game.state.curve = newCurve
  }
  if (
    game.state.currentCurve < game.state.curve &&
    move < Math.abs(game.state.currentCurve - game.state.curve)
  )
    game.state.currentCurve += move
  else if (
    game.state.currentCurve > game.state.curve &&
    move < Math.abs(game.state.currentCurve - game.state.curve)
  )
    game.state.currentCurve -= move
  if (Math.abs(game.state.xpos) > 550) game.state.speed *= 0.96
  game.state.xpos = clamp(game.state.xpos, -650, 650)
}
function render() {
  game.state.bgpos += game.state.currentCurve * 0.02 * (game.state.speed * 0.2)
  game.state.bgpos %= WIDTH
  ctx.clearRect(0, 0, WIDTH, HEIGHT)
  ctx.drawImage(bgCanvas, game.state.bgpos, 5, WIDTH, HEIGHT)
  ctx.drawImage(
    bgCanvas,
    game.state.bgpos > 0 ? game.state.bgpos - WIDTH : game.state.bgpos + WIDTH,
    5,
    WIDTH,
    HEIGHT
  )
  game.state.offset += game.state.speed * 0.05
  if (game.state.offset > game.settings.ground.min) {
    game.state.offset = game.settings.ground.min - game.state.offset
    game.state.startDark = !game.state.startDark
  }
  drawGround(ctx, game.state.offset, game.colors.ground, game.colors.groundDark, WIDTH)
  drawRoad(game.settings.road.min + 6, game.settings.road.max + 36, 10, game.colors.roadLine)
  patternCtx.clearRect(0, 0, WIDTH, HEIGHT)
  drawGround(patternCtx, game.state.offset, game.colors.roadLine, game.colors.road, WIDTH)
  drawRoad(game.settings.road.min, game.settings.road.max, 10, game.colors.road)
  drawRoad(3, 24, 0, ctx.createPattern(patternCanvas, 'repeat'))
  drawCar()
  drawHUD()
}
function start() {
  unlock()
  distance.value = 0
  timeLeft.value = 60
  newRecord.value = false
  nextMilestone = 1000
  game.state.speed = 0
  speedKmh.value = 0
  game.state.xpos = 0
  game.state.turn = 0
  game.state.keypress.up = false
  status.value = 'running'
  lastTs = 0
  play('start')
}
function endGame() {
  status.value = 'over'
  if (distance.value > best.value) {
    best.value = distance.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}
function loop(ts) {
  const frameDuration = 1000 / game.settings.fps
  if (!lastFrame || ts - lastFrame >= frameDuration) {
    if (status.value === 'running') {
      if (!lastTs) lastTs = ts
      const dt = Math.min((ts - lastTs) / 1000, 0.1)
      lastTs = ts
      calcMovement()
      speedKmh.value = game.state.speed * 3.6
      distance.value += game.state.speed * dt * 4
      timeLeft.value -= dt
      if (distance.value >= nextMilestone) {
        nextMilestone += 1000
        play('coin')
      }
      if (timeLeft.value <= 0) {
        timeLeft.value = 0
        endGame()
      }
    }
    render()
    lastFrame = ts
  }
}
function updateKey(event, pressed) {
  if (event.key.startsWith('Arrow')) event.preventDefault()
  if (event.key === 'ArrowLeft') game.state.keypress.left = pressed
  if (event.key === 'ArrowUp') game.state.keypress.up = pressed
  if (event.key === 'ArrowRight') game.state.keypress.right = pressed
  if (event.key === 'ArrowDown') game.state.keypress.down = pressed
  if (event.key === ' ' && pressed && status.value !== 'running') start()
}
const onKeyDown = (e) => updateKey(e, true)
const onKeyUp = (e) => updateKey(e, false)

// ─── 触屏：虚拟按键按下 / 抬起，与键盘 keypress 状态共用 ───
function pressKey(k, down) {
  unlock()
  game.state.keypress[k] = down
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = WIDTH * dpr
  canvas.height = HEIGHT * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  bgCanvas = document.createElement('canvas')
  bgCanvas.width = WIDTH * dpr
  bgCanvas.height = HEIGHT * dpr
  bgCtx = bgCanvas.getContext('2d')
  bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
  patternCanvas = document.createElement('canvas')
  patternCanvas.width = WIDTH
  patternCanvas.height = HEIGHT
  patternCtx = patternCanvas.getContext('2d')
  drawBg()
  render()
  registerTargetEvent(window, 'keydown', onKeyDown)
  registerTargetEvent(window, 'keyup', onKeyUp)
  startLoop(loop)
})
watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<style scoped>
.stage-wrap {
  position: relative;
  width: 100%;
  height: 100%;
}
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.gs-chip.is-low b {
  color: #f87171;
}

/* ─── 触屏虚拟按键（hover:none 才显示） ─── */
.touch-controls {
  display: none;
}

@media (hover: none) {
  .touch-controls {
    position: absolute;
    bottom: var(--space-3);
    left: 0;
    right: 0;
    z-index: 6;
    display: flex;
    justify-content: center;
    gap: var(--space-4);
    padding: 0 var(--space-4);
    pointer-events: none;
  }

  .tc-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 64px;
    height: 64px;
    border-radius: var(--radius-lg);
    border: 1px solid rgb(var(--color-border-glass-rgb) / 0.3);
    background: rgb(var(--color-surface-rgb) / 0.66);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: rgb(var(--color-text-rgb) / 0.92);
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    pointer-events: auto;
  }

  .tc-btn:active {
    background: rgb(var(--color-primary-rgb) / 0.24);
  }

  .tc-btn--gas {
    width: 96px;
    height: 64px;
    border-color: rgb(249 115 22 / 0.5);
    background: rgb(249 115 22 / 0.2);
    color: #fdba74;
  }

  .tc-btn--gas:active {
    background: rgb(249 115 22 / 0.38);
  }

  .tc-btn-gas-label {
    font-family: var(--font-mono);
    font-size: 0.9375rem;
    font-weight: 700;
    letter-spacing: 0.1em;
  }
}
</style>
