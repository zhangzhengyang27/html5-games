<script setup>
/**
 * 节奏音游 — 4轨道下落式
 * D/F/J/K 四轨判定，程序生成谱面，Perfect/Good/Miss 判定与连击倍率，节拍音伴奏。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:rhythm-game-best'
const W = 320
const H = 400
const BPM = 120
const BEAT_INTERVAL = 60 / BPM
const SONG_DURATION = 45
const TRAVEL_TIME = 2.0
const JUDGE_Y = H - 70
const TRACK_W = 70
const TRACK_X = 20
const TRACK_COLORS = ['#f472b6', '#fbbf24', '#34d399', '#60a5fa']
const KEY_MAP = { d: 0, f: 1, j: 2, k: 3 }

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const combo = ref(0)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let notes = []
let songTime = 0
let lastBeat = -1
let keyPressed = [false, false, false, false]
let keyFlash = [0, 0, 0, 0]
let judgeText = { text: '', alpha: 0, y: 0, color: '#fff' }
let stats = { perfect: 0, good: 0, miss: 0, maxCombo: 0 }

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

function generateChart() {
  const list = []
  const totalBeats = Math.floor(SONG_DURATION / BEAT_INTERVAL)
  for (let i = 4; i < totalBeats - 2; i++) {
    const t = i * BEAT_INTERVAL
    const intensity = Math.min(0.35 + (i / totalBeats) * 0.35, 0.7)
    if (Math.random() < intensity) {
      const track = Math.floor(Math.random() * 4)
      list.push({ track, targetTime: t, hit: false, missed: false })
      if (Math.random() < 0.18 && i > 12) {
        let t2 = Math.floor(Math.random() * 4)
        while (t2 === track) t2 = Math.floor(Math.random() * 4)
        list.push({ track: t2, targetTime: t, hit: false, missed: false })
      }
    }
    if (i > 20 && i % 4 === 0 && Math.random() < 0.3) {
      const track = Math.floor(Math.random() * 4)
      list.push({ track, targetTime: t + BEAT_INTERVAL / 2, hit: false, missed: false })
    }
  }
  list.sort((a, b) => a.targetTime - b.targetTime)
  return list
}

function fullReset() {
  score.value = 0
  combo.value = 0
  newRecord.value = false
  notes = generateChart()
  songTime = 0
  lastBeat = -1
  keyPressed = [false, false, false, false]
  keyFlash = [0, 0, 0, 0]
  judgeText = { text: '', alpha: 0, y: 0, color: '#fff' }
  stats = { perfect: 0, good: 0, miss: 0, maxCombo: 0 }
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
  status.value = 'won'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('win')
}

function showJudge(text, color) {
  judgeText = { text, alpha: 1, y: JUDGE_Y - 30, color }
}

function hitNote(track) {
  let bestNote = null
  let bestDiff = 0.15
  for (const n of notes) {
    if (n.track !== track || n.hit || n.missed) continue
    const diff = Math.abs(n.targetTime - songTime)
    if (diff < bestDiff) {
      bestDiff = diff
      bestNote = n
    }
  }
  if (!bestNote) return

  bestNote.hit = true
  if (bestDiff <= 0.06) {
    stats.perfect++
    combo.value++
    const mult = Math.min(1 + combo.value * 0.05, 2.5)
    score.value += Math.round(100 * mult)
    showJudge('Perfect!', '#a78bfa')
    play('score')
  } else {
    stats.good++
    combo.value++
    const mult = Math.min(1 + combo.value * 0.05, 2.5)
    score.value += Math.round(50 * mult)
    showJudge('Good', '#34d399')
    play('select')
  }
  stats.maxCombo = Math.max(stats.maxCombo, combo.value)
}

function missNote(n) {
  n.missed = true
  stats.miss++
  combo.value = 0
  showJudge('Miss', '#f87171')
  play('error')
}

function update(dt) {
  songTime += dt / 60

  const currentBeat = Math.floor(songTime / BEAT_INTERVAL)
  if (currentBeat > lastBeat && currentBeat < Math.floor(SONG_DURATION / BEAT_INTERVAL)) {
    lastBeat = currentBeat
    play('move')
  }

  for (let i = 0; i < 4; i++) {
    if (keyFlash[i] > 0) keyFlash[i] = Math.max(0, keyFlash[i] - 0.12 * dt)
  }

  if (judgeText.alpha > 0) {
    judgeText.alpha = Math.max(0, judgeText.alpha - 0.04 * dt)
    judgeText.y -= 0.8 * dt
  }

  for (const n of notes) {
    if (n.hit || n.missed) continue
    if (n.targetTime + 0.12 < songTime) {
      missNote(n)
    }
  }

  if (songTime >= SONG_DURATION + 1) {
    const remaining = notes.filter((n) => !n.hit && !n.missed)
    for (const n of remaining) missNote(n)
    finish()
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0d0a1a')
  bg.addColorStop(1, '#050310')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  for (let i = 0; i < 4; i++) {
    const x = TRACK_X + i * TRACK_W
    ctx.fillStyle = keyFlash[i] > 0 ? 'rgba(167,139,250,0.15)' : 'rgba(255,255,255,0.02)'
    ctx.fillRect(x, 0, TRACK_W, H)
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(TRACK_X + 4 * TRACK_W, 0)
  ctx.lineTo(TRACK_X + 4 * TRACK_W, H)
  ctx.stroke()

  ctx.save()
  ctx.shadowColor = '#a78bfa'
  ctx.shadowBlur = 10
  ctx.fillStyle = 'rgba(167,139,250,0.25)'
  ctx.fillRect(TRACK_X, JUDGE_Y - 2, 4 * TRACK_W, 4)
  ctx.restore()

  for (const n of notes) {
    if (n.hit) continue
    const timeUntil = n.targetTime - songTime
    if (timeUntil > TRAVEL_TIME) continue
    if (timeUntil < -0.3) continue
    const y = JUDGE_Y - (timeUntil / TRAVEL_TIME) * JUDGE_Y
    const x = TRACK_X + n.track * TRACK_W + 4
    const color = TRACK_COLORS[n.track]
    ctx.save()
    ctx.shadowColor = color
    ctx.shadowBlur = n.missed ? 0 : 8
    ctx.globalAlpha = n.missed ? 0.3 : 1
    ctx.fillStyle = color
    roundRect(x, y - 9, TRACK_W - 8, 18, 5)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    roundRect(x + 3, y - 7, TRACK_W - 14, 5, 3)
    ctx.fill()
    ctx.restore()
  }

  for (let i = 0; i < 4; i++) {
    const x = TRACK_X + i * TRACK_W
    const pressed = keyPressed[i]
    ctx.save()
    ctx.globalAlpha = pressed ? 0.9 : 0.4
    ctx.fillStyle = TRACK_COLORS[i]
    roundRect(x + 8, H - 50, TRACK_W - 16, 32, 6)
    ctx.fill()
    ctx.fillStyle = '#000'
    ctx.font = 'bold 14px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(['D', 'F', 'J', 'K'][i], x + TRACK_W / 2, H - 34)
    ctx.restore()
  }

  if (judgeText.alpha > 0) {
    ctx.save()
    ctx.globalAlpha = judgeText.alpha
    ctx.fillStyle = judgeText.color
    ctx.font = 'bold 20px sans-serif'
    ctx.textAlign = 'center'
    ctx.shadowColor = judgeText.color
    ctx.shadowBlur = 8
    ctx.fillText(judgeText.text, W / 2, judgeText.y)
    ctx.restore()
  }

  const progress = Math.min(songTime / SONG_DURATION, 1)
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fillRect(TRACK_X, 10, 4 * TRACK_W, 4)
  ctx.fillStyle = '#a78bfa'
  ctx.fillRect(TRACK_X, 10, 4 * TRACK_W * progress, 4)
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function onKeyDown(e) {
  const k = e.key.toLowerCase()
  if (k in KEY_MAP) {
    e.preventDefault()
    const track = KEY_MAP[k]
    if (!keyPressed[track]) {
      keyPressed[track] = true
      keyFlash[track] = 1
      if (status.value === 'running') hitNote(track)
    }
  }
}
function onKeyUp(e) {
  const k = e.key.toLowerCase()
  if (k in KEY_MAP) {
    keyPressed[KEY_MAP[k]] = false
  }
}

function onCanvasClick(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const px = ((e.clientX - rect.left) / rect.width) * W
  const track = Math.floor((px - TRACK_X) / TRACK_W)
  if (track >= 0 && track < 4) {
    keyFlash[track] = 1
    hitNote(track)
  }
}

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
  fullReset()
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
    title="节奏音游"
    :ratio="0.8"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#a78bfa"
    instructions="D F J K 对应4轨道 · 也可点击轨道 · 音符到判定线时按键 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip" :class="{ 'gs-chip--combo': true, 'is-on': combo > 0 }">Combo <b>{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onCanvasClick"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在 45 秒的程序生成谱面中，尽可能准确地击中下落音符，追求高分与高连击。</p>
        <h3>判定</h3>
        <ul>
          <li><b>Perfect</b>（±60ms）：100 分 × 连击倍率</li>
          <li><b>Good</b>（±120ms）：50 分 × 连击倍率</li>
          <li><b>Miss</b>：0 分，连击清零</li>
          <li>连击倍率最高 2.5×</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>D</kbd><kbd>F</kbd><kbd>J</kbd><kbd>K</kbd> 分别对应 4 条轨道</li>
          <li>也可直接点击 / 触摸对应轨道</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎵</div>
          <h2 class="gs-title">节奏音游</h2>
          <p class="gs-sub">4轨道下落 · 程序生成谱面</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">演奏完成！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">
            Perfect {{ stats.perfect }} · Good {{ stats.good }} · Miss {{ stats.miss }}
            <br />最大连击 {{ stats.maxCombo }}
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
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
}
</style>
