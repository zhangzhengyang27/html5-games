<template>
  <GameShell
    title="俄罗斯方块"
    :ratio="0.56"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'playing' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#4dd7ff"
    instructions="← → 移动 · ↑ 旋转 · ↓ 软降 · 空格 硬降 · 触屏用底部按键"
    @restart="startGame"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip"
        >分数 <b>{{ score }}</b></span
      >
      <span class="gs-chip"
        >等级 <b>{{ level }}</b></span
      >
      <span class="gs-chip"
        >消行 <b>{{ lines }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ best }}</b></span
      >
    </template>

    <div class="stage-wrap">
      <canvas ref="boardCanvasRef" class="board-canvas" />
      <!-- 触屏虚拟按键条：仅触屏设备显示（hover:none） -->
      <div class="touch-controls" aria-label="触屏操作按键">
        <div class="tc-group">
          <button
            type="button"
            class="tc-btn"
            aria-label="左移"
            @pointerdown.prevent="startHold(() => movePiece(-1))"
            @pointerup="endHold"
            @pointercancel="endHold"
            @pointerleave="endHold"
          >
            ←
          </button>
          <button
            type="button"
            class="tc-btn"
            aria-label="软降"
            @pointerdown.prevent="startHold(softDrop)"
            @pointerup="endHold"
            @pointercancel="endHold"
            @pointerleave="endHold"
          >
            ↓
          </button>
          <button
            type="button"
            class="tc-btn"
            aria-label="右移"
            @pointerdown.prevent="startHold(() => movePiece(1))"
            @pointerup="endHold"
            @pointercancel="endHold"
            @pointerleave="endHold"
          >
            →
          </button>
        </div>
        <div class="tc-group">
          <button
            type="button"
            class="tc-btn tc-btn--accent"
            aria-label="旋转"
            @click="rotatePiece"
          >
            ⟳
          </button>
          <button type="button" class="tc-btn tc-btn--accent" aria-label="硬降" @click="hardDrop">
            ⤓
          </button>
        </div>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>下一块</h3>
        <canvas ref="previewCanvasRef" class="preview-canvas" />
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> 移动 · <kbd>↑</kbd> 旋转</li>
          <li><kbd>↓</kbd> 软降 · <kbd>空格</kbd> 硬降</li>
          <li><kbd>P</kbd> 暂停 / 继续</li>
          <li>触屏：底部虚拟按键，方向键可长按连发</li>
        </ul>
        <h3>用时</h3>
        <p>{{ formattedTime }}</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🟦</div>
          <h2 class="gs-title">俄罗斯方块</h2>
          <p class="gs-sub">经典方块 · 消行得分</p>
          <button class="gs-btn" type="button" @click="startGame">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="togglePause">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">
            得分 <b>{{ score }}</b> · 消 {{ lines }} 行
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="startGame">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useAnimationLoop } from '@/composables/useAnimationLoop'
import { useGameAudio } from '@/composables/useGameAudio'

const { play, unlock } = useGameAudio()

const COLS = 10
const ROWS = 20
const BLOCK_SIZE = 28
const PREVIEW_SIZE = 18
const BEST_KEY = 'h5g:tetris-game-best'

