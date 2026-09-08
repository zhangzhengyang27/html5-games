<script setup>
/**
 * 猜单词（Wordle）
 * 猜 5 位英文单词，6 次机会。
 * 绿色=字母和位置都对，黄色=字母存在但位置错，灰色=字母不存在。
 * 支持物理键盘和虚拟键盘输入。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const STATS_KEY = 'h5g:wordle-game-stats'
const W = 480
const H = 620
const WORD_LEN = 5
const MAX_GUESSES = 6

const WORDS = [
  'apple', 'brave', 'crane', 'dream', 'eagle',
  'flame', 'grape', 'house', 'ivory', 'juice',
  'lemon', 'mango', 'noble', 'ocean', 'piano',
  'queen', 'river', 'stone', 'tiger', 'unity',
  'vivid', 'whale', 'yield', 'zebra', 'bread',
  'chair', 'dance', 'earth', 'frost', 'ghost',
  'heart', 'input', 'joker', 'light', 'money',
  'night', 'olive', 'plant', 'quick', 'robot',
  'smile', 'train', 'urban', 'voice', 'water',
]

const KEYBOARD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
]

const canvasRef = ref(null)
const status = ref('idle') // idle | running | won | lost
const answer = ref('')
const guesses = ref([]) // 每行: { letters: [], results: [] }
const current = ref('') // 当前输入
const stats = ref(readStats())
const message = ref('')

let ctx = null
let keyRects = [] // 虚拟键盘按键区域，用于点击检测

function readStats() {
  try {
    const raw = localStorage.getItem(STATS_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ignore */
  }
  return { played: 0, won: 0, streak: 0, maxStreak: 0, guesses: [0, 0, 0, 0, 0, 0] }
}
function writeStats(v) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

function pickAnswer() {
  return WORDS[Math.floor(Math.random() * WORDS.length)].toUpperCase()
}

function start() {
  unlock()
  answer.value = pickAnswer()
  guesses.value = []
  current.value = ''
  message.value = ''
  status.value = 'running'
  play('start')
  draw()
}

function restart() {
  start()
}

function evaluateGuess(guess) {
  const ans = answer.value
  const results = Array(WORD_LEN).fill('gray')
  const ansArr = ans.split('')
  const guessArr = guess.split('')

  // 第一轮：绿色
  for (let i = 0; i < WORD_LEN; i++) {
    if (guessArr[i] === ansArr[i]) {
      results[i] = 'green'
      ansArr[i] = null
    }
  }
  // 第二轮：黄色
  for (let i = 0; i < WORD_LEN; i++) {
    if (results[i] === 'green') continue
    const idx = ansArr.indexOf(guessArr[i])
    if (idx !== -1) {
      results[i] = 'yellow'
      ansArr[idx] = null
    }
  }
  return results
}

function submitGuess() {
  if (current.value.length !== WORD_LEN) {
    message.value = '需要 5 个字母'
    play('error')
    draw()
    setTimeout(() => {
      message.value = ''
      draw()
    }, 1200)
    return
  }
  const guess = current.value.toUpperCase()
  if (!WORDS.includes(guess.toLowerCase())) {
    message.value = '不在词库中'
    play('error')
    draw()
    setTimeout(() => {
      message.value = ''
      draw()
    }, 1200)
    return
  }

  const results = evaluateGuess(guess)
  guesses.value.push({ letters: guess.split(''), results })
  current.value = ''
  play('select')

  if (guess === answer.value) {
    finish(true)
  } else if (guesses.value.length >= MAX_GUESSES) {
    finish(false)
  } else {
    draw()
  }
}

function finish(won) {
  status.value = won ? 'won' : 'lost'
  const s = { ...stats.value }
  s.played++
  if (won) {
    s.won++
    s.streak++
    s.maxStreak = Math.max(s.maxStreak, s.streak)
    s.guesses[guesses.value.length - 1]++
  } else {
    s.streak = 0
  }
  stats.value = s
  writeStats(s)
  play(won ? 'win' : 'gameover')
  draw()
}

function inputLetter(letter) {
  if (status.value !== 'running') return
  if (current.value.length < WORD_LEN) {
    current.value += letter.toUpperCase()
    play('click')
    draw()
  }
}

function backspace() {
  if (status.value !== 'running') return
  if (current.value.length > 0) {
    current.value = current.value.slice(0, -1)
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
  } else if (/^[a-zA-Z]$/.test(e.key)) {
    inputLetter(e.key)
  }
}

function onPointerDown(e) {
  unlock()
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  // 检测虚拟键盘点击
  for (const kr of keyRects) {
    if (x >= kr.x && x <= kr.x + kr.w && y >= kr.y && y <= kr.y + kr.h) {
      if (kr.key === 'ENTER') submitGuess()
      else if (kr.key === 'BACK') backspace()
      else inputLetter(kr.key)
      return
    }
  }
}

