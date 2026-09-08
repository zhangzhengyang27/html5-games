<template>
  <GameShell
    title="Flappy People"
    :ratio="1.692"
    :show-restart="status !== 'idle'"
    accent="#22d3ee"
    instructions="点击画布或按空格起跳 · 穿过管道缝隙 · 空格 开始/重开"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >得分 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ best }}</b></span
      >
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onTap" />

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>点击/空格让小鸟起跳，靠重力下坠，穿过绿色管道缝隙即得分，撞到管道或地面即结束。</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐤</div>
          <h2 class="gs-title">Flappy People</h2>
          <p class="gs-sub">点击起跳，穿越管道</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">坠落了</h2>
          <p class="gs-score">
            得分 <b>{{ score }}</b>
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一遍</button>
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

const BEST_KEY = 'h5g:flappy-people-game-best'
const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle') // idle | running | over
const newRecord = ref(false)

let ctx = null
let bird = null
let pipes = []
let spawnAcc = 0
let bgOffset = 0
let lastTs = 0

const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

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

function reset() {
  bird = { x: 180, y: 220, vy: 0, r: 18, rotation: 0 }
  pipes = []
  spawnAcc = 0
  bgOffset = 0
  lastTs = 0
  score.value = 0
  newRecord.value = false
}

function start() {
  unlock()
  reset()
  status.value = 'running'
  play('start')
}

function flap() {
  if (status.value === 'idle' || status.value === 'over') {
    start()
    return
  }
  bird.vy = -5.8
  play('jump')
}

function onTap() {
  flap()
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

function spawnPipe(canvas) {
  const gap = 150
  const topHeight = 60 + Math.random() * 220
  pipes.push({
    x: canvas.width + 30,
    width: 86,
    gapTop: topHeight,
    gapBottom: topHeight + gap,
    scored: false,
  })
}

function updateGame(canvas, factor) {
  spawnAcc += factor
  if (spawnAcc >= 110) {
    spawnAcc = 0
    spawnPipe(canvas)
  }

  bird.vy += 0.28 * factor
  bird.y += bird.vy * factor
  bird.rotation = Math.max(-0.45, Math.min(1.25, bird.vy / 8))

  for (const pipe of pipes) {
    pipe.x -= 2.8 * factor
    if (!pipe.scored && pipe.x + pipe.width < bird.x) {
      pipe.scored = true
      score.value += 1
      play('score')
    }
    const insideX = bird.x + bird.r > pipe.x && bird.x - bird.r < pipe.x + pipe.width
    const hitTop = bird.y - bird.r < pipe.gapTop
    const hitBottom = bird.y + bird.r > pipe.gapBottom
    if (insideX && (hitTop || hitBottom)) return endGame()
  }
  pipes = pipes.filter((p) => p.x + p.width > -40)

  if (bird.y + bird.r >= canvas.height - 48 || bird.y - bird.r <= 0) return endGame()
}

function drawBackground(canvas) {
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height)
  sky.addColorStop(0, '#67e8f9')
  sky.addColorStop(0.5, '#a5f3fc')
  sky.addColorStop(1, '#eff6ff')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.fillStyle = '#bbf7d0'
  for (let i = 0; i < 5; i++) {
    const x = ((bgOffset + i * 190) % (canvas.width + 180)) - 180
    ctx.beginPath()
    ctx.arc(x, 84 + (i % 2) * 22, 46, 0, Math.PI * 2)
    ctx.arc(x + 34, 84 + (i % 2) * 22, 38, 0, Math.PI * 2)
    ctx.arc(x + 68, 84 + (i % 2) * 22, 44, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.fillStyle = '#84cc16'
  ctx.fillRect(0, canvas.height - 48, canvas.width, 48)
  ctx.fillStyle = '#65a30d'
  ctx.fillRect(0, canvas.height - 48, canvas.width, 10)
}

function drawPipe(pipe, canvas) {
  ctx.fillStyle = '#16a34a'
  ctx.fillRect(pipe.x, 0, pipe.width, pipe.gapTop)
  ctx.fillRect(pipe.x, pipe.gapBottom, pipe.width, canvas.height - pipe.gapBottom - 48)
  ctx.fillStyle = '#22c55e'
  ctx.fillRect(pipe.x - 6, pipe.gapTop - 18, pipe.width + 12, 18)
  ctx.fillRect(pipe.x - 6, pipe.gapBottom, pipe.width + 12, 18)
}

function drawBird() {
  ctx.save()
  ctx.translate(bird.x, bird.y)
  ctx.rotate(bird.rotation)
  ctx.fillStyle = '#ef4444'
  ctx.beginPath()
  ctx.arc(0, 0, bird.r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#111827'
  ctx.beginPath()
  ctx.arc(6, -4, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#111827'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-4, 6)
  ctx.lineTo(10, 12)
  ctx.stroke()
  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.moveTo(10, 2)
  ctx.lineTo(28, 8)
  ctx.lineTo(10, 14)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function render(time) {
  const canvas = canvasRef.value
  if (!canvas || !ctx) return
  if (status.value === 'running') {
    const delta = lastTs ? Math.min(time - lastTs, 50) : 16.67
    lastTs = time
    const factor = delta / 16.67
    bgOffset += 0.6 * factor
    updateGame(canvas, factor)
  } else {
    lastTs = 0
  }
  drawBackground(canvas)
  pipes.forEach((p) => drawPipe(p, canvas))
  drawBird()
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = 880 * dpr
  canvas.height = 520 * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  reset()
  registerTargetEvent(window, 'keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault()
      flap()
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
