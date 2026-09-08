<script setup>
/**
 * 西蒙记忆 — Simon Says
 * 4 色按钮序列记忆复现，每轮序列 +1，速度渐快，错误即结束。
 * 纯 Canvas 绘制 + WebAudio 合成音高，套用 GameShell 外壳。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:simon-game-best'
const W = 480
const H = 480
const PAD = 18
const GAP = 12

// 4 个按钮：绿(左上)、红(右上)、黄(左下)、蓝(右下)
const BUTTONS = [
  { id: 0, name: 'green', base: '#16a34a', lit: '#4ade80', freq: 329.63 },
  { id: 1, name: 'red', base: '#dc2626', lit: '#f87171', freq: 440 },
  { id: 2, name: 'yellow', base: '#ca8a04', lit: '#facc15', freq: 523.25 },
  { id: 3, name: 'blue', base: '#2563eb', lit: '#60a5fa', freq: 392 },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const round = ref(0)
const status = ref('idle') // idle | showing | input | over
const newRecord = ref(false)
const message = ref('')

let ctx = null
let sequence = []
let playerIndex = 0
let litButton = -1
let showTimers = []
let audioCtx = null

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

function playTone(freq, dur) {
  if (muted.value) return
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (!audioCtx) audioCtx = new AC()
    if (audioCtx.state === 'suspended') audioCtx.resume()
    const osc = audioCtx.createOscillator()
    const amp = audioCtx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const t = audioCtx.currentTime
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.exponentialRampToValueAtTime(0.16, t + 0.01)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(amp).connect(audioCtx.destination)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  } catch {
    /* ignore */
  }
}

function buttonRect(i) {
  const bw = (W - PAD * 2 - GAP) / 2
  const bh = (H - PAD * 2 - GAP) / 2
  const col = i % 2
  const row = Math.floor(i / 2)
  return {
    x: PAD + col * (bw + GAP),
    y: PAD + row * (bh + GAP),
    w: bw,
    h: bh,
  }
}

function fullReset() {
  sequence = []
  playerIndex = 0
  score.value = 0
  round.value = 0
  newRecord.value = false
  litButton = -1
  clearShowTimers()
}

function clearShowTimers() {
  for (const t of showTimers) clearTimeout(t)
  showTimers = []
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'idle') fullReset()
  play('start')
  nextRound()
}

function restart() {
  fullReset()
  start()
}

function nextRound() {
  round.value++
  sequence.push(Math.floor(Math.random() * 4))
  playerIndex = 0
  status.value = 'showing'
  message.value = '注意看序列…'
  playSequence()
}

function playSequence() {
  // 速度随轮数加快：基础 600ms，每轮减 30ms，最低 200ms
  const onDur = Math.max(200, 600 - round.value * 30)
  const offDur = Math.max(120, 300 - round.value * 15)
  let delay = 400
  for (let i = 0; i < sequence.length; i++) {
    const btnId = sequence[i]
    showTimers.push(
      setTimeout(() => {
        litButton = btnId
        playTone(BUTTONS[btnId].freq, onDur / 1000)
        draw()
      }, delay)
    )
    delay += onDur
    showTimers.push(
      setTimeout(() => {
        litButton = -1
        draw()
      }, delay)
    )
    delay += offDur
  }
  showTimers.push(
    setTimeout(() => {
      status.value = 'input'
      message.value = '轮到你了！'
      playerIndex = 0
    }, delay)
  )
}

function handleClick(x, y) {
  unlock()
  if (status.value !== 'input') return
  for (let i = 0; i < 4; i++) {
    const r = buttonRect(i)
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      pressButton(i)
      return
    }
  }
}

function pressButton(id) {
  if (playerIndex >= sequence.length) return
  litButton = id
  playTone(BUTTONS[id].freq, 0.25)
  draw()
  setTimeout(() => {
    litButton = -1
    draw()
  }, 200)

  if (id === sequence[playerIndex]) {
    playerIndex++
    play('click')
    if (playerIndex >= sequence.length) {
      // 本轮完成
      score.value = round.value
      play('score')
      message.value = '正确！准备下一轮…'
      setTimeout(() => {
        if (status.value === 'input') nextRound()
      }, 600)
    }
  } else {
    // 错误
    play('error')
    gameOver()
  }
}

function gameOver() {
  status.value = 'over'
  clearShowTimers()
  litButton = -1
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
  draw()
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  for (let i = 0; i < 4; i++) {
    const r = buttonRect(i)
    const b = BUTTONS[i]
    const isLit = litButton === i
    ctx.save()
    if (isLit) {
      ctx.shadowColor = b.lit
      ctx.shadowBlur = 24
    }
    ctx.fillStyle = isLit ? b.lit : b.base
    roundRect(r.x, r.y, r.w, r.h, 16)
    ctx.fill()
    ctx.restore()

    // 内圈高光
    ctx.save()
    ctx.globalAlpha = isLit ? 0.3 : 0.1
    const grad = ctx.createRadialGradient(
      r.x + r.w / 2,
      r.y + r.h / 3,
      10,
      r.x + r.w / 2,
      r.y + r.h / 2,
      r.w / 1.5
    )
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(1, 'transparent')
    ctx.fillStyle = grad
    roundRect(r.x, r.y, r.w, r.h, 16)
    ctx.fill()
    ctx.restore()
  }

  // 中心圆
  ctx.save()
  ctx.beginPath()
  ctx.arc(W / 2, H / 2, 42, 0, Math.PI * 2)
  ctx.fillStyle = '#0b1020'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#8b5cf6'
  ctx.shadowColor = '#8b5cf6'
  ctx.shadowBlur = 12
  ctx.stroke()
  ctx.restore()

  // 中心文字
  ctx.save()
  ctx.fillStyle = '#8b5cf6'
  ctx.font = 'bold 18px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`R${round.value}`, W / 2, H / 2 - 8)
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.font = '11px monospace'
  ctx.fillText(message.value || 'SIMON', W / 2, H / 2 + 14)
  ctx.restore()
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
  const y = ((e.clientY - rect.top) / rect.height) * H
  handleClick(x, y)
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  draw()
})

onBeforeUnmount(() => {
  clearShowTimers()
  if (audioCtx) {
    try {
      audioCtx.close()
    } catch {
      /* ignore */
    }
  }
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="西蒙记忆"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#8b5cf6"
    instructions="观看亮灯序列后按相同顺序点击 · 每轮序列 +1，速度渐快"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">轮数 <b>{{ round }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>记住系统播放的亮灯+音效序列，按相同顺序点击复现。每过一轮序列长度 +1，播放速度逐渐加快。</p>
        <h3>操作</h3>
        <ul>
          <li>观看序列后，用鼠标 / 手指点击对应颜色按钮</li>
          <li>4 个按钮各有不同音高，可辅助记忆</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎨</div>
          <h2 class="gs-title">西蒙记忆</h2>
          <p class="gs-sub">Simon Says · 记忆序列挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">通过 <b>{{ score }}</b> 轮</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 轮` }}</p>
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
}
</style>
