<template>
  <GameShell
    title="接水管"
    :ratio="2"
    :show-restart="true"
    accent="#2dd4bf"
    instructions="点击水管旋转方向，让水流从水泵连通到终点"
    @restart="restartRun"
  >
    <template #hud>
      <span class="gs-chip"
        >关卡 <b>{{ level }}</b></span
      >
      <span class="gs-chip"
        >步数 <b>{{ moves }}</b></span
      >
      <span class="gs-chip"
        >用时 <b>{{ seconds }}s</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最佳步数 <b>{{ bestMoves || '—' }}</b></span
      >
    </template>

    <div class="pipe-wrap">
      <div class="grid" :class="{ 'is-win': justWon }">
        <button
          v-for="cell in board"
          :key="cell.id"
          class="cell"
          :class="{ wet: cell.wet, locked: cell.locked, empty: cell.type === 'empty' }"
          @click="rotateCell(cell)"
        >
          <!-- 管道图形属于游戏可视化内容（非 UI 图标），使用内联 SVG 绘制 -->
          <svg viewBox="0 0 100 100" class="pipe">
            <g :transform="`rotate(${cell.rotation * 90} 50 50)`">
              <template v-if="cell.type === 'straight'">
                <path d="M50 8 L50 92" />
              </template>
              <template v-else-if="cell.type === 'corner'">
                <path d="M50 50 L50 92" />
                <path d="M50 50 L92 50" />
              </template>
              <template v-else-if="cell.type === 'source'">
                <path d="M50 50 L50 92" />
                <circle cx="50" cy="26" r="20" class="pump" />
              </template>
              <template v-else-if="cell.type === 'sink'">
                <path d="M50 8 L50 50" />
                <path d="M38 50 Q50 72 62 50" class="sink" />
              </template>
            </g>
          </svg>
        </button>
      </div>
      <p class="hint" :class="statusKind">{{ statusText }}</p>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>
          点击任意水管旋转
          90°，把水泵（左上）与终点（右下）用管道连通。水流会实时检测，连通即过关并进入下一关。
        </p>
        <h3>计分</h3>
        <ul>
          <li>步数越少越聪明</li>
          <li>每关记录最佳步数</li>
        </ul>
        <h3>最佳步数</h3>
        <p class="gs-best">{{ bestMoves || '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔧</div>
          <h2 class="gs-title">接水管</h2>
          <p class="gs-sub">旋转管道，连通水流</p>
          <button class="gs-btn" type="button" @click="restartRun">开始游戏</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { ref, onBeforeUnmount } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:connect-pipe-game-best'
const rows = 4
const cols = 8

const layouts = [
  [
    { row: 0, col: 0, style: 'straight' },
    { row: 1, col: 0, style: 'straight' },
    { row: 2, col: 0, style: 'straight' },
    { row: 3, col: 0, style: 'corner' },
    { row: 3, col: 1, style: 'corner' },
    { row: 2, col: 1, style: 'corner' },
    { row: 2, col: 2, style: 'straight' },
    { row: 2, col: 3, style: 'straight' },
    { row: 2, col: 4, style: 'straight' },
    { row: 2, col: 5, style: 'straight' },
    { row: 2, col: 6, style: 'straight' },
    { row: 2, col: 7, style: 'corner' },
    { row: 3, col: 7, style: 'straight' },
  ],
  [
    { row: 0, col: 0, style: 'straight' },
    { row: 1, col: 0, style: 'straight' },
    { row: 2, col: 0, style: 'corner' },
    { row: 2, col: 1, style: 'corner' },
    { row: 1, col: 1, style: 'corner' },
    { row: 1, col: 2, style: 'corner' },
    { row: 2, col: 2, style: 'corner' },
    { row: 2, col: 3, style: 'straight' },
    { row: 2, col: 4, style: 'straight' },
    { row: 2, col: 5, style: 'straight' },
    { row: 2, col: 6, style: 'corner' },
    { row: 1, col: 6, style: 'corner' },
    { row: 1, col: 7, style: 'corner' },
    { row: 2, col: 7, style: 'straight' },
    { row: 3, col: 7, style: 'straight' },
  ],
  [
    { row: 0, col: 0, style: 'straight' },
    { row: 1, col: 0, style: 'straight' },
    { row: 2, col: 0, style: 'straight' },
    { row: 3, col: 0, style: 'corner' },
    { row: 3, col: 1, style: 'corner' },
    { row: 2, col: 1, style: 'straight' },
    { row: 1, col: 1, style: 'corner' },
    { row: 1, col: 2, style: 'straight' },
    { row: 1, col: 3, style: 'straight' },
    { row: 1, col: 4, style: 'straight' },
    { row: 1, col: 5, style: 'corner' },
    { row: 2, col: 5, style: 'corner' },
    { row: 2, col: 6, style: 'straight' },
    { row: 2, col: 7, style: 'corner' },
    { row: 3, col: 7, style: 'straight' },
  ],
]

const deltas = [
  { row: -1, col: 0 },
  { row: 0, col: 1 },
  { row: 1, col: 0 },
  { row: 0, col: -1 },
]
const opposite = (d) => (d + 2) % 4
const getIndex = (r, c) => r * cols + c
const getDirection = (from, to) =>
  to.row < from.row ? 0 : to.col > from.col ? 1 : to.row > from.row ? 2 : 3

const board = ref([])
const status = ref('idle')
const level = ref(1)
const moves = ref(0)
const seconds = ref(0)
const bestMoves = ref(readBest())
const statusText = ref('点击水管旋转方向，让水流连通到终点。')
const statusKind = ref('idle')
const justWon = ref(false)

let timer = 0
let winTimer = 0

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
function getConnectors(cell) {
  if (cell.type === 'empty') return []
  if (cell.type === 'straight') return [0, 2].map((v) => (v + cell.rotation) % 4)
  if (cell.type === 'corner') return [1, 2].map((v) => (v + cell.rotation) % 4)
  return cell.baseConnectors.map((v) => (v + cell.rotation) % 4)
}
function makeBoard() {
  return Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols)
    const col = i % cols
    return {
      id: `${row}-${col}`,
      row,
      col,
      type: 'empty',
      rotation: 0,
      wet: false,
      locked: false,
      baseConnectors: [],
    }
  })
}
function newBoard() {
  const cells = makeBoard()
  const layout = layouts[Math.floor(Math.random() * layouts.length)]
  layout.forEach((item, index) => {
    const cell = cells[getIndex(item.row, item.col)]
    const prev = layout[index - 1]
    const next = layout[index + 1]
    if (index === 0 && next) {
      cell.type = 'source'
      cell.baseConnectors = [getDirection(item, next)]
      cell.locked = true
    } else if (index === layout.length - 1 && prev) {
      cell.type = 'sink'
      cell.baseConnectors = [getDirection(item, prev)]
      cell.locked = true
    } else {
      cell.type = item.style
    }
    cell.rotation = cell.locked ? 0 : Math.floor(Math.random() * 4)
  })
  cells.forEach((cell) => {
    if (cell.type === 'empty' && Math.random() > 0.38) {
      cell.type = Math.random() > 0.5 ? 'straight' : 'corner'
      cell.rotation = Math.floor(Math.random() * 4)
    }
  })
  board.value = cells
}
function startTimer() {
  stopTimer()
  timer = window.setInterval(() => (seconds.value += 1), 1000)
}
function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = 0
  }
}
function restartRun() {
  unlock()
  window.clearTimeout(winTimer)
  winTimer = 0
  level.value = 1
  moves.value = 0
  seconds.value = 0
  status.value = 'playing'
  statusText.value = '点击水管旋转方向，让水流连通到终点。'
  statusKind.value = 'idle'
  newBoard()
  startTimer()
  play('start')
}
function rotateCell(cell) {
  if (status.value !== 'playing' || cell.locked || cell.type === 'empty') return
  cell.rotation = (cell.rotation + 1) % 4
  moves.value += 1
  play('click')
  const connected = runWater()
  if (connected) {
    justWon.value = true
    play('win')
    statusText.value = `连通成功！用时 ${seconds.value}s`
    statusKind.value = 'success'
    if (!bestMoves.value || moves.value < bestMoves.value) {
      bestMoves.value = moves.value
      writeBest(moves.value)
    }
    window.clearTimeout(winTimer)
    winTimer = window.setTimeout(() => {
      winTimer = 0
      justWon.value = false
      level.value += 1
      moves.value = 0
      seconds.value = 0
      statusText.value = `第 ${level.value} 关，继续接水管。`
      statusKind.value = 'idle'
      newBoard()
      startTimer()
    }, 900)
  } else {
    statusText.value = '水流还没通，继续旋转调整。'
    statusKind.value = 'idle'
  }
}
function runWater() {
  board.value.forEach((c) => (c.wet = false))
  const source = board.value.find((c) => c.type === 'source')
  if (!source) return false
  source.wet = true
  let current = source
  let exit = getConnectors(source)[0]
  const visited = new Set([source.id])
  for (let steps = 0; steps < rows * cols; steps++) {
    const d = deltas[exit]
    const nr = current.row + d.row
    const nc = current.col + d.col
    if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) return false
    const nextCell = board.value[getIndex(nr, nc)]
    const nextConnectors = getConnectors(nextCell)
    const entry = opposite(exit)
    if (!nextConnectors.includes(entry)) return false
    nextCell.wet = true
    if (nextCell.type === 'sink') return true
    const nextExit = nextConnectors.find((dir) => dir !== entry)
    if (nextExit === undefined || visited.has(nextCell.id)) return false
    visited.add(nextCell.id)
    current = nextCell
    exit = nextExit
  }
  return false
}

