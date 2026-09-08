<template>
  <GameShell
    title="无尽跑酷"
    :ratio="1.692"
    :show-restart="status !== 'idle'"
    accent="#f59e0b"
    instructions="点击画布或按空格跳跃 · 收集金币、别掉进深渊 · 空格 开始/重开"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >金币 <b>{{ score }}</b></span
      >
      <span class="gs-chip"
        >距离 <b>{{ distance }}m</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onTap" />

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>横版无尽跑酷：跳跃跨越平台间隙、收集金币。掉入深渊扣一条命，共 3 条。</p>
        <h3>计分</h3>
        <ul>
          <li>每枚金币 +1</li>
          <li>距离越远越考验节奏</li>
        </ul>
        <h3>最高金币</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏃</div>
          <h2 class="gs-title">无尽跑酷</h2>
          <p class="gs-sub">跳跃闯关，收集金币</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">
            金币 <b>{{ score }}</b> · 距离 {{ distance }}m
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 金币` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useAnimationLoop } from '@/composables/useAnimationLoop'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:running-man-game-best'
const canvasRef = ref(null)
const score = ref(0)
const distance = ref(0)
const lives = ref(3)
const best = ref(readBest())
const status = ref('idle') // idle | running | over
const newRecord = ref(false)

let ctx = null
let lastTime = 0
const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const player = { x: 128, y: 0, w: 34, h: 76, vy: 0, onGround: false }
const speed = 4.8
const gravity = 0.46
const jumpVelocity = -10.5
const baseGroundY = 392
let platforms = []
let coins = []
let worldEndX = 0
let legPhase = 0
let distanceAcc = 0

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

function addPlatform(x, width, y) {
  platforms.push({ x, y, width, height: 22 })
  const coinCount = Math.floor(width / 70)
  for (let i = 0; i < coinCount; i++) {
    if (Math.random() < 0.7) {
      coins.push({
        x: x + 34 + i * 62,
        y: y - 42 - (Math.random() > 0.7 ? 20 : 0),
        r: 11,
        collected: false,
      })
    }
  }
}
function appendSegment() {
  const gap = 36 + Math.random() * 60
  const width = 120 + Math.random() * 120
  const elevation = Math.random()
  const y = elevation > 0.7 ? baseGroundY - 92 : elevation > 0.36 ? baseGroundY - 48 : baseGroundY
  addPlatform(worldEndX + gap, width, y)
  worldEndX += gap + width
}
function seedInitialWorld() {
  addPlatform(0, 210, baseGroundY)
  worldEndX = 210
  while (worldEndX < 1400) appendSegment()
}

function resetPlayer() {
  player.y = baseGroundY - player.h
  player.vy = 0
  player.onGround = false
}
function fullReset() {
  score.value = 0
  distance.value = 0
  distanceAcc = 0
  lives.value = 3
  newRecord.value = false
  platforms = []
  coins = []
  worldEndX = 0
  resetPlayer()
  seedInitialWorld()
}

function start() {
  unlock()
  fullReset()
  status.value = 'running'
  play('start')
}

function jump() {
  if (status.value !== 'running') return
  if (!player.onGround) return
  player.vy = jumpVelocity
  player.onGround = false
  play('jump')
}
function onTap() {
  if (status.value === 'idle' || status.value === 'over') start()
  else jump()
}

function endGame() {
  status.value = 'over'
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function updateWorld(factor) {
  platforms.forEach((p) => (p.x -= speed * factor))
  coins.forEach((c) => (c.x -= speed * factor))
  platforms = platforms.filter((p) => p.x + p.width > -120)
  coins = coins.filter((c) => c.x + c.r > -40 && !c.collected)
  while (worldEndX < distance.value * 12 + 1400) appendSegment()
}

function updatePlayer(factor) {
  player.vy += gravity * factor
  player.y += player.vy * factor
  player.onGround = false
  const bottom = player.y + player.h
  const cx = player.x + player.w / 2
  platforms.forEach((p) => {
    const withinX = cx >= p.x - 6 && cx <= p.x + p.width + 6
    const landing = bottom >= p.y && bottom - player.vy * factor <= p.y + 2
    if (withinX && landing && player.vy >= 0) {
      player.y = p.y - player.h
      player.vy = 0
      player.onGround = true
    }
  })
  coins.forEach((c) => {
    const dx = c.x - (player.x + player.w / 2)
    const dy = c.y - (player.y + player.h / 2)
    if (Math.hypot(dx, dy) < c.r + 20 && !c.collected) {
      c.collected = true
      score.value += 1
      play('coin')
    }
  })
  if (player.y > 560) {
    lives.value -= 1
    play('hit')
    if (lives.value <= 0) {
      endGame()
      return
    }
    resetPlayer()
    platforms = []
    coins = []
    worldEndX = 0
    seedInitialWorld()
  }
}

function drawBackground(canvas) {
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height)
  sky.addColorStop(0, '#80c9ff')
  sky.addColorStop(0.55, '#d9f4ff')
  sky.addColorStop(1, '#fefce8')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)'
  for (let i = 0; i < 6; i++) {
    const offset = ((distance.value * 0.4 + i * 180) % (canvas.width + 180)) - 180
    ctx.beginPath()
    ctx.moveTo(offset, 360)
    ctx.lineTo(offset + 110, 230)
    ctx.lineTo(offset + 220, 360)
    ctx.closePath()
    ctx.fill()
  }
}
function drawPlatform(p) {
  ctx.fillStyle = p.y === baseGroundY ? '#475569' : '#334155'
  ctx.fillRect(p.x, p.y, p.width, p.height)
  ctx.fillStyle = '#cbd5e1'
  ctx.fillRect(p.x, p.y, p.width, 6)
}
function drawCoin(c) {
  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.fillStyle = '#facc15'
  ctx.beginPath()
  ctx.arc(0, 0, c.r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#92400e'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = 'rgba(146, 64, 14, 0.8)'
  ctx.fillRect(-2, -8, 4, 16)
  ctx.restore()
}
function drawPlayer() {
  legPhase += player.onGround ? 0.2 : 0.08
  const hipX = player.x + player.w / 2
  const hipY = player.y + 40
  const swing = Math.sin(legPhase) * (player.onGround ? 12 : 4)
  ctx.save()
  ctx.translate(player.x, player.y)
  ctx.fillStyle = '#111827'
  ctx.beginPath()
  ctx.arc(player.w / 2, 14, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(player.w / 2, 28)
  ctx.lineTo(player.w / 2, 58)
  ctx.moveTo(player.w / 2, 36)
  ctx.lineTo(8, 48)
  ctx.moveTo(player.w / 2, 36)
  ctx.lineTo(player.w - 8, 46)
  ctx.moveTo(player.w / 2, 58)
  ctx.lineTo(player.w / 2 - 10 - swing * 0.3, player.h)
  ctx.moveTo(player.w / 2, 58)
  ctx.lineTo(player.w / 2 + 10 + swing * 0.3, player.h - 4)
  ctx.stroke()
  ctx.fillStyle = '#ef4444'
  ctx.fillRect(10, 28, 16, 20)
  ctx.restore()
  ctx.fillStyle = 'rgba(15, 23, 42, 0.18)'
  ctx.beginPath()
  ctx.ellipse(hipX, hipY + 38, 24, 8, 0, 0, Math.PI * 2)
  ctx.fill()
}

function render(time) {
  const canvas = canvasRef.value
  if (!canvas || !ctx) return
  if (status.value === 'running') {
    if (!lastTime) lastTime = time
    const delta = time - lastTime
    lastTime = time
    if (delta < 100) {
      const factor = delta / 16.67
      distanceAcc += speed * 0.2 * factor
      distance.value = Math.floor(distanceAcc)
      updateWorld(factor)
      updatePlayer(factor)
    }
  } else {
    lastTime = 0
  }
  drawBackground(canvas)
  platforms.forEach(drawPlatform)
  coins.forEach(drawCoin)
  drawPlayer()
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = 880 * dpr
  canvas.height = 520 * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  fullReset()
  registerTargetEvent(window, 'keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault()
      onTap()
    }
  })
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
  cursor: pointer;
  touch-action: none;
}
</style>
