<template>
  <GameShell
    title="是男人就下 100 层"
    :ratio="0.667"
    :show-restart="status !== 'idle'"
    accent="#22c55e"
    instructions="← → 或触屏底部按键左右移动 · 绿色平台安全，蓝色会碎裂、红色尖刺致命"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >层数 <b>{{ level }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" />
      <!-- 触屏虚拟按键：左右移动（仅触屏设备显示） -->
      <div class="touch-controls" aria-label="触屏操作按键">
        <button
          type="button"
          class="tc-btn"
          aria-label="向左移动"
          @pointerdown.prevent="pressKey('left', true)"
          @pointerup="pressKey('left', false)"
          @pointercancel="pressKey('left', false)"
          @pointerleave="pressKey('left', false)"
        >
          ◀
        </button>
        <button
          type="button"
          class="tc-btn"
          aria-label="向右移动"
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
        <p>
          屏幕持续上推，你要不断向下踩平台。掉出底部或被尖刺命中会失去一条命，共 3
          条。触屏用底部左右按键。
        </p>
        <h3>平台</h3>
        <ul>
          <li><b class="p p--normal">绿</b> 安全反弹</li>
          <li><b class="p p--fragile">蓝</b> 踩一次后变尖刺</li>
          <li><b class="p p--spike">红</b> 尖刺，致命</li>
        </ul>
        <h3>最高层数</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⬇️</div>
          <h2 class="gs-title">是男人就下 100 层</h2>
          <p class="gs-sub">不断下落，避开尖刺</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">
            下到了 <b>{{ level }}</b> 层
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 层` }}</p>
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

const BEST_KEY = 'h5g:special-man-down100-best'
const canvasRef = ref(null)
const lives = ref(3)
const level = ref(1)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let lastTime = 0
let keys = { left: false, right: false }
let player = null
let platforms = []
let totalSteps = 0
const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const width = 360
const height = 540
const gravity = 0.34
const moveSpeed = 3.6
const random = (min, max) => Math.random() * (max - min) + min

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
function buildPlayer() {
  return { x: width / 2 - 14, y: 120, w: 28, h: 40, vx: 0, vy: 0, hurtUntil: 0 }
}
function buildPlatform(y, forcedSafe = false) {
  const kindRoll = forcedSafe ? 0 : Math.random()
  let type = 'normal'
  if (kindRoll > 0.82) type = 'fragile'
  if (kindRoll > 0.93) type = 'spike'
  return { x: random(26, width - 106), y, w: 80, h: 14, type, used: false }
}
function resetPlatforms() {
  platforms = []
  for (let i = 0; i < 10; i++) platforms.push(buildPlatform(height - 40 - i * 58, i < 3))
}
function resetGame() {
  lives.value = 3
  level.value = 1
  totalSteps = 0
  newRecord.value = false
  player = buildPlayer()
  resetPlatforms()
  lastTime = 0
}
function start() {
  unlock()
  resetGame()
  status.value = 'running'
  play('start')
}
function endGame() {
  status.value = 'over'
  if (level.value > best.value) {
    best.value = level.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}
function loseLife() {
  lives.value -= 1
  if (lives.value <= 0) {
    endGame()
    return
  }
  player = buildPlayer()
  resetPlatforms()
}
function update(factor) {
  const now = performance.now()
  const scrollSpeed = Math.min(3.8, 1.35 + level.value * 0.03)
  player.vx = 0
  if (keys.left) player.vx = -moveSpeed
  if (keys.right) player.vx = moveSpeed
  player.x += player.vx * factor
  player.x = Math.max(8, Math.min(width - player.w - 8, player.x))
  player.vy += gravity * factor
  player.y += player.vy * factor
  let onPlatform = false
  platforms.forEach((platform) => {
    platform.y -= scrollSpeed * factor
    if (platform.y + platform.h < -20) {
      platform.x = random(26, width - 106)
      platform.y = height + random(20, 70)
      platform.type = Math.random() > 0.92 ? 'spike' : Math.random() > 0.82 ? 'fragile' : 'normal'
      platform.used = false
      totalSteps += 1
      level.value = Math.floor(totalSteps / 8) + 1
    }
    const feetX = player.x + player.w / 2
    const nextFeetY = player.y + player.h
    const prevFeetY = nextFeetY - player.vy * factor
    const overlapX = feetX >= platform.x && feetX <= platform.x + platform.w
    const landing = prevFeetY <= platform.y && nextFeetY >= platform.y - 1
    if (overlapX && landing && player.vy >= 0) {
      if (platform.type === 'spike') {
        if (now > player.hurtUntil) {
          player.hurtUntil = now + 900
          play('hit')
          loseLife()
        }
        return
      }
      player.y = platform.y - player.h
      player.vy = -scrollSpeed * 0.45
      onPlatform = true
      if (!platform.used) {
        platform.used = true
        play('move')
      }
      if (platform.type === 'fragile') platform.type = 'spike'
    }
  })
  if (!onPlatform && player.y > height + 24) {
    play('hit')
    loseLife()
  }
}
function drawPlayer() {
  const now = performance.now()
  ctx.save()
  ctx.translate(player.x, player.y)
  ctx.fillStyle = now < player.hurtUntil ? '#fb7185' : '#f8fafc'
  ctx.fillRect(4, 4, 20, 26)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(7, 0, 14, 10)
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(8, 30, 5, 10)
  ctx.fillRect(18, 30, 5, 10)
  ctx.restore()
}
function drawScene() {
  const bg = ctx.createLinearGradient(0, 0, 0, height)
  bg.addColorStop(0, '#0f172a')
  bg.addColorStop(0.5, '#1e293b')
  bg.addColorStop(1, '#111827')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = 'rgba(255,255,255,0.04)'
  for (let i = 0; i < 12; i++) ctx.fillRect(0, i * 45, width, 1)
  platforms.forEach((platform) => {
    ctx.fillStyle =
      platform.type === 'normal' ? '#22c55e' : platform.type === 'fragile' ? '#38bdf8' : '#ef4444'
    ctx.fillRect(platform.x, platform.y, platform.w, platform.h)
    if (platform.type === 'spike') {
      ctx.fillStyle = '#fff1f2'
      for (let i = 0; i < 5; i++) {
        const x = platform.x + i * 16
        ctx.beginPath()
        ctx.moveTo(x + 2, platform.y + platform.h)
        ctx.lineTo(x + 8, platform.y)
        ctx.lineTo(x + 14, platform.y + platform.h)
        ctx.closePath()
        ctx.fill()
      }
    }
  })
  drawPlayer()
}
function frame(time) {
  if (!lastTime) lastTime = time
  const delta = time - lastTime
  lastTime = time
  if (status.value === 'running' && delta < 80) update(delta / 16.67)
  drawScene()
}
const onKeyDown = (e) => {
  if (e.key === 'ArrowLeft') keys.left = true
  if (e.key === 'ArrowRight') keys.right = true
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value !== 'running') start()
  }
}
const onKeyUp = (e) => {
  if (e.key === 'ArrowLeft') keys.left = false
  if (e.key === 'ArrowRight') keys.right = false
}

// ─── 触屏：虚拟按键按下 / 抬起，与键盘 keys 状态共用 ───
function pressKey(k, down) {
  unlock()
  keys[k] = down
}
onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = width * dpr
  canvas.height = height * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  resetGame()
  registerTargetEvent(window, 'keydown', onKeyDown)
  registerTargetEvent(window, 'keyup', onKeyUp)
  startLoop(frame)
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

/* ─── 触屏虚拟按键（hover:none 才显示） ─── */
.touch-controls {
  display: none;
}

@media (hover: none) {
  .touch-controls {
    position: absolute;
    bottom: var(--space-4);
    left: 0;
    right: 0;
    z-index: 6;
    display: flex;
    justify-content: space-between;
    padding: 0 var(--space-4);
    pointer-events: none;
  }

  .tc-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 72px;
    height: 72px;
    border-radius: var(--radius-lg);
    border: 1px solid rgb(var(--color-border-glass-rgb) / 0.3);
    background: rgb(var(--color-surface-rgb) / 0.6);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: rgb(var(--color-text-rgb) / 0.92);
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    pointer-events: auto;
  }

  .tc-btn:active {
    background: rgb(34 197 94 / 0.28);
    color: #4ade80;
  }
}
.p {
  display: inline-block;
  width: 16px;
  height: 16px;
  line-height: 16px;
  border-radius: 4px;
  text-align: center;
  font-size: 10px;
  color: #05300f;
}
.p--normal {
  background: #22c55e;
}
.p--fragile {
  background: #38bdf8;
}
.p--spike {
  background: #ef4444;
  color: #fff;
}
</style>
