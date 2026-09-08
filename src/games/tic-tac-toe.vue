<script setup>
/**
 * 井字棋（Tic-Tac-Toe）
 * 3x3 棋盘，轮流落子，三子连线获胜。
 * 支持双人对战和人机对战（简单=随机，困难=minimax 不可击败）。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const SCORE_KEY = 'h5g:tic-tac-toe-score'
const W = 480
const H = 480

const MODES = [
  { name: '双人对战', value: 'pvp' },
  { name: '人机·简单', value: 'easy' },
  { name: '人机·困难', value: 'hard' },
]

const canvasRef = ref(null)
const modeIndex = ref(2)
const status = ref('idle') // idle | running | over
const board = ref(Array(9).fill(null))
const currentPlayer = ref('X')
const winner = ref(null)
const winLine = ref(null)
const scores = ref(readScores())
const aiThinking = ref(false)

let ctx = null
let aiTimer = 0

function readScores() {
  try {
    const raw = localStorage.getItem(SCORE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ignore */
  }
  return { X: 0, O: 0, draw: 0 }
}
function writeScores(v) {
  try {
    localStorage.setItem(SCORE_KEY, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

function currentMode() {
  return MODES[modeIndex.value].value
}

function isAiTurn() {
  const mode = currentMode()
  if (mode === 'pvp') return false
  // AI 总是 O
  return currentPlayer.value === 'O'
}

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // 行
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // 列
  [0, 4, 8], [2, 4, 6], // 对角线
]

function checkWinner(b) {
  for (const line of WIN_LINES) {
    const [a, c, d] = line
    if (b[a] && b[a] === b[c] && b[a] === b[d]) {
      return { player: b[a], line }
    }
  }
  if (b.every((cell) => cell !== null)) {
    return { player: 'draw', line: null }
  }
  return null
}

// ─── Minimax AI ───
function minimax(b, player, depth) {
  const result = checkWinner(b)
  if (result) {
    if (result.player === 'O') return 10 - depth // AI 赢
    if (result.player === 'X') return depth - 10 // 玩家赢
    return 0 // 平局
  }

  if (player === 'O') {
    let best = -Infinity
    for (let i = 0; i < 9; i++) {
      if (b[i] === null) {
        b[i] = 'O'
        best = Math.max(best, minimax(b, 'X', depth + 1))
        b[i] = null
      }
    }
    return best
  } else {
    let best = Infinity
    for (let i = 0; i < 9; i++) {
      if (b[i] === null) {
        b[i] = 'X'
        best = Math.min(best, minimax(b, 'O', depth + 1))
        b[i] = null
      }
    }
    return best
  }
}

function bestMove() {
  let bestScore = -Infinity
  let move = -1
  const b = [...board.value]
  for (let i = 0; i < 9; i++) {
    if (b[i] === null) {
      b[i] = 'O'
      const score = minimax(b, 'X', 0)
      b[i] = null
      if (score > bestScore) {
        bestScore = score
        move = i
      }
    }
  }
  return move
}

function randomMove() {
  const empty = []
  for (let i = 0; i < 9; i++) {
    if (board.value[i] === null) empty.push(i)
  }
  return empty[Math.floor(Math.random() * empty.length)]
}

function aiMove() {
  const mode = currentMode()
  let move
  if (mode === 'hard') {
    move = bestMove()
  } else {
    move = randomMove()
  }
  if (move >= 0) {
    placePiece(move)
  }
}

function placePiece(idx) {
  if (status.value !== 'running') return
  if (board.value[idx] !== null) return
  const newBoard = [...board.value]
  newBoard[idx] = currentPlayer.value
  board.value = newBoard
  play('click')

  const result = checkWinner(newBoard)
  if (result) {
    winner.value = result.player
    winLine.value = result.line
    status.value = 'over'
    const s = { ...scores.value }
    if (result.player === 'draw') {
      s.draw++
      play('error')
    } else {
      s[result.player]++
      play('win')
    }
    scores.value = s
    writeScores(s)
  } else {
    currentPlayer.value = currentPlayer.value === 'X' ? 'O' : 'X'
    // 如果轮到 AI，延迟落子
    if (isAiTurn()) {
      aiThinking.value = true
      aiTimer = setTimeout(() => {
        aiThinking.value = false
        aiMove()
      }, 400)
    }
  }
  draw()
}

function start() {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = 0 }
  unlock()
  board.value = Array(9).fill(null)
  currentPlayer.value = 'X'
  winner.value = null
  winLine.value = null
  aiThinking.value = false
  status.value = 'running'
  play('start')
  draw()
}

function restart() {
  start()
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running') return
  if (aiThinking.value) return
  if (isAiTurn()) return

  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  const pad = 40
  const cell = (W - pad * 2) / 3
  const gx = pad
  const gy = (H - cell * 3) / 2

  if (x < gx || x >= gx + cell * 3 || y < gy || y >= gy + cell * 3) return

  const col = Math.floor((x - gx) / cell)
  const row = Math.floor((y - gy) / cell)
  const idx = row * 3 + col
  if (idx < 0 || idx >= 9) return

  placePiece(idx)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const pad = 40
  const cell = (W - pad * 2) / 3
  const gx = pad
  const gy = (H - cell * 3) / 2
  const gap = cell * 0.04

  // 棋盘格子背景
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const x = gx + c * cell + gap / 2
      const y = gy + r * cell + gap / 2
      const s = cell - gap
      ctx.fillStyle = 'rgba(255,255,255,0.03)'
      roundRect(x, y, s, s, cell * 0.08)
      ctx.fill()
    }
  }

  // 网格线
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.lineWidth = 2
  for (let i = 1; i < 3; i++) {
    ctx.beginPath()
    ctx.moveTo(gx + i * cell, gy + 8)
    ctx.lineTo(gx + i * cell, gy + cell * 3 - 8)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(gx + 8, gy + i * cell)
    ctx.lineTo(gx + cell * 3 - 8, gy + i * cell)
    ctx.stroke()
  }

  // 棋子
  for (let i = 0; i < 9; i++) {
    const piece = board.value[i]
    if (!piece) continue
    const r = Math.floor(i / 3)
    const c = i % 3
    const cx = gx + c * cell + cell / 2
    const cy = gy + r * cell + cell / 2
    const isWin = winLine.value && winLine.value.includes(i)

    if (piece === 'X') {
      ctx.save()
      ctx.strokeStyle = isWin ? '#34d399' : '#f472b6'
      ctx.lineWidth = cell * 0.1
      ctx.lineCap = 'round'
      ctx.shadowColor = isWin ? '#34d399' : '#f472b6'
      ctx.shadowBlur = isWin ? 20 : 10
      const off = cell * 0.25
      ctx.beginPath()
      ctx.moveTo(cx - off, cy - off)
      ctx.lineTo(cx + off, cy + off)
      ctx.moveTo(cx + off, cy - off)
      ctx.lineTo(cx - off, cy + off)
      ctx.stroke()
      ctx.restore()
    } else {
      ctx.save()
      ctx.strokeStyle = isWin ? '#34d399' : '#60a5fa'
      ctx.lineWidth = cell * 0.1
      ctx.shadowColor = isWin ? '#34d399' : '#60a5fa'
      ctx.shadowBlur = isWin ? 20 : 10
      ctx.beginPath()
      ctx.arc(cx, cy, cell * 0.25, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  // 获胜连线
  if (winLine.value && winner.value !== 'draw') {
    const first = winLine.value[0]
    const last = winLine.value[2]
    const r1 = Math.floor(first / 3)
    const c1 = first % 3
    const r2 = Math.floor(last / 3)
    const c2 = last % 3
    const x1 = gx + c1 * cell + cell / 2
    const y1 = gy + r1 * cell + cell / 2
    const x2 = gx + c2 * cell + cell / 2
    const y2 = gy + r2 * cell + cell / 2

    ctx.save()
    ctx.strokeStyle = '#34d399'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.shadowColor = '#34d399'
    ctx.shadowBlur = 15
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.restore()
  }

  // 当前回合提示
  if (status.value === 'running' && !aiThinking.value) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.font = '14px var(--font-body, sans-serif)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    const label = isAiTurn() ? 'AI 思考中…' : `${currentPlayer.value} 的回合`
    ctx.fillText(label, W / 2, H - 12)
  }
  if (aiThinking.value) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.font = '14px var(--font-body, sans-serif)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText('AI 思考中…', W / 2, H - 12)
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function resetScores() {
  scores.value = { X: 0, O: 0, draw: 0 }
  writeScores(scores.value)
  play('click')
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
  if (aiTimer) clearTimeout(aiTimer)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="井字棋"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#f472b6"
    instructions="点击空格落子 · 三子连线获胜"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">X <b>{{ scores.X }}</b></span>
      <span class="gs-chip">平局 <b>{{ scores.draw }}</b></span>
      <span class="gs-chip">O <b>{{ scores.O }}</b></span>
      <span class="gs-chip gs-chip--accent">{{ MODES[modeIndex].name }}</span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointerDown" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>轮流在 3x3 棋盘上落子，率先将三子连成一线（横、竖或对角线）即获胜。X 先手。</p>
        <h3>模式</h3>
        <ul>
          <li><b>双人对战</b>：两人轮流操作</li>
          <li><b>人机·简单</b>：AI 随机落子</li>
          <li><b>人机·困难</b>：Minimax 算法，不可击败</li>
        </ul>
        <h3>累计比分</h3>
        <p class="gs-best">X {{ scores.X }} : {{ scores.O }} O</p>
        <p style="font-size:0.75rem;color:rgba(255,255,255,0.4)">平局 {{ scores.draw }} 局</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⭕</div>
          <h2 class="gs-title">井字棋</h2>
          <p class="gs-sub">Tic-Tac-Toe · 三子连线获胜</p>
          <div class="gs-btns">
            <select v-model="modeIndex" class="ttt-select" @change="play('click')">
              <option v-for="(m, i) in MODES" :key="i" :value="i">{{ m.name }}</option>
            </select>
          </div>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">{{ winner === 'draw' ? '🤝' : '🎉' }}</div>
          <h2 class="gs-title" :class="winner === 'draw' ? '' : 'gs-title--win'">
            {{ winner === 'draw' ? '平局！' : `${winner} 获胜！` }}
          </h2>
          <p class="gs-score">X <b>{{ scores.X }}</b> : <b>{{ scores.O }}</b> O</p>
          <p class="gs-sub">平局 {{ scores.draw }} 局</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="start">再来一局</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="resetScores">重置比分</button>
          </div>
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
.ttt-select {
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.18);
  color: rgb(var(--color-text-rgb));
  font-size: 0.875rem;
  cursor: pointer;
  outline: none;
}
</style>