const SHAPES = {
  I: { color: '#4dd7ff', rotations: [[[1, 1, 1, 1]], [[1], [1], [1], [1]]] },
  O: {
    color: '#ffd84d',
    rotations: [
      [
        [1, 1],
        [1, 1],
      ],
    ],
  },
  T: {
    color: '#b072ff',
    rotations: [
      [
        [0, 1, 0],
        [1, 1, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [1, 0],
      ],
      [
        [1, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 1],
        [1, 1],
        [0, 1],
      ],
    ],
  },
  S: {
    color: '#5de18a',
    rotations: [
      [
        [0, 1, 1],
        [1, 1, 0],
      ],
      [
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ],
  },
  Z: {
    color: '#ff6f7d',
    rotations: [
      [
        [1, 1, 0],
        [0, 1, 1],
      ],
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
    ],
  },
  J: {
    color: '#5b8cff',
    rotations: [
      [
        [1, 0, 0],
        [1, 1, 1],
      ],
      [
        [1, 1],
        [1, 0],
        [1, 0],
      ],
      [
        [1, 1, 1],
        [0, 0, 1],
      ],
      [
        [0, 1],
        [0, 1],
        [1, 1],
      ],
    ],
  },
  L: {
    color: '#ff9c45',
    rotations: [
      [
        [0, 0, 1],
        [1, 1, 1],
      ],
      [
        [1, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [1, 1, 1],
        [1, 0, 0],
      ],
      [
        [1, 1],
        [0, 1],
        [0, 1],
      ],
    ],
  },
}
const SHAPE_KEYS = Object.keys(SHAPES)

const boardCanvasRef = ref(null)
const previewCanvasRef = ref(null)
const score = ref(0)
const level = ref(1)
const lines = ref(0)
const elapsedSeconds = ref(0)
const best = ref(readBest())
const status = ref('idle') // idle | playing | paused | over
const newRecord = ref(false)

let boardCtx = null
let previewCtx = null
let board = createEmptyBoard()
let currentPiece = null
let nextPiece = null
let dropAccumulator = 0
let lastTimestamp = 0
let secondAccumulator = 0
const { startLoop, stopLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const formattedTime = computed(() => {
  const m = String(Math.floor(elapsedSeconds.value / 60)).padStart(2, '0')
  const s = String(elapsedSeconds.value % 60).padStart(2, '0')
  return `${m}:${s}`
})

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
function createEmptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null))
}
function cloneRotation(rotation) {
  return rotation.map((row) => [...row])
}
function createPiece(type = SHAPE_KEYS[Math.floor(Math.random() * SHAPE_KEYS.length)]) {
  const shape = SHAPES[type]
  const matrix = cloneRotation(shape.rotations[0])
  return {
    type,
    color: shape.color,
    rotations: shape.rotations.map(cloneRotation),
    rotationIndex: 0,
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: 0,
  }
}
function resetGameState() {
  board = createEmptyBoard()
  score.value = 0
  level.value = 1
  lines.value = 0
  elapsedSeconds.value = 0
  newRecord.value = false
  dropAccumulator = 0
  secondAccumulator = 0
  currentPiece = createPiece()
  nextPiece = createPiece()
}
function getDropInterval() {
  return Math.max(140, 760 - (level.value - 1) * 60)
}
function drawCell(ctx, x, y, color, blockSize) {
  const px = x * blockSize
  const py = y * blockSize
  ctx.fillStyle = color
  ctx.fillRect(px + 1, py + 1, blockSize - 2, blockSize - 2)
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(px + 3, py + 3, blockSize - 10, 5)
}
function drawBoard() {
  if (!boardCtx) return
  const width = COLS * BLOCK_SIZE
  const height = ROWS * BLOCK_SIZE
  boardCtx.clearRect(0, 0, width, height)
  boardCtx.fillStyle = '#0b1020'
  boardCtx.fillRect(0, 0, width, height)
  boardCtx.strokeStyle = 'rgba(103, 122, 168, 0.16)'
  boardCtx.lineWidth = 1
  for (let y = 0; y <= ROWS; y++) {
    boardCtx.beginPath()
    boardCtx.moveTo(0, y * BLOCK_SIZE)
    boardCtx.lineTo(width, y * BLOCK_SIZE)
    boardCtx.stroke()
  }
  for (let x = 0; x <= COLS; x++) {
    boardCtx.beginPath()
    boardCtx.moveTo(x * BLOCK_SIZE, 0)
    boardCtx.lineTo(x * BLOCK_SIZE, height)
    boardCtx.stroke()
  }
  // 落点投影（ghost）
  if (currentPiece) {
    let ghostY = 0
    while (isValidPosition(currentPiece, 0, ghostY + 1)) ghostY++
    boardCtx.globalAlpha = 0.18
    currentPiece.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value)
          drawCell(
            boardCtx,
            currentPiece.x + x,
            currentPiece.y + y + ghostY,
            currentPiece.color,
            BLOCK_SIZE
          )
      })
    })
    boardCtx.globalAlpha = 1
    currentPiece.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value)
          drawCell(boardCtx, currentPiece.x + x, currentPiece.y + y, currentPiece.color, BLOCK_SIZE)
      })
    })
  }
}
function drawPreview() {
  if (!previewCtx || !nextPiece) return
  previewCtx.clearRect(0, 0, 120, 120)
  previewCtx.fillStyle = '#0b1020'
  previewCtx.fillRect(0, 0, 120, 120)
  const matrix = nextPiece.rotations[0]
  const offsetX = Math.floor((120 - matrix[0].length * PREVIEW_SIZE) / 2 / PREVIEW_SIZE)
  const offsetY = Math.floor((120 - matrix.length * PREVIEW_SIZE) / 2 / PREVIEW_SIZE)
  matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value) drawCell(previewCtx, offsetX + x, offsetY + y, nextPiece.color, PREVIEW_SIZE)
    })
  })
}
function isValidPosition(piece, offsetX = 0, offsetY = 0, matrix = piece.matrix) {
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue
      const nextX = piece.x + x + offsetX
      const nextY = piece.y + y + offsetY
      if (nextX < 0 || nextX >= COLS || nextY >= ROWS) return false
      if (nextY >= 0 && board[nextY][nextX]) return false
    }
  }
  return true
}
function mergePiece() {
  currentPiece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (!value) return
      const boardY = currentPiece.y + y
      if (boardY < 0) return
      board[boardY][currentPiece.x + x] = currentPiece.color
    })
  })
}
function clearLines() {
  let cleared = 0
  for (let y = ROWS - 1; y >= 0; y--) {
    if (board[y].every(Boolean)) {
      board.splice(y, 1)
      board.unshift(Array(COLS).fill(null))
      cleared++
      y++
    }
  }
  if (!cleared) return
  const prevLevel = level.value
  lines.value += cleared
  score.value += [0, 100, 300, 500, 800][cleared] * level.value
  level.value = 1 + Math.floor(lines.value / 10)
  play(cleared >= 4 ? 'win' : 'score')
  if (level.value > prevLevel) play('coin')
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
}
function spawnNextPiece() {
  currentPiece = nextPiece
  currentPiece.x = Math.floor((COLS - currentPiece.matrix[0].length) / 2)
  currentPiece.y = 0
  currentPiece.rotationIndex = 0
  currentPiece.matrix = cloneRotation(currentPiece.rotations[0])
  nextPiece = createPiece()
  if (!isValidPosition(currentPiece)) endGame()
}
function lockPiece() {
  mergePiece()
  play('block')
  clearLines()
  if (status.value === 'over') return
  spawnNextPiece()
  drawBoard()
  drawPreview()
}
function dropPiece() {
  if (!currentPiece || status.value !== 'playing') return
  if (isValidPosition(currentPiece, 0, 1)) {
    currentPiece.y += 1
    return
  }
  lockPiece()
}
function hardDrop() {
  if (!currentPiece || status.value !== 'playing') return
  while (isValidPosition(currentPiece, 0, 1)) {
    currentPiece.y += 1
    score.value += 2
  }
  play('hit')
  lockPiece()
}
function movePiece(direction) {
  if (status.value !== 'playing' || !currentPiece) return
  if (isValidPosition(currentPiece, direction, 0)) {
    currentPiece.x += direction
    play('move')
    drawBoard()
  }
}
function rotatePiece() {
  if (status.value !== 'playing' || !currentPiece) return
  const nextIndex = (currentPiece.rotationIndex + 1) % currentPiece.rotations.length
  const rotated = currentPiece.rotations[nextIndex]
  for (const kick of [0, -1, 1, -2, 2]) {
    if (isValidPosition(currentPiece, kick, 0, rotated)) {
      currentPiece.rotationIndex = nextIndex
      currentPiece.matrix = cloneRotation(rotated)
      currentPiece.x += kick
      play('select')
      drawBoard()
      return
    }
  }
}
function togglePause() {
  if (status.value === 'playing') status.value = 'paused'
  else if (status.value === 'paused') {
    status.value = 'playing'
    lastTimestamp = 0
    play('click')
  }
}
function startGame() {
  unlock()
  resetGameState()
  status.value = 'playing'
  lastTimestamp = 0
  drawBoard()
  drawPreview()
  startLoop(loop)
  play('start')
}
function endGame() {
  status.value = 'over'
  stopLoop()
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}
function loop(timestamp) {
  if (status.value === 'over') return
  if (status.value === 'paused') {
    lastTimestamp = 0
    return
  }
  if (!lastTimestamp) lastTimestamp = timestamp
  const delta = timestamp - lastTimestamp
  lastTimestamp = timestamp
  dropAccumulator += delta
  secondAccumulator += delta
  if (secondAccumulator >= 1000) {
    elapsedSeconds.value += Math.floor(secondAccumulator / 1000)
    secondAccumulator %= 1000
  }
  if (dropAccumulator >= getDropInterval()) {
    dropPiece()
    dropAccumulator = 0
  }
  drawBoard()
}
function handleKeydown(event) {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key))
    event.preventDefault()
  if (event.key === 'Enter' && (status.value === 'idle' || status.value === 'over')) {
    startGame()
    return
  }
  if (status.value !== 'playing') {
    if (event.key === 'p' || event.key === 'P') togglePause()
    return
  }
  switch (event.key) {
    case 'ArrowLeft':
      movePiece(-1)
      break
    case 'ArrowRight':
      movePiece(1)
      break
    case 'ArrowUp':
      rotatePiece()
      break
    case 'ArrowDown':
      softDrop()
      break
    case ' ':
      hardDrop()
      break
    case 'p':
    case 'P':
      togglePause()
      break
  }
}

