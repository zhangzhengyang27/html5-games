<script setup>
/**
 * 打地鼠 — Whack-A-Mole
 * 限时敲地鼠：普通地鼠 +1、黄金地鼠 +5、炸弹 -3。
 * 连续命中叠加连击倍率，随剩余时间减少地鼠出现间隔（难度递进）。
 * 借鉴 GitHub 上成熟的 vanilla 实现（随机冒头 + 计时 + combo，参考 DarshanKrishna-DK 等）。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:whack-a-mole-best'
const W = 400
const H = 400
const COLS = 4
const ROWS = 4
const CELL = W / COLS
const HOLE_R = 30
const GAME_SECONDS = 45

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const timeLeft = ref(GAME_SECONDS)
const combo = ref(0)
const status = ref('idle') // idle | running | over
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let acc = 0
let spawnAcc = 0
let moles = []
let sparks = []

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

function spawnInterval() {
  // 剩余时间越少，地鼠出现越快（1.05s → 0.55s）
  // dt 以帧为单位（1 帧 ≈ 16.67ms），故换算成帧数
  const p = timeLeft.value / GAME_SECONDS
  return (950 + (p - 0.5) * 320 + Math.random() * 200) / 16.67
}

function spawnMoles() {
  const idle = moles.filter((m) => !m.active)
  if (!idle.length) return
  const count = timeLeft.value < 15 && Math.random() < 0.35 ? 2 : 1
  for (let i = 0; i < count; i++) {
    const idx = idle[Math.floor(Math.random() * idle.length)].idx
    const r = Math.random()
    moles[idx] = {
      idx,
      active: true,
      t: 0,
      dur: (700 + Math.random() * 900) / 16.67,
      kind: r < 0.12 ? 'gold' : r < 0.22 ? 'bomb' : 'normal',
    }
  }
}

function start() {
  unlock()
  cancelAnimationFrame(raf)
  score.value = 0
  combo.value = 0
  timeLeft.value = GAME_SECONDS
  newRecord.value = false
  acc = 0
  spawnAcc = 0
  moles = Array.from({ length: COLS * ROWS }, (_, i) => ({ idx: i, active: false, t: 0, dur: 0, kind: 'normal' }))
  sparks = []
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}

function finish() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(newRecord.value ? 'win' : 'gameover')
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 100) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  // 计时
  acc += dt
  if (acc >= 60) {
    acc = 0
    timeLeft.value--
    if (timeLeft.value <= 0) {
      timeLeft.value = 0
      finish()
      return
    }
  }
  // 冒头
  spawnAcc += dt
  if (spawnAcc >= spawnInterval()) {
    spawnAcc = 0
    spawnMoles()
  }
  // 地鼠生命周期
  for (const m of moles) {
    if (m.active) {
      m.t += dt
      if (m.t >= m.dur) m.active = false
    }
  }
  // 特效
  for (const s of sparks) s.t += dt
  sparks = sparks.filter((s) => s.t < 0.4)
}

function hitAt(x, y) {
  if (status.value !== 'running') return
  const c = Math.floor(x / CELL)
  const r = Math.floor(y / CELL)
  const idx = r * COLS + c
  const m = moles[idx]
  if (!m?.active) {
    play('hit')
    return
  }
  m.active = false
  if (m.kind === 'gold') {
    score.value += 5
    combo.value++
    play('coin')
    sparks.push({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2, t: 0, color: '#fbbf24' })
  } else if (m.kind === 'bomb') {
    score.value = Math.max(score.value - 3, 0)
    combo.value = 0
    play('explode')
    sparks.push({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2, t: 0, color: '#f87171' })
  } else {
    score.value += 1 * (1 + Math.min(combo.value, 5) * 0.2)
    combo.value++
    play('pop')
    sparks.push({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2, t: 0, color: '#4cc2ff' })
  }
}

function onPointer(e) {
  unlock()
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  hitAt(x, y)
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  moles = Array.from({ length: COLS * ROWS }, (_, i) => ({ idx: i, active: false, t: 0, dur: 0, kind: 'normal' }))
  draw()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
})

watch(muted, (m) => {
  if (!m) unlock()
})

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#0b0c0d'
  ctx.fillRect(0, 0, W, H)

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = c * CELL + CELL / 2
      const y = r * CELL + CELL / 2
      // 草地底
      ctx.fillStyle = (r + c) % 2 === 0 ? '#101112' : '#0e0f10'
      ctx.fillRect(c * CELL, r * CELL, CELL, CELL)
      // 洞
      ctx.fillStyle = '#060708'
      ctx.beginPath()
      ctx.arc(x, y, HOLE_R, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.07)'
      ctx.lineWidth = 2
      ctx.stroke()
      const m = moles[r * COLS + c]
      if (m?.active) drawMole(x, y, m)
    }
  }

  // 命中特效
  for (const s of sparks) {
    const alpha = Math.max(1 - s.t / 0.4, 0)
    ctx.strokeStyle = s.color
    ctx.globalAlpha = alpha
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(s.x, s.y, 8 + s.t * 60, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

function drawMole(x, y, m) {
  const bob = Math.sin(m.t / 26) * 2 // 轻微弹动
  const cy = y - HOLE_R + bob
  const isGold = m.kind === 'gold'
  const isBomb = m.kind === 'bomb'
  const body = isGold ? '#fbbf24' : isBomb ? '#3a1114' : '#8a6a45'
  const dark = isGold ? '#b45309' : isBomb ? '#7f1d1d' : '#5d4630'

  ctx.save()
  // 身体
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.ellipse(x, cy - 4, 20, 22, 0, 0, Math.PI * 2)
  ctx.fill()
  // 头
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(x, cy - 18, 16, 0, Math.PI * 2)
  ctx.fill()
  // 耳朵
  ctx.fillStyle = dark
  ctx.beginPath()
  ctx.arc(x - 13, cy - 26, 6, 0, Math.PI * 2)
  ctx.arc(x + 13, cy - 26, 6, 0, Math.PI * 2)
  ctx.fill()
  // 眼睛
  ctx.fillStyle = isBomb ? '#fca5a5' : '#111214'
  ctx.beginPath()
  ctx.arc(x - 6, cy - 20, 3, 0, Math.PI * 2)
  ctx.arc(x + 6, cy - 20, 3, 0, Math.PI * 2)
  ctx.fill()
  // 炸弹引信
  if (isBomb) {
    ctx.strokeStyle = '#8a8f98'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x, cy - 32)
    ctx.quadraticCurveTo(x + 8, cy - 40, x + 14, cy - 34)
    ctx.stroke()
  }
  ctx.restore()
}
</script>

<template>
  <GameShell
    title="打地鼠"
    :ratio="1"
    :show-restart="status !== 'idle'"
    accent="#fbbf24"
    instructions="点击冒出的地鼠得分 · 金色 +5 · 炸弹 -3 · 连击有加成"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent"
        >得分 <b>{{ Math.floor(score) }}</b></span
      >
      <span class="gs-chip"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >剩余 <b>{{ timeLeft }}s</b></span
      >
      <span class="gs-chip gs-chip--combo" :class="{ 'is-on': combo >= 2 }"
        >连击 <b>x{{ Math.min(combo, 5) }}</b></span
      >
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>45 秒内尽可能多地敲中地鼠。金色地鼠分值最高，炸弹会扣分，小心不要点到。</p>
        <h3>计分</h3>
        <ul>
          <li>普通地鼠 +1（连击最多 ×2 加成）</li>
          <li>金色地鼠 +5</li>
          <li>炸弹 −3 并打断连击</li>
        </ul>
        <h3>节奏</h3>
        <p>越到尾声地鼠出现越快，也可能两只同时冒头。</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🐹</div>
          <h2 class="gs-title">打地鼠</h2>
          <p class="gs-sub">45 秒 · 金鼠加分 · 炸弹扣分</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">时间到！</h2>
          <p class="gs-score">
            得分 <b>{{ Math.floor(score) }}</b>
          </p>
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
  cursor: crosshair;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
</style>
