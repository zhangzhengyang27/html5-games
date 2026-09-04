<template>
  <GameShell
    title="2048"
    :ratio="1"
    :show-restart="status !== 'idle'"
    accent="#f59e0b"
    instructions="方向键 / 屏幕按键 / 手指滑动合并 · 合成 2048 及以上"
    @restart="startGame"
  >
    <template #hud>
      <span class="gs-chip"
        >分数 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ bestScore }}</b></span
      >
      <span class="gs-chip"
        >步数 <b>{{ moveCount }}</b></span
      >
    </template>

    <div class="board-area" @touchstart.passive="onSwipeStart" @touchend.prevent="onSwipeEnd">
      <div class="board" :class="{ shaking: boardShaking }" :style="boardStyle">
        <div
          v-for="cell in backgroundCells"
          :key="cell.key"
          class="board-cell"
          :style="{ gridColumn: cell.col + 1, gridRow: cell.row + 1 }"
        />
        <transition-group name="tile-pop" tag="div" class="tile-layer">
          <div
            v-for="tile in tiles"
            :key="tile.id"
            class="tile"
            :class="[`value-${tile.value}`, { newborn: tile.isNew }]"
            :style="tileStyle(tile)"
          >
            {{ tile.value }}
          </div>
        </transition-group>
      </div>

      <div class="control-pad">
        <button class="pad-btn" aria-label="向上移动" @click="move('up')">↑</button>
        <div class="pad-row">
          <button class="pad-btn" aria-label="向左移动" @click="move('left')">←</button>
          <button class="pad-btn" aria-label="向下移动" @click="move('down')">↓</button>
          <button class="pad-btn" aria-label="向右移动" @click="move('right')">→</button>
        </div>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>棋盘尺寸</h3>
        <div class="mode-group">
          <button
            v-for="size in sizes"
            :key="size"
            class="size-btn"
            :class="{ active: size === dimension }"
            @click="changeDimension(size)"
          >
            {{ size }}×{{ size }}
          </button>
        </div>
        <h3>玩法</h3>
        <p>相同数字碰撞合并翻倍，方向键、屏幕按键或手指滑动。合成更大的数字，挑战最高分。</p>
        <h3>最高分</h3>
        <p class="gs-best">{{ bestScore }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔢</div>
          <h2 class="gs-title">2048</h2>
          <p class="gs-sub">滑动合并，冲击 2048</p>
          <button class="gs-btn" type="button" @click="startGame">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">达成 2048！</h2>
          <p class="gs-score">
            当前 <b>{{ score }}</b> 分
          </p>
          <p class="gs-sub">可以继续冲击更高数字</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="continuePlay">继续</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="startGame">重新开始</button>
          </div>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">无路可走</h2>
          <p class="gs-score">
            得分 <b>{{ score }}</b> · {{ moveCount }} 步
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${bestScore} 分` }}</p>
          <button class="gs-btn" type="button" @click="startGame">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useAnimationLoop } from '@/composables/useAnimationLoop'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const sizes = [3, 4, 5, 6]
const BEST_KEY = 'h5g:special-2048-game-best'
const dimension = ref(4)
const score = ref(0)
const bestScore = ref(readBest())
const moveCount = ref(0)
const tiles = ref([])
const boardShaking = ref(false)
const status = ref('idle') // idle | playing | won | over
const newRecord = ref(false)
let reached2048 = false

let nextTileId = 1
const { registerTargetEvent } = useAnimationLoop()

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

const tileSize = computed(() => Math.max(52, Math.floor(320 / dimension.value)))
const boardStyle = computed(() => ({
  '--dimension': dimension.value,
  '--tile-size': `${tileSize.value}px`,
}))
const backgroundCells = computed(() =>
  Array.from({ length: dimension.value * dimension.value }, (_, index) => ({
    key: `${dimension.value}-${index}`,
    row: Math.floor(index / dimension.value),
    col: index % dimension.value,
  }))
)

function emptyGrid() {
  return Array.from({ length: dimension.value }, () => Array(dimension.value).fill(0))
}
function tilesToGrid() {
  const grid = emptyGrid()
  tiles.value.forEach((t) => (grid[t.row][t.col] = t.value))
  return grid
}
function gridToTiles(grid, previousMap = new Map()) {
  const nextTiles = []
  for (let row = 0; row < dimension.value; row++) {
    for (let col = 0; col < dimension.value; col++) {
      const value = grid[row][col]
      if (!value) continue
      const key = `${row}-${col}`
      const previous = previousMap.get(key)
      nextTiles.push({ id: previous?.id ?? nextTileId++, row, col, value, isNew: !previous })
    }
  }
  tiles.value = nextTiles
  window.setTimeout(() => {
    tiles.value = tiles.value.map((t) => ({ ...t, isNew: false }))
  }, 160)
}
function randomEmptyPosition(grid) {
  const candidates = []
  for (let row = 0; row < dimension.value; row++) {
    for (let col = 0; col < dimension.value; col++) {
      if (!grid[row][col]) candidates.push({ row, col })
    }
  }
  return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null
}
function spawnRandomTile(grid, value = Math.random() > 0.84 ? 4 : 2) {
  const position = randomEmptyPosition(grid)
  if (!position) return false
  grid[position.row][position.col] = value
  return true
}
function startGame() {
  unlock()
  const grid = emptyGrid()
  score.value = 0
  moveCount.value = 0
  newRecord.value = false
  reached2048 = false
  nextTileId = 1
  spawnRandomTile(grid)
  spawnRandomTile(grid)
  gridToTiles(grid)
  status.value = 'playing'
  play('start')
}
function continuePlay() {
  status.value = 'playing'
}
function changeDimension(size) {
  dimension.value = size
  startGame()
}
function compressLine(line) {
  const filtered = line.filter(Boolean)
  const merged = []
  let gained = 0
  let mergedOnce = false
  for (let index = 0; index < filtered.length; index++) {
    const current = filtered[index]
    if (filtered[index + 1] === current) {
      const nextValue = current * 2
      merged.push(nextValue)
      gained += nextValue
      mergedOnce = true
      index++
    } else {
      merged.push(current)
    }
  }
  while (merged.length < dimension.value) merged.push(0)
  return { line: merged, gained, mergedOnce }
}
function gridsEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}
function canMove() {
  const grid = tilesToGrid()
  for (let row = 0; row < dimension.value; row++) {
    for (let col = 0; col < dimension.value; col++) {
      if (!grid[row][col]) return true
      const value = grid[row][col]
      if (grid[row + 1]?.[col] === value || grid[row]?.[col + 1] === value) return true
    }
  }
  return false
}
function applyMove(grid, direction) {
  const nextGrid = emptyGrid()
  let gained = 0
  let merged = false
  if (direction === 'left' || direction === 'right') {
    for (let row = 0; row < dimension.value; row++) {
      const source = [...grid[row]]
      const working = direction === 'right' ? source.reverse() : source
      const result = compressLine(working)
      nextGrid[row] = direction === 'right' ? result.line.reverse() : result.line
      gained += result.gained
      merged = merged || result.mergedOnce
    }
  } else {
    for (let col = 0; col < dimension.value; col++) {
      const source = []
      for (let row = 0; row < dimension.value; row++) source.push(grid[row][col])
      const working = direction === 'down' ? source.reverse() : source
      const result = compressLine(working)
      const normalized = direction === 'down' ? result.line.reverse() : result.line
      for (let row = 0; row < dimension.value; row++) nextGrid[row][col] = normalized[row]
      gained += result.gained
      merged = merged || result.mergedOnce
    }
  }
  return { nextGrid, gained, merged }
}
function triggerShake() {
  boardShaking.value = false
  window.setTimeout(() => {
    boardShaking.value = true
    window.setTimeout(() => (boardShaking.value = false), 280)
  }, 10)
}
function move(direction) {
  if (status.value === 'idle' || status.value === 'over' || status.value === 'won') return
  const previousGrid = tilesToGrid()
  const { nextGrid, gained, merged } = applyMove(previousGrid, direction)
  if (gridsEqual(previousGrid, nextGrid)) {
    triggerShake()
    return
  }
  const previousMap = new Map(
    tiles.value.map((t) => [`${t.row}-${t.col}`, { id: t.id, value: t.value }])
  )
  spawnRandomTile(nextGrid)
  score.value += gained
  moveCount.value += 1
  gridToTiles(nextGrid, previousMap)
  play(merged ? 'pop' : 'move')
  if (score.value > bestScore.value) {
    bestScore.value = score.value
    newRecord.value = true
    writeBest(bestScore.value)
  }
  if (!reached2048 && tiles.value.some((t) => t.value >= 2048)) {
    reached2048 = true
    status.value = 'won'
    play('win')
    return
  }
  if (!canMove()) {
    status.value = 'over'
    play('gameover')
  }
}
function tileStyle(tile) {
  return {
    width: `${tileSize.value}px`,
    height: `${tileSize.value}px`,
    transform: `translate(calc(${tile.col} * (${tileSize.value}px + 10px)), calc(${tile.row} * (${tileSize.value}px + 10px)))`,
    fontSize: `${Math.max(16, tileSize.value * 0.36 - String(tile.value).length * 1.4)}px`,
  }
}
function handleKeydown(event) {
  const keyMap = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
  const direction = keyMap[event.key]
  if (!direction) {
    if (event.key === ' ' && status.value !== 'playing') {
      event.preventDefault()
      startGame()
    }
    return
  }
  event.preventDefault()
  move(direction)
}

// ─── 触屏：棋盘上四方向滑动合并 ───
let swipeStart = null

function onSwipeStart(e) {
  unlock()
  if (e.touches.length !== 1) {
    swipeStart = null
    return
  }
  const t = e.touches[0]
  swipeStart = { x: t.clientX, y: t.clientY }
}

function onSwipeEnd(e) {
  if (!swipeStart) return
  const t = e.changedTouches[0]
  const dx = t.clientX - swipeStart.x
  const dy = t.clientY - swipeStart.y
  swipeStart = null
  if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return
  if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left')
  else move(dy > 0 ? 'down' : 'up')
}
onMounted(() => {
  registerTargetEvent(window, 'keydown', handleKeydown)
})
void muted
</script>

<style scoped>
.board-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  width: 100%;
  height: 100%;
  /* 触屏滑动时阻止页面滚动 */
  touch-action: none;
}
.board {
  --gap: 10px;
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--dimension), var(--tile-size));
  grid-template-rows: repeat(var(--dimension), var(--tile-size));
  gap: var(--gap);
  padding: 12px;
  border-radius: 18px;
  background: #bbada0;
  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.35);
}
.board.shaking {
  animation: board-shake 0.28s ease;
}
.board-cell {
  border-radius: 10px;
  background: rgba(238, 228, 218, 0.35);
}
.tile-layer {
  position: absolute;
  inset: 12px;
}
.tile {
  position: absolute;
  display: grid;
  place-items: center;
  border-radius: 10px;
  color: #f9f6f2;
  font-weight: 800;
  transition: transform 0.16s ease;
}
.tile.newborn {
  animation: tile-bounce 0.2s ease;
}
.value-2 {
  background: #eee4da;
  color: #776e65;
}
.value-4 {
  background: #ede0c8;
  color: #776e65;
}
.value-8 {
  background: #f2b179;
}
.value-16 {
  background: #f59563;
}
.value-32 {
  background: #f67c5f;
}
.value-64 {
  background: #f65e3b;
}
.value-128 {
  background: #edcf72;
}
.value-256 {
  background: #edcc61;
}
.value-512 {
  background: #9cc94b;
}
.value-1024 {
  background: #33b5e5;
}
.value-2048 {
  background: #0099cc;
}
.value-4096,
.value-8192 {
  background: #8b5cf6;
}

.control-pad {
  display: grid;
  justify-content: center;
  gap: 8px;
}
.pad-row {
  display: flex;
  gap: 8px;
}
.pad-btn {
  min-width: 60px;
  height: 44px;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.2);
  border-radius: 10px;
  background: rgb(var(--color-text-rgb) / 0.06);
  color: rgb(var(--color-text-rgb) / 0.85);
  font-size: 1.12rem;
  font-weight: 800;
  cursor: pointer;
}
.pad-btn:hover {
  background: rgb(var(--color-primary-rgb) / 0.14);
  color: rgb(var(--color-primary-rgb));
}
.mode-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.size-btn {
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.2);
  background: rgb(var(--color-text-rgb) / 0.05);
  color: rgb(var(--color-text-rgb) / 0.8);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}
.size-btn.active {
  background: #f59e0b;
  border-color: #f59e0b;
  color: #3a2500;
}
.tile-pop-move {
  transition: transform 0.16s ease;
}
@keyframes tile-bounce {
  0% {
    transform: scale(0.82);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes board-shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-4px);
  }
  75% {
    transform: translateX(4px);
  }
}
</style>
