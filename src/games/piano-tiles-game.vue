<script setup>
/**
 * 别踩白块（钢琴块）— Piano Tiles
 * 4 轨道下落黑块，点击黑块得分，踩白块或漏黑块结束，速度递增。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:piano-tiles-game-best'
const W = 360
const H = 640
const TRACKS = 4
const TRACK_W = W / TRACKS
const TILE_H = 110
const TILE_GAP = 16
const HIT_Y = H - 100
const HIT_TOLERANCE = 30

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const combo = ref(0)

let ctx = null
let raf = 0
let lastTs = 0
let tiles = []
let tileId = 0
let spawnY = -TILE_H
let speed = 3
let particles = []
let bgHue = 220

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function spawnRow() {
  const count = Math.random() < 0.7 ? 1 : 2
  const tracks = [0, 1, 2, 3]
  for (let i = tracks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[tracks[i], tracks[j]] = [tracks[j], tracks[i]]
  }
  for (let i = 0; i < count; i++) {
    tiles.push({
      id: ++tileId,
      track: tracks[i],
      y: spawnY,
      hit: false,
      bright: 0,
    })
  }
  spawnY -= TILE_H + TILE_GAP
}

function fullReset() {
  tiles = []
  particles = []
  tileId = 0
  spawnY = -TILE_H
  speed = 3
  score.value = 0
  combo.value = 0
  newRecord.value = false
  bgHue = 220
  // pre-fill a few rows
  for (let i = 0; i < 6; i++) spawnRow()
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

function finish() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
  draw()
}

function hitTile(track) {
  // find the lowest un-hit tile in this track within hit zone
  let target = null
  for (const t of tiles) {
    if (t.track !== track || t.hit) continue
    const tileBottom = t.y + TILE_H
    if (tileBottom >= HIT_Y - HIT_TOLERANCE && t.y <= HIT_Y + HIT_TOLERANCE) {
      if (!target || t.y > target.y) target = t
    }
  }
  if (target) {
    target.hit = true
    target.bright = 1
    score.value++
    combo.value++
    speed = 3 + Math.floor(score.value / 8) * 0.4
    bgHue = (220 + score.value * 3) % 360
    // particles
    const px = target.track * TRACK_W + TRACK_W / 2
    const py = HIT_Y
    for (let i = 0; i < 8; i++) {
      particles.push({
        x: px, y: py,
        vx: (Math.random() - 0.5) * 6,
        vy: (Math.random() - 0.5) * 6 - 2,
        life: 1,
        size: 2 + Math.random() * 3,
      })
    }
    play('score')
  } else {
    // tapped white — game over
    combo.value = 0
    finish()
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
  for (const t of tiles) {
    t.y += speed * dt
    if (t.bright > 0) t.bright = Math.max(0, t.bright - 0.05 * dt)
  }
  // spawn new rows
  while (spawnY > -TILE_H * 2) spawnRow()
  // check miss
  for (const t of tiles) {
    if (!t.hit && t.y > H) {
      finish()
      return
    }
  }
  // cleanup
  tiles = tiles.filter(t => t.y < H + TILE_H)
  // particles
  for (const p of particles) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 0.15 * dt
    p.life -= 0.03 * dt
  }
  particles = particles.filter(p => p.life > 0)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // background gradient shifts with score
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, `hsl(${bgHue}, 30%, 8%)`)
  bg.addColorStop(1, `hsl(${bgHue}, 40%, 4%)`)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // track dividers
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'
  ctx.lineWidth = 1
  for (let i = 1; i < TRACKS; i++) {
    ctx.beginPath()
    ctx.moveTo(i * TRACK_W, 0)
    ctx.lineTo(i * TRACK_W, H)
    ctx.stroke()
  }

  // hit line
  ctx.strokeStyle = 'rgba(226,232,240,0.3)'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  ctx.beginPath()
  ctx.moveTo(0, HIT_Y)
  ctx.lineTo(W, HIT_Y)
  ctx.stroke()
  ctx.setLineDash([])

  // tiles
  for (const t of tiles) {
    if (t.hit && t.bright <= 0) continue
    const x = t.track * TRACK_W + 6
    const w = TRACK_W - 12
    ctx.save()
    if (t.hit) {
      ctx.globalAlpha = t.bright
      ctx.shadowColor = '#e2e8f0'
      ctx.shadowBlur = 20
      const grad = ctx.createLinearGradient(x, t.y, x, t.y + TILE_H)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(1, '#e2e8f0')
      ctx.fillStyle = grad
    } else {
      ctx.shadowColor = '#e2e8f0'
      ctx.shadowBlur = 6
      const grad = ctx.createLinearGradient(x, t.y, x, t.y + TILE_H)
      grad.addColorStop(0, '#2d3748')
      grad.addColorStop(0.5, '#1a202c')
      grad.addColorStop(1, '#0f1419')
      ctx.fillStyle = grad
    }
    roundRect(x, t.y, w, TILE_H, 6)
    ctx.fill()
    // top highlight
    if (!t.hit) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      roundRect(x + 2, t.y + 2, w - 4, 4, 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // particles
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha = p.life
    ctx.fillStyle = '#e2e8f0'
    ctx.shadowColor = '#e2e8f0'
    ctx.shadowBlur = 6
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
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
  const track = Math.floor(x / TRACK_W)
  if (track >= 0 && track < TRACKS) hitTile(track)
}

const KEY_MAP = { d: 0, f: 1, j: 2, k: 3 }
function onKeyDown(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
    return
  }
  if (status.value !== 'running') return
  const k = e.key.toLowerCase()
  if (k in KEY_MAP) {
    e.preventDefault()
    hitTile(KEY_MAP[k])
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
    title="别踩白块"
    :ratio="360 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#e2e8f0"
    instructions="点击轨道或按 D F J K · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--combo" :class="{ 'is-on': combo >= 5 }">连击 <b>{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>4 条轨道中黑块不断下落，在判定线附近点击对应轨道击中黑块。踩中白块或漏过黑块即结束。</p>
        <h3>操作</h3>
        <ul>
          <li>鼠标 / 手指点击对应轨道</li>
          <li><kbd>D</kbd><kbd>F</kbd><kbd>J</kbd><kbd>K</kbd> 分别对应 4 条轨道</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>规则</h3>
        <ul>
          <li>每击中一个黑块 +1 分</li>
          <li>每 8 分下落速度加快</li>
          <li>背景颜色随分数渐变</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎹</div>
          <h2 class="gs-title">别踩白块</h2>
          <p class="gs-sub">钢琴块 · 经典模式 · 速度递增</p>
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
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
</style>
