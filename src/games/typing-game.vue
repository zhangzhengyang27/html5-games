<script setup>
/**
 * 打字游戏 — Typing Game
 * 英文单词从顶部下落，输入单词后回车/空格消除，落底扣命。
 * 难度随分数递增，连击加成，localStorage 最高分。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:typing-game-best'
const W = 480
const H = 560

const WORDS = [
  'cat', 'dog', 'sun', 'run', 'fun', 'cup', 'pen', 'box', 'fox', 'hat',
  'map', 'key', 'fly', 'sky', 'ice', 'red', 'big', 'hot', 'new', 'old',
  'game', 'play', 'code', 'type', 'fast', 'slow', 'jump', 'swim', 'fish', 'bird',
  'tree', 'star', 'moon', 'fire', 'wind', 'rain', 'snow', 'gold', 'blue', 'green',
  'apple', 'happy', 'music', 'world', 'light', 'night', 'dream', 'smile', 'water', 'heart',
  'planet', 'orange', 'purple', 'silver', 'winter', 'summer', 'spring', 'autumn', 'rocket', 'castle',
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const combo = ref(0)
const status = ref('idle') // idle | running | paused | over
const newRecord = ref(false)
const currentInput = ref('')

let ctx = null
let raf = 0
let lastTs = 0
let words = [] // { text, x, y, speed }
let spawnTimer = 0
let spawnInterval = 180
let baseSpeed = 0.4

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

function fullReset() {
  score.value = 0
  lives.value = 3
  combo.value = 0
  newRecord.value = false
  currentInput.value = ''
  words = []
  spawnTimer = 0
  spawnInterval = 180
  baseSpeed = 0.4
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
  fullReset()
  start()
}

function gameOver() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function spawnWord() {
  const text = WORDS[Math.floor(Math.random() * WORDS.length)]
  // 避免与现有单词重叠
  const textWidth = text.length * 12 + 16
  let x = Math.random() * (W - textWidth - 20) + 10
  for (let tries = 0; tries < 8; tries++) {
    let overlap = false
    for (const w of words) {
      if (Math.abs(w.y - 0) < 40 && Math.abs(w.x - x) < textWidth + 20) {
        overlap = true
        break
      }
    }
    if (!overlap) break
    x = Math.random() * (W - textWidth - 20) + 10
  }
  words.push({
    text,
    x,
    y: -20,
    speed: baseSpeed + Math.random() * 0.15,
  })
}

function submitWord() {
  const input = currentInput.value.toLowerCase().trim()
  if (!input) return
  // 查找匹配的单词（优先最靠下的）
  let matchIdx = -1
  let maxY = -Infinity
  for (let i = 0; i < words.length; i++) {
    if (words[i].text === input && words[i].y > maxY) {
      matchIdx = i
      maxY = words[i].y
    }
  }
  if (matchIdx >= 0) {
    const w = words[matchIdx]
    const baseScore = w.text.length * 10
    combo.value++
    const comboBonus = Math.floor(combo.value / 3) * 5
    const gained = baseScore + comboBonus
    score.value += gained
    words.splice(matchIdx, 1)
    play('score')
    // 难度递增
    baseSpeed = 0.4 + Math.min(score.value / 500, 1.2)
    spawnInterval = Math.max(70, 180 - Math.floor(score.value / 100) * 10)
  } else {
    combo.value = 0
    play('error')
  }
  currentInput.value = ''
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
  // 生成单词
  spawnTimer += dt
  const maxWords = 3 + Math.min(Math.floor(score.value / 200), 4)
  if (spawnTimer >= spawnInterval && words.length < maxWords) {
    spawnTimer = 0
    spawnWord()
  }

  // 移动单词
  for (let i = words.length - 1; i >= 0; i--) {
    words[i].y += words[i].speed * dt
    if (words[i].y > H - 80) {
      // 落底扣命
      words.splice(i, 1)
      lives.value--
      combo.value = 0
      play('hit')
      if (lives.value <= 0) {
        gameOver()
        return
      }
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

  // 底部危险线
  ctx.save()
  ctx.strokeStyle = 'rgba(248,113,113,0.3)'
  ctx.setLineDash([8, 6])
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, H - 80)
  ctx.lineTo(W, H - 80)
  ctx.stroke()
  ctx.restore()

  // 绘制单词
  const input = currentInput.value.toLowerCase()
  for (const w of words) {
    const textWidth = w.text.length * 12 + 16
    // 背景胶囊
    ctx.save()
    const isMatch = input && w.text.startsWith(input)
    ctx.fillStyle = isMatch ? 'rgba(34,211,238,0.15)' : 'rgba(255,255,255,0.06)'
    roundRect(w.x, w.y - 18, textWidth, 28, 8)
    ctx.fill()
    if (isMatch) {
      ctx.strokeStyle = 'rgba(34,211,238,0.5)'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    ctx.restore()

    // 文字：已输入部分高亮
    ctx.save()
    ctx.font = 'bold 16px monospace'
    ctx.textBaseline = 'middle'
    let cx = w.x + 8
    for (let i = 0; i < w.text.length; i++) {
      const ch = w.text[i]
      if (i < input.length && input[i] === ch) {
        ctx.fillStyle = '#22d3ee'
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
      }
      ctx.fillText(ch, cx, w.y - 4)
      cx += ctx.measureText(ch).width
    }
    ctx.restore()
  }

  // 底部输入区
  ctx.save()
  ctx.fillStyle = 'rgba(34,211,238,0.08)'
  ctx.fillRect(0, H - 60, W, 60)
  ctx.strokeStyle = 'rgba(34,211,238,0.3)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, H - 60)
  ctx.lineTo(W, H - 60)
  ctx.stroke()

  ctx.font = 'bold 22px monospace'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#22d3ee'
  ctx.fillText('> ' + (currentInput.value || '_'), 20, H - 30)

  // 连击显示
  if (combo.value >= 2) {
    ctx.font = 'bold 14px monospace'
    ctx.fillStyle = '#fbbf24'
    ctx.textAlign = 'right'
    ctx.fillText(`连击 x${combo.value}`, W - 20, H - 30)
  }
  ctx.restore()
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onKeyDown(e) {
  if (e.key === 'Escape') { togglePause(); e.preventDefault(); return }
  if (status.value !== 'running') {
    if (e.key === ' ' && (status.value === 'idle' || status.value === 'over')) {
      e.preventDefault()
      start()
    } else if (status.value === 'paused' && e.key === ' ') {
      togglePause()
    }
    return
  }
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    submitWord()
  } else if (e.key === 'Backspace') {
    e.preventDefault()
    currentInput.value = currentInput.value.slice(0, -1)
  } else if (/^[a-zA-Z]$/.test(e.key) && currentInput.value.length < 12) {
    currentInput.value += e.key.toLowerCase()
    play('click')
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  draw()
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="打字游戏"
    :ratio="480 / 560"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#22d3ee"
    instructions="输入下落的英文单词，回车/空格消除 · 落底扣命 · Esc 暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
      <span v-if="combo >= 2" class="gs-chip">连击 <b>x{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>英文单词从顶部随机位置下落，输入单词后按回车或空格消除。单词落到底部扣一条命，共 3 条命。</p>
        <h3>计分</h3>
        <ul>
          <li>基础分 = 单词长度 × 10</li>
          <li>连续消除触发连击，每 3 连击额外 +5 分</li>
          <li>输错或漏接重置连击</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>A</kbd>-<kbd>Z</kbd> 输入字母</li>
          <li><kbd>回车</kbd> / <kbd>空格</kbd> 提交消除</li>
          <li><kbd>Backspace</kbd> 删除末位</li>
          <li><kbd>Esc</kbd> 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⌨️</div>
          <h2 class="gs-title">打字游戏</h2>
          <p class="gs-sub">Typing Game · 60 词库挑战</p>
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
}
</style>