// ─── 触屏：软降一步（供虚拟按键与键盘共用） ───
function softDrop() {
  dropPiece()
  dropAccumulator = 0
}

// ─── 触屏：按住重复触发（移动 / 软降），抬手停止 ───
let holdTimer = 0

function startHold(action) {
  unlock()
  action()
  window.clearInterval(holdTimer)
  holdTimer = window.setInterval(action, 110)
}

function endHold() {
  window.clearInterval(holdTimer)
  holdTimer = 0
}

onMounted(() => {
  const boardCanvas = boardCanvasRef.value
  const previewCanvas = previewCanvasRef.value
  const dpr = window.devicePixelRatio || 1
  boardCanvas.width = COLS * BLOCK_SIZE * dpr
  boardCanvas.height = ROWS * BLOCK_SIZE * dpr
  previewCanvas.width = 120 * dpr
  previewCanvas.height = 120 * dpr
  boardCtx = boardCanvas.getContext('2d')
  previewCtx = previewCanvas.getContext('2d')
  boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
  previewCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
  resetGameState()
  drawBoard()
  drawPreview()
  registerTargetEvent(window, 'keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.clearInterval(holdTimer)
  holdTimer = 0
})
</script>

<style scoped>
.stage-wrap {
  position: relative;
  width: 100%;
  height: 100%;
}
.board-canvas {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: var(--radius);
}
.preview-canvas {
  display: block;
  width: 120px;
  height: 120px;
  border-radius: 14px;
  background: #0b1020;
}

/* ─── 触屏虚拟按键条（hover:none 才显示） ─── */
.touch-controls {
  display: none;
}

@media (hover: none) {
  .touch-controls {
    position: absolute;
    bottom: var(--space-3);
    left: 0;
    right: 0;
    z-index: 6;
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0 var(--space-3);
    pointer-events: none;
  }

  .tc-group {
    display: flex;
    gap: var(--space-2);
    pointer-events: auto;
  }

  .tc-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 52px;
    height: 52px;
    border-radius: var(--radius-lg);
    border: 1px solid rgb(var(--color-border-glass-rgb) / 0.25);
    background: rgb(var(--color-surface-rgb) / 0.66);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: rgb(var(--color-text-rgb) / 0.9);
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    transition:
      background var(--duration-fast) var(--ease-out),
      color var(--duration-fast) var(--ease-out);
  }

  .tc-btn:active {
    background: rgb(var(--color-primary-rgb) / 0.24);
    color: rgb(var(--color-primary-rgb));
  }

  .tc-btn--accent {
    border-color: rgb(77 215 255 / 0.4);
    color: #4dd7ff;
  }

  .tc-btn--accent:active {
    background: rgb(77 215 255 / 0.22);
  }
}
</style>
