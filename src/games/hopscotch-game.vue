<script setup>
/**
 * 跳房子 — Hopscotch
 * 格子从顶部滚动下来，角色在底部等待，点击左/右半屏跳到对应格子。
 * 单格（中间）任意点击有效，双格左/右各有效，错过时机即失败。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:hopscotch-game-best'
const W = 360
const H = 640
const CELL_W = 82
const CELL_H = 52
const ROW_GAP = 82
const CHAR_Y = H - 110
const HIT_WINDOW = 34
const LANES = { left: W * 0.25, center: W / 2, right: W * 0.75 }

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const combo = ref(0)

let ctx = null
let raf = 0
let lastTs = 0
let rows = []
let speed = 1.6
let charX = LANES.center
let charJump = 0
let nextRowId = 0
let landedFlash = 0
let missFlash = 0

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

function makeRow() {
  const isDouble = Math.random() < 0.55
  const cells = []
  if (isDouble) {
    cells.push({ lane: 'left', coin: Math.random() < 0.12 })
    cells.push({ lane: 'right', coin: Math.random() < 0.12 })
  } else {
    cells.push({ lane: 'center', coin: Math.random() < 0.15 })
  }
  return {
    id: nextRowId++,
    y: -CELL_H,
    type: isDouble ? 'double' : 'single',
    cells,
    landed: false,
    passed: false,
  }
}

function fullReset() {
  score.value = 0
  combo.value = 0
  newRecord.value = false
  speed = 1.6
  charX = LANES.center
  charJump = 0
  landedFlash = 0
  missFlash = 0
  nextRowId = 0
  rows = []
  // 预生成几行
  for (let i = 0; i < 6; i++) {
    const r = makeRow()
    r.y = -CELL_H - i * ROW_GAP
    rows.push(r)
  }
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'idle') fullReset()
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

function gameOver() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  missFlash = 1
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function onPointer(e) {
  unlock()
  if (status.value === 'idle' || status.value === 'over') {
    start()
    return
  }
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const tapX = ((e.clientX - rect.left) / rect.width) * W
  const side = tapX < W / 2 ? 'left' : 'right'
  tryJump(side)
}

function tryJump(side) {
  // 找到最接近命中线的未落地行
  let target = null
  let minDist = Infinity
  for (const r of rows) {
    if (r.landed || r.passed) continue
    const d = Math.abs(r.y + CELL_H / 2 - CHAR_Y)
    if (d < minDist) {
      minDist = d
      target = r
    }
  }
  if (!target || minDist > HIT_WINDOW + 20) {
    // 没有可跳的行，算误触
    play('error')
    return
  }

  // 判断落点
  let landLane = null
  let gotCoin = false
  if (target.type === 'single') {
    landLane = 'center'
    gotCoin = target.cells[0].coin
  } else {
    // double：点击左半→左格，右半→右格
    // 空格键(center)在双格行自动选择离角色当前位置更近的格子，避免秒死
    let effectiveSide = side
    if (side === 'center') {
      const leftDist = Math.abs(charX - LANES.left)
      const rightDist = Math.abs(charX - LANES.right)
      effectiveSide = leftDist <= rightDist ? 'left' : 'right'
    }
    landLane = effectiveSide
    const cell = target.cells.find((c) => c.lane === effectiveSide)
    if (!cell) {
      gameOver()
      return
    }
    gotCoin = cell.coin
  }

  // 落地成功
  target.landed = true
  charX = LANES[landLane]
  charJump = 1
  landedFlash = 1
  combo.value++

  let gained = 1
  if (gotCoin) {
    gained += 50
    play('coin')
  } else {
    play('jump')
  }
  if (combo.value > 1 && combo.value % 5 === 0) {
    gained += 10
    play('score')
  }
  score.value += gained

  // 提速
  speed = Math.min(1.6 + score.value * 0.012, 4.5)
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
  for (const r of rows) {
    r.y += speed * dt
  }
  // 检测错过
  for (const r of rows) {
    if (!r.landed && !r.passed && r.y > CHAR_Y + HIT_WINDOW) {
      r.passed = true
      gameOver()
      return
    }
  }
  // 移除已离开屏幕的行，补充新行
  rows = rows.filter((r) => r.y < H + 100)
  while (rows.length < 7) {
    const minY = Math.min(...rows.map((r) => r.y))
    const r = makeRow()
    r.y = minY - ROW_GAP
    rows.push(r)
  }

  if (charJump > 0) charJump = Math.max(0, charJump - 0.08 * dt)
  if (landedFlash > 0) landedFlash = Math.max(0, landedFlash - 0.06 * dt)
  if (missFlash > 0) missFlash = Math.max(0, missFlash - 0.03 * dt)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1a0d12')
  bg.addColorStop(1, '#0a0508')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 命中线指示
  ctx.save()
  ctx.strokeStyle = 'rgba(251,113,133,0.25)'
  ctx.setLineDash([6, 6])
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, CHAR_Y)
  ctx.lineTo(W, CHAR_Y)
  ctx.stroke()
  ctx.restore()

  // 格子
  for (const r of rows) {
    for (const cell of r.cells) {
      const x = LANES[cell.lane] - CELL_W / 2
      const y = r.y
      drawCell(x, y, CELL_W, CELL_H, cell, r.landed)
    }
  }

  // 角色
  drawCharacter()

  // 落地闪光
  if (landedFlash > 0) {
    ctx.save()
    ctx.globalAlpha = landedFlash * 0.15
    ctx.fillStyle = '#fb7185'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  if (missFlash > 0) {
    ctx.save()
    ctx.globalAlpha = missFlash * 0.3
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
}

function drawCell(x, y, w, h, cell, landed) {
  ctx.save()
  const baseColor = cell.coin ? '#fbbf24' : '#fb7185'
  if (landed) {
    ctx.globalAlpha = 0.5
  }
  ctx.shadowColor = baseColor
  ctx.shadowBlur = 10
  const grad = ctx.createLinearGradient(x, y, x, y + h)
  grad.addColorStop(0, cell.coin ? '#fcd34d' : '#fda4af')
  grad.addColorStop(1, cell.coin ? '#f59e0b' : '#e11d48')
  ctx.fillStyle = grad
  roundRect(x, y, w, h, 10)
  ctx.fill()
  // 内边框
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.lineWidth = 1.5
  roundRect(x + 2, y + 2, w - 4, h - 4, 8)
  ctx.stroke()
  // 金币
  if (cell.coin) {
    ctx.font = '22px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🪙', x + w / 2, y + h / 2)
  }
  ctx.restore()
}

function drawCharacter() {
  const jumpOffset = charJump * 18
  const y = CHAR_Y - jumpOffset
  ctx.save()
  ctx.shadowColor = '#fb7185'
  ctx.shadowBlur = 16
  // 身体
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(charX, y - 10, 12, 0, Math.PI * 2)
  ctx.fill()
  // emoji 脸
  ctx.font = '20px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('🏃', charX, y - 10)
  // 影子
  ctx.shadowBlur = 0
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  ctx.beginPath()
  ctx.ellipse(charX, CHAR_Y + 14, 14 - jumpOffset * 0.3, 4, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else if (status.value === 'running') tryJump('center')
    else togglePause()
  }
  if (e.key === 'ArrowLeft' && status.value === 'running') tryJump('left')
  if (e.key === 'ArrowRight' && status.value === 'running') tryJump('right')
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
    title="跳房子"
    :ratio="360 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#fb7185"
    instructions="点击左/右半屏跳到对应格子 · 单格任意点击有效 · 错过时机即失败"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span v-if="combo > 1" class="gs-chip">连击 <b>x{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>格子从顶部滚动下来，在到达命中线时点击屏幕跳上格子。单格（中间）任意点击有效，双格左/右半屏对应左右格。踩空或错过时机即失败。</p>
        <h3>操作</h3>
        <ul>
          <li>点击左半屏 / <kbd>←</kbd> 跳左格</li>
          <li>点击右半屏 / <kbd>→</kbd> 跳右格</li>
          <li><kbd>空格</kbd> 开始 / 跳中间格</li>
        </ul>
        <h3>道具</h3>
        <p>🪙 金币格 +50 分 · 连续 5 次正确额外 +10</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏠</div>
          <h2 class="gs-title">跳房子</h2>
          <p class="gs-sub">Hopscotch · 看准时机跳上去</p>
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
    </template>
  </GameShell>
</template>

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: pointer;
}
</style>
