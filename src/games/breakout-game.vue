<script setup>
/**
 * 打砖块 — 经典 Breakout
 * 纯 Canvas + requestAnimationFrame：挡板键盘/鼠标控制、逐块碰撞、计分、生命、关卡与暂停。
 * 套用 GameShell 外壳与 useGameAudio 音效。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'
import { readHighScore, writeHighScore } from '@/utils/highScore'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:breakout-game-best'
const W = 480
const H = 320
const brickColors = ['#c0c1ff', '#a5d8ff', '#ffd6a5', '#b9fbc0', '#ffc6ff']

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readHighScore(BEST_KEY))
const lives = ref(3)
const level = ref(1)
const status = ref('idle') // idle | running | paused | over | won
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let paddle = { x: W / 2 - 40, w: 80, h: 10, y: H - 18 }
let ball = { x: W / 2, y: H - 30, r: 7, dx: 3, dy: -3, speed: 4 }
let bricks = []
let keys = { left: false, right: false }

function buildBricks() {
  bricks = []
  const cols = 8
  const rows = 4 + Math.min(level.value, 4)
  const pad = 6
  const offTop = 30
  const bw = (W - pad * (cols + 1)) / cols
  const bh = 14
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      bricks.push({
        x: pad + c * (bw + pad),
        y: offTop + r * (bh + pad),
        w: bw,
        h: bh,
        alive: true,
        color: brickColors[r % brickColors.length],
      })
    }
  }
}

function resetBall() {
  ball.x = W / 2
  ball.y = H - 30
  // 3 + 关卡：第 1 关 4、第 5 关 8，配合对角分量实际约 5.7 ~ 11.3 px/帧，保证可反应速度
  ball.speed = 3 + level.value
  ball.dx = ball.speed
  ball.dy = -ball.speed
}

function fullReset() {
  score.value = 0
  lives.value = 3
  level.value = 1
  newRecord.value = false
  buildBricks()
  resetBall()
}

function start() {
  unlock()
  // 任意状态下重开都完整重置（运行/暂停中点「重新开始」也生效），并停掉可能存在的旧循环
  cancelAnimationFrame(raf)
  fullReset()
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

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeHighScore(BEST_KEY, best.value)
  }
  play(win ? 'win' : 'gameover')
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
  // 卡顿帧 dt 最大可达 3（50ms 钳制），拆成子步防止单帧位移超过砖块厚度而穿透
  const steps = Math.max(1, Math.ceil(dt))
  for (let i = 0; i < steps; i++) {
    tick(dt / steps)
    if (status.value !== 'running') return
  }
}

function tick(dt) {
  if (keys.left) paddle.x -= 7 * dt
  if (keys.right) paddle.x += 7 * dt
  paddle.x = Math.max(0, Math.min(W - paddle.w, paddle.x))

  ball.x += ball.dx * dt
  ball.y += ball.dy * dt

  if (ball.x - ball.r < 0 || ball.x + ball.r > W) {
    ball.dx *= -1
    play('block')
  }
  if (ball.y - ball.r < 0) ball.dy *= -1

  if (
    ball.dy > 0 &&
    ball.y + ball.r >= paddle.y &&
    ball.y + ball.r <= paddle.y + paddle.h + Math.abs(ball.dy) * dt &&
    ball.x >= paddle.x &&
    ball.x <= paddle.x + paddle.w
  ) {
    ball.y = paddle.y - ball.r
    ball.dy = -Math.abs(ball.dy)
    const hit = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2)
    ball.dx = hit * ball.speed
    play('block')
  }

  if (ball.y - ball.r > H) {
    lives.value--
    play('hit')
    if (lives.value <= 0) {
      finish(false)
      return
    }
    resetBall()
  }

  let aliveCount = 0
  let hitBrick = false
  for (const b of bricks) {
    if (!b.alive) continue
    aliveCount++
    // 一帧最多撞一块砖：多块同时命中会让 dy 连续翻转相互抵消，球直接穿墙
    if (hitBrick) continue
    if (
      ball.x + ball.r > b.x &&
      ball.x - ball.r < b.x + b.w &&
      ball.y + ball.r > b.y &&
      ball.y - ball.r < b.y + b.h
    ) {
      hitBrick = true
      b.alive = false
      // 按重叠更浅的轴反弹：撞砖块侧面时水平回弹，而不是错误地竖直弹回
      const overlapX = Math.min(ball.x + ball.r - b.x, b.x + b.w - (ball.x - ball.r))
      const overlapY = Math.min(ball.y + ball.r - b.y, b.y + b.h - (ball.y - ball.r))
      if (overlapX < overlapY) ball.dx = -ball.dx
      else ball.dy = -ball.dy
      score.value += 10
      play('pop')
    }
  }

  if (aliveCount === 0) {
    if (level.value >= 5) {
      finish(true)
    } else {
      level.value++
      buildBricks()
      resetBall()
      play('coin')
    }
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  for (const b of bricks) {
    if (!b.alive) continue
    ctx.save()
    ctx.shadowColor = b.color
    ctx.shadowBlur = 8
    ctx.fillStyle = b.color
    roundRect(b.x, b.y, b.w, b.h, 4)
    ctx.fill()
    ctx.restore()
  }

  ctx.save()
  ctx.shadowColor = '#c0c1ff'
  ctx.shadowBlur = 12
  ctx.fillStyle = '#c0c1ff'
  roundRect(paddle.x, paddle.y, paddle.w, paddle.h, 5)
  ctx.fill()
  ctx.restore()

  ctx.beginPath()
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2)
  ctx.fillStyle = '#fff'
  ctx.shadowColor = '#fff'
  ctx.shadowBlur = 10
  ctx.fill()
  ctx.shadowBlur = 0
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onPointer(e) {
  unlock()
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  paddle.x = Math.max(0, Math.min(W - paddle.w, x - paddle.w / 2))
}
function onKey(down, e) {
  if (e.key === 'ArrowLeft') keys.left = down
  if (e.key === 'ArrowRight') keys.right = down
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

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
  buildBricks()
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

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="打砖块"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#c0c1ff"
    instructions="← → 或鼠标 / 手指拖动挡板 · 空格 开始/暂停 · 清空砖块过关"
    @restart="start"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip"
        >得分 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip"
        >关卡 <b>{{ level }}/5</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointermove="onPointer"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>用挡板反弹小球击碎所有砖块，共 5 关，逐关加快。球掉落扣一条命，共 3 条。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd>、移动鼠标或手指拖动控制挡板</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🧱</div>
          <h2 class="gs-title">打砖块</h2>
          <p class="gs-sub">经典 Breakout · 5 关挑战</p>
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
          <p class="gs-score">
            得分 <b>{{ score }}</b>
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关胜利！</h2>
          <p class="gs-score">
            得分 <b>{{ score }}</b>
          </p>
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
  /* 触屏拖动挡板时阻止页面滚动 */
  touch-action: none;
}
</style>