function getKeyColor(letter) {
  // 根据已提交的猜测返回键盘按键颜色
  let best = 'gray'
  for (const g of guesses.value) {
    for (let i = 0; i < WORD_LEN; i++) {
      if (g.letters[i] === letter) {
        if (g.results[i] === 'green') return 'green'
        if (g.results[i] === 'yellow') best = 'yellow'
      }
    }
  }
  return best
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const accent = '#34d399'
  const cell = 56
  const gap = 6
  const gridW = WORD_LEN * cell + (WORD_LEN - 1) * gap
  const gx = (W - gridW) / 2
  const gy = 20

  // 绘制猜测网格
  for (let row = 0; row < MAX_GUESSES; row++) {
    for (let col = 0; col < WORD_LEN; col++) {
      const x = gx + col * (cell + gap)
      const y = gy + row * (cell + gap)
      let letter = ''
      let state = 'empty'

      if (row < guesses.value.length) {
        letter = guesses.value[row].letters[col]
        state = guesses.value[row].results[col]
      } else if (row === guesses.value.length && col < current.value.length) {
        letter = current.value[col]
        state = 'typing'
      }

      // 背景
      if (state === 'green') {
        ctx.fillStyle = accent
        ctx.save()
        ctx.shadowColor = accent
        ctx.shadowBlur = 10
        roundRect(x, y, cell, cell, 8)
        ctx.fill()
        ctx.restore()
      } else if (state === 'yellow') {
        ctx.fillStyle = '#fbbf24'
        ctx.save()
        ctx.shadowColor = '#fbbf24'
        ctx.shadowBlur = 8
        roundRect(x, y, cell, cell, 8)
        ctx.fill()
        ctx.restore()
      } else if (state === 'gray') {
        ctx.fillStyle = 'rgba(255,255,255,0.12)'
        roundRect(x, y, cell, cell, 8)
        ctx.fill()
      } else if (state === 'typing') {
        ctx.fillStyle = 'rgba(255,255,255,0.04)'
        roundRect(x, y, cell, cell, 8)
        ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'
        ctx.lineWidth = 2
        roundRect(x, y, cell, cell, 8)
        ctx.stroke()
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.03)'
        roundRect(x, y, cell, cell, 8)
        ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.1)'
        ctx.lineWidth = 1
        roundRect(x, y, cell, cell, 8)
        ctx.stroke()
      }

      // 字母
      if (letter) {
        ctx.fillStyle = state === 'green' || state === 'yellow' ? '#0b0b12' : 'rgba(255,255,255,0.9)'
        ctx.font = 'bold 26px var(--font-mono, monospace)'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(letter, x + cell / 2, y + cell / 2)
      }
    }
  }

  // 消息
  if (message.value) {
    ctx.fillStyle = '#f87171'
    ctx.font = 'bold 16px var(--font-body, sans-serif)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(message.value, W / 2, gy + MAX_GUESSES * (cell + gap) + 8)
  }

  // 虚拟键盘
  keyRects = []
  const kbY = gy + MAX_GUESSES * (cell + gap) + 36
  const kbGap = 5
  const keyH = 44
  let rowY = kbY

  for (const row of KEYBOARD_ROWS) {
    const keyW = row.length > 8 ? 36 : 40
    const totalW = row.length * keyW + (row.length - 1) * kbGap
    let rowX = (W - totalW) / 2

    for (const key of row) {
      const kw = key === 'ENTER' || key === 'BACK' ? keyW + 12 : keyW
      const color = key.length === 1 ? getKeyColor(key) : 'none'

      if (color === 'green') {
        ctx.fillStyle = accent
      } else if (color === 'yellow') {
        ctx.fillStyle = '#fbbf24'
      } else if (color === 'gray') {
        ctx.fillStyle = 'rgba(255,255,255,0.1)'
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.06)'
      }

      roundRect(rowX, rowY, kw, keyH, 6)
      ctx.fill()

      ctx.fillStyle = color === 'green' || color === 'yellow' ? '#0b0b12' : 'rgba(255,255,255,0.85)'
      ctx.font = key.length > 1 ? 'bold 11px var(--font-body, sans-serif)' : 'bold 16px var(--font-mono, monospace)'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(key === 'BACK' ? '⌫' : key, rowX + kw / 2, rowY + keyH / 2)

      keyRects.push({ key, x: rowX, y: rowY, w: kw, h: keyH })
      rowX += kw + kbGap
    }
    rowY += keyH + kbGap
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function winRate() {
  if (stats.value.played === 0) return 0
  return Math.round((stats.value.won / stats.value.played) * 100)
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
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="猜单词"
    :ratio="480 / 620"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#34d399"
    instructions="物理键盘或点击虚拟键盘输入 · Enter 提交"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">已猜 <b>{{ guesses.length }}/{{ MAX_GUESSES }}</b></span>
      <span class="gs-chip">胜率 <b>{{ winRate() }}%</b></span>
      <span class="gs-chip">连胜 <b>{{ stats.streak }}</b></span>
      <span class="gs-chip gs-chip--accent">最高连胜 <b>{{ stats.maxStreak }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointerDown" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在 6 次机会内猜出 5 位英文单词。每次提交后，字母会变色提示：</p>
        <ul>
          <li><span style="color:#34d399">绿色</span>：字母和位置都正确</li>
          <li><span style="color:#fbbf24">黄色</span>：字母存在但位置错误</li>
          <li><span style="color:rgba(255,255,255,0.5)">灰色</span>：字母不在单词中</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>物理键盘直接输入字母</li>
          <li><kbd>Enter</kbd> 提交猜测</li>
          <li><kbd>Backspace</kbd> 删除</li>
          <li>也可点击屏幕虚拟键盘</li>
        </ul>
        <h3>累计战绩</h3>
        <p class="gs-best">{{ stats.played }} 局 · {{ winRate() }}% 胜率</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">📝</div>
          <h2 class="gs-title">猜单词</h2>
          <p class="gs-sub">Wordle · 6 次机会猜出 5 字母单词</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">猜对了！</h2>
          <p class="gs-score">答案 <b>{{ answer }}</b></p>
          <p class="gs-sub">{{ guesses.length }} 次猜中 · 连胜 {{ stats.streak }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'lost'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">😢</div>
          <h2 class="gs-title gs-title--lose">机会用完</h2>
          <p class="gs-score">答案 <b>{{ answer }}</b></p>
          <p class="gs-sub">连胜中断 · 当前 {{ stats.streak }}</p>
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
