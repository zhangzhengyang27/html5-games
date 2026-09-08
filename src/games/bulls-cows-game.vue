<script setup>
/**
 * 猜数字（1A2B / Bulls and Cows）
 * 猜 4 位不重复数字（0-9，首位不为 0），8 次机会。
 * A = 数字和位置都对，B = 数字对但位置错。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:bulls-cows-game-best'
const W = 480
const H = 620
const CODE_LEN = 4
const MAX_GUESSES = 8

const canvasRef = ref(null)
const status = ref('idle') // idle | running | won | lost
const answer = ref([])
const guesses = ref([]) // { digits: [], a: number, b: number }
const current = ref([])
const elapsed = ref(0)
const best = ref(readBest())
const newRecord = ref(false)
const message = ref('')

let ctx = null
let timer = null
let startTime = 0
let keyRects = [] // 数字键盘区域

function readBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    return raw ? JSON.parse(raw) : { guesses: 0, time: 0 }
  } catch {
    return { guesses: 0, time: 0 }
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

function generateAnswer() {
  const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  // Fisher-Yates shuffle
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[digits[i], digits[j]] = [digits[j], digits[i]]
  }
  // 确保首位不为 0
  if (digits[0] === 0) {
    // 和第一个非 0 交换
    for (let i = 1; i < digits.length; i++) {
      if (digits[i] !== 0) {
        ;[digits[0], digits[i]] = [digits[i], digits[0]]
        break
      }
    }
  }
  return digits.slice(0, CODE_LEN)
}

function start() {
  unlock()
  answer.value = generateAnswer()
  guesses.value = []
  current.value = []
  message.value = ''
  elapsed.value = 0
  newRecord.value = false
  status.value = 'running'
  startTime = Date.now()
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    elapsed.value = Math.floor((Date.now() - startTime) / 1000)
  }, 500)
  play('start')
  draw()
}

function restart() {
  if (timer) clearInterval(timer)
  start()
}

function evaluate(guess) {
  let a = 0
  let b = 0
  for (let i = 0; i < CODE_LEN; i++) {
    if (guess[i] === answer.value[i]) {
      a++
    } else if (answer.value.includes(guess[i])) {
      b++
    }
  }
  return { a, b }
}

function submitGuess() {
  if (current.value.length !== CODE_LEN) {
    message.value = '请输入 4 位数字'
    play('error')
    draw()
    setTimeout(() => {
      message.value = ''
      draw()
    }, 1200)
    return
  }
  // 校验不重复
  const set = new Set(current.value)
  if (set.size !== CODE_LEN) {
    message.value = '数字不能重复'
    play('error')
    draw()
    setTimeout(() => {
      message.value = ''
      draw()
    }, 1200)
    return
  }

  const guess = [...current.value]
  const { a, b } = evaluate(guess)
  guesses.value.push({ digits: guess, a, b })
  current.value = []
  play('select')

  if (a === CODE_LEN) {
    finish(true)
  } else if (guesses.value.length >= MAX_GUESSES) {
    finish(false)
  } else {
    draw()
  }
}

function finish(won) {
  status.value = won ? 'won' : 'lost'
  if (timer) clearInterval(timer)
  elapsed.value = Math.floor((Date.now() - startTime) / 1000)
  if (won) {
    const prev = best.value
    if (prev.guesses === 0 || guesses.value.length < prev.guesses || (guesses.value.length === prev.guesses && elapsed.value < prev.time)) {
      best.value = { guesses: guesses.value.length, time: elapsed.value }
      newRecord.value = true
      writeBest(best.value)
    }
  }
  play(won ? 'win' : 'gameover')
  draw()
}

function inputDigit(d) {
  if (status.value !== 'running') return
  if (current.value.length >= CODE_LEN) return
  if (current.value.includes(d)) {
    message.value = '数字不能重复'
    play('error')
    draw()
    setTimeout(() => {
      message.value = ''
      draw()
    }, 1000)
    return
  }
  current.value.push(d)
  play('click')
  draw()
}

function backspace() {
  if (status.value !== 'running') return
  if (current.value.length > 0) {
    current.value.pop()
    play('move')
    draw()
  }
}

function onKeyDown(e) {
  if (status.value !== 'running') {
    if (e.key === 'Enter' && (status.value === 'idle' || status.value === 'won' || status.value === 'lost')) {
      start()
    }
    return
  }
  if (e.key === 'Enter') {
    submitGuess()
  } else if (e.key === 'Backspace') {
    backspace()
  } else if (/^[0-9]$/.test(e.key)) {
    inputDigit(Number(e.key))
  }
}

function onPointerDown(e) {
  unlock()
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  for (const kr of keyRects) {
    if (x >= kr.x && x <= kr.x + kr.w && y >= kr.y && y <= kr.y + kr.h) {
      if (kr.key === 'ENTER') submitGuess()
      else if (kr.key === 'BACK') backspace()
      else inputDigit(kr.key)
      return
    }
  }
}

function formatTime(s) {
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const accent = '#60a5fa'
  const pad = 20

  // 历史猜测区域
  const histY = pad
  const rowH = 34

  // 标题行
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = '12px var(--font-mono, monospace)'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('#', pad + 8, histY + 14)
  ctx.fillText('猜测', pad + 40, histY + 14)
  ctx.textAlign = 'right'
  ctx.fillText('A', W - pad - 70, histY + 14)
  ctx.fillText('B', W - pad - 30, histY + 14)

  // 分隔线
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(pad, histY + 26)
  ctx.lineTo(W - pad, histY + 26)
  ctx.stroke()

  // 历史记录
  for (let i = 0; i < MAX_GUESSES; i++) {
    const y = histY + 30 + i * rowH
    if (i < guesses.value.length) {
      const g = guesses.value[i]
      // 序号
      ctx.fillStyle = 'rgba(255,255,255,0.4)'
      ctx.font = '13px var(--font-mono, monospace)'
      ctx.textAlign = 'left'
      ctx.fillText(String(i + 1), pad + 8, y + rowH / 2)

      // 数字
      for (let j = 0; j < CODE_LEN; j++) {
        const dx = pad + 44 + j * 34
        ctx.fillStyle = accent
        ctx.font = 'bold 18px var(--font-mono, monospace)'
        ctx.textAlign = 'center'
        ctx.fillText(String(g.digits[j]), dx + 12, y + rowH / 2)
      }

      // A B
      ctx.textAlign = 'right'
      ctx.font = 'bold 16px var(--font-mono, monospace)'
      ctx.fillStyle = '#34d399'
      ctx.fillText(String(g.a), W - pad - 70, y + rowH / 2)
      ctx.fillStyle = '#fbbf24'
      ctx.fillText(String(g.b), W - pad - 30, y + rowH / 2)
    } else if (i === guesses.value.length && status.value === 'running') {
      // 当前输入行
      ctx.fillStyle = 'rgba(255,255,255,0.4)'
      ctx.font = '13px var(--font-mono, monospace)'
      ctx.textAlign = 'left'
      ctx.fillText(String(i + 1), pad + 8, y + rowH / 2)

      for (let j = 0; j < CODE_LEN; j++) {
        const dx = pad + 44 + j * 34
        if (j < current.value.length) {
          ctx.fillStyle = '#fff'
          ctx.font = 'bold 18px var(--font-mono, monospace)'
          ctx.textAlign = 'center'
          ctx.fillText(String(current.value[j]), dx + 12, y + rowH / 2)
        } else {
          // 空框
          ctx.strokeStyle = 'rgba(255,255,255,0.2)'
          ctx.lineWidth = 1
          roundRect(dx, y + 5, 24, 24, 4)
          ctx.stroke()
        }
      }
    }
  }

  // 消息
  if (message.value) {
    ctx.fillStyle = '#f87171'
    ctx.font = 'bold 14px var(--font-body, sans-serif)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(message.value, W / 2, histY + 30 + MAX_GUESSES * rowH + 4)
  }

  // 数字键盘
  keyRects = []
  const kbY = histY + 30 + MAX_GUESSES * rowH + 28
  const keyW = 44
  const keyH = 44
  const kbGap = 8

  // 第一行：1-5
  const row1 = [1, 2, 3, 4, 5]
  const row2 = [6, 7, 8, 9, 0]
  const row3 = ['BACK', 'ENTER']

  function drawKeyRow(keys, y, centerOffset) {
    const totalW = keys.length * keyW + (keys.length - 1) * kbGap
    let x = (W - totalW) / 2 + (centerOffset || 0)
    for (const key of keys) {
      const kw = key === 'ENTER' ? keyW + 30 : key === 'BACK' ? keyW + 20 : keyW
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      roundRect(x, y, kw, keyH, 8)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'
      ctx.lineWidth = 1
      roundRect(x, y, kw, keyH, 8)
      ctx.stroke()

      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.font = typeof key === 'number' ? 'bold 20px var(--font-mono, monospace)' : 'bold 12px var(--font-body, sans-serif)'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(key === 'BACK' ? '⌫' : key === 'ENTER' ? '确定' : String(key), x + kw / 2, y + keyH / 2)

      keyRects.push({ key, x, y, w: kw, h: keyH })
      x += kw + kbGap
    }
  }

  drawKeyRow(row1, kbY)
  drawKeyRow(row2, kbY + keyH + kbGap)
  drawKeyRow(row3, kbY + (keyH + kbGap) * 2)
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  window.addEventListener('keydown', onKeyDown)
  draw()
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="猜数字"
    :ratio="480 / 620"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#60a5fa"
    instructions="输入 4 位不重复数字 · A=位置对 B=数字对 · 8 次机会"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">已猜 <b>{{ guesses.length }}/{{ MAX_GUESSES }}</b></span>
      <span class="gs-chip">用时 <b>{{ formatTime(elapsed) }}</b></span>
      <span class="gs-chip gs-chip--accent">最佳 <b>{{ best.guesses ? best.guesses + '次' : '—' }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointerDown" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>猜出系统随机生成的 4 位不重复数字（首位不为 0），共 8 次机会。</p>
        <h3>反馈规则</h3>
        <ul>
          <li><span style="color:#34d399">A</span>：数字和位置都正确</li>
          <li><span style="color:#fbbf24">B</span>：数字存在但位置错误</li>
          <li>例如答案 1234，猜 1357 → 1A1B</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>物理键盘数字键输入</li>
          <li><kbd>Enter</kbd> 提交 · <kbd>Backspace</kbd> 删除</li>
          <li>也可点击屏幕数字键盘</li>
        </ul>
        <h3>最佳纪录</h3>
        <p class="gs-best">{{ best.guesses ? best.guesses + ' 次 / ' + formatTime(best.time) : '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎯</div>
          <h2 class="gs-title">猜数字</h2>
          <p class="gs-sub">1A2B · 8 次机会猜出 4 位不重复数字</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">猜对了！</h2>
          <p class="gs-score">答案 <b>{{ answer.join('') }}</b></p>
          <p class="gs-sub">{{ guesses.length }} 次猜中 · {{ formatTime(elapsed) }}</p>
          <p v-if="newRecord" class="gs-sub">🏆 新纪录！</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'lost'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">😢</div>
          <h2 class="gs-title gs-title--lose">机会用完</h2>
          <p class="gs-score">答案 <b>{{ answer.join('') }}</b></p>
          <p class="gs-sub">用时 {{ formatTime(elapsed) }}</p>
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