newBoard()
onBeforeUnmount(() => {
  stopTimer()
  window.clearTimeout(winTimer)
  winTimer = 0
})
</script>

<style scoped>
.pipe-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  height: 100%;
  padding: var(--space-4);
  box-sizing: border-box;
}
.grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  grid-template-rows: repeat(4, minmax(0, 1fr));
  gap: 10px;
  padding: 16px;
  border-radius: var(--radius-lg);
  background: linear-gradient(145deg, #0f172a 0%, #1e293b 100%);
  transition: box-shadow 0.3s var(--ease-out);
}
.grid.is-win {
  box-shadow:
    0 0 0 3px #2dd4bf,
    0 0 40px rgba(45, 212, 191, 0.5);
}
.cell {
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
  transition:
    transform 0.16s var(--ease-out),
    background-color 0.16s var(--ease-out);
}
.cell:hover {
  transform: translateY(-1px);
  background: rgba(255, 255, 255, 0.12);
}
.cell.locked {
  cursor: default;
}
.cell.empty {
  opacity: 0.5;
}
.cell.wet {
  background: rgba(45, 212, 191, 0.22);
}
.pipe {
  width: 100%;
  height: 100%;
}
.pipe path,
.pipe circle {
  fill: none;
  stroke: #cbd5e1;
  stroke-width: 16;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.wet .pipe path,
.wet .pipe circle {
  stroke: #2dd4bf;
}
.pipe .pump {
  fill: rgba(148, 163, 184, 0.2);
}
.pipe .sink {
  stroke-width: 10;
}
.hint {
  margin: 0;
  text-align: center;
  font-size: 0.875rem;
  color: rgb(var(--color-text-secondary-rgb));
}
.hint.success {
  color: #2dd4bf;
  font-weight: 600;
}
</style>
