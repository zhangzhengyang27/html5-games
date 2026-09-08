<script setup lang="ts">
/**
 * 推箱子 — Sokoban
 * 网格推箱子到目标点，8 关递进，支持撤销/重置，记录最少步数。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:sokoban-game-best'
const W = 480
const H = 480

// 关卡数据：#墙 空格/空地 $箱子 @玩家 *箱子在目标点 +玩家在目标点
const LEVELS: string[][] = [
  // L1 — 教学：1 箱直推
  [
    '#####',
    '#@$.#',
    '#####',
  ],
  // L2 — 转向
  [
    '######',
    '#    #',
    '# @$ #',
    '#  . #',
    '#    #',
    '######',
  ],
  // L3 — 2 箱
  [
    '#######',
    '#     #',
    '# @$  #',
    '#  $  #',
    '#  .. #',
    '#     #',
    '#######',
  ],
  // L4 — 绕墙
  [
    '########',
    '#      #',
    '# @ #  #',
    '# $ $  #',
    '#   # .#',
    '#     .#',
    '#      #',
    '########',
  ],
  // L5 — 3 箱
  [
    '#########',
    '#       #',
    '#  @    #',
    '# $ $ $ #',
    '#       #',
    '# . . . #',
    '#       #',
    '#########',
  ],
  // L6 — 窄道
  [
    '##########',
    '#        #',
    '# @  $   #',
    '###  #   #',
    '# $  # . #',
    '#    # . #',
    '#  $     #',
    '#    .   #',
    '#        #',
    '##########',
  ],
  // L7 — 4 箱迷宫
  [
    '##########',
    '#   #    #',
    '# @ # $  #',
    '#   #    #',
    '### # ## #',
    '# $    $ #',
    '#  ####  #',
    '# $  . . #',
    '#    . . #',
    '##########',
  ],
  // L8 — 挑战
  [
    '###########',
    '#         #',
    '#  @      #',
    '#  $ $ $  #',
    '#    #    #',
    '#  $ # $  #',
    '#    #    #',
    '# . . . . #',
    '# . .     #',
    '#         #',
    '###########',
  ],
]

type Cell = '#' | ' ' | '.'
interface State {
  grid: Cell[][]
  px: number
  py: number
  boxes: Set<string>
  moves: number
}

const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref<'idle' | 'running' | 'paused' | 'over' | 'won'>('idle')
const levelIdx = ref(0)
const moves = ref(0)
const bestLevel = ref(readBestLevel())
const bestMoves = ref<Record<number, number>>(readBestMoves())
const newRecord = ref(false)
const levelComplete = ref(false)

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let lastTs = 0
let state: State = { grid: [], px: 0, py: 0, boxes: new Set(), moves: 0 }
let undoStack: State[] = []
let animT = 0 // 玩家移动动画进度 0..1
let animFrom = { x: 0, y: 0 }
let animTo = { x: 0, y: 0 }
let boxAnim: { from: { x: number; y: number }; to: { x: number; y: number }; t: number } | null = null

function readBestLevel(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0
  } catch {
    return 0
  }
}
function writeBestLevel(v: number) {
  try {
    localStorage.setItem(BEST_KEY, String(v))
  } catch {
    /* ignore */
  }
}
function readBestMoves(): Record<number, number> {
  try {
    const raw = localStorage.getItem('h5g:sokoban-game-moves')
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}
function writeBestMoves() {
  try {
    localStorage.setItem('h5g:sokoban-game-moves', JSON.stringify(bestMoves.value))
  } catch {
    /* ignore */
  }
}

function parseLevel(idx: number): State {
  const rows = LEVELS[idx]
  const grid: Cell[][] = []
  const boxes = new Set<string>()
  let px = 0, py = 0
  for (let y = 0; y < rows.length; y++) {
    const row: Cell[] = []
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x]
      if (ch === '#') row.push('#')
      else if (ch === '.' || ch === '*' || ch === '+') row.push('.')
      else row.push(' ')
      if (ch === '$' || ch === '*') boxes.add(`${x},${y}`)
      if (ch === '@' || ch === '+') { px = x; py = y }
    }
    grid.push(row)
  }
  return { grid, px, py, boxes, moves: 0 }
}

function cloneState(s: State): State {
  return {
    grid: s.grid.map(r => [...r]),
    px: s.px,
    py: s.py,
    boxes: new Set(s.boxes),
    moves: s.moves,
  }
}

function isWall(x: number, y: number): boolean {
  if (y < 0 || y >= state.grid.length) return true
  if (x < 0 || x >= state.grid[y].length) return true
  return state.grid[y][x] === '#'
}

function isBox(x: number, y: number): boolean {
  return state.boxes.has(`${x},${y}`)
}

function isTarget(x: number, y: number): boolean {
  if (y < 0 || y >= state.grid.length) return false
  if (x < 0 || x >= state.grid[y].length) return false
  return state.grid[y][x] === '.'
}

function allBoxesOnTargets(): boolean {
  for (const key of state.boxes) {
    const [x, y] = key.split(',').map(Number)
    if (!isTarget(x, y)) return false
  }
  return true
}

function tryMove(dx: number, dy: number) {
  if (status.value !== 'running') return
  if (animT < 1) return // 动画中不接受新输入
  const nx = state.px + dx
  const ny = state.py + dy
  if (isWall(nx, ny)) { play('block'); return }

  if (isBox(nx, ny)) {
    const bx = nx + dx
    const by = ny + dy
    if (isWall(bx, by) || isBox(bx, by)) { play('block'); return }
    // 推箱子
    undoStack.push(cloneState(state))
    if (undoStack.length > 500) undoStack.shift()
    state.boxes.delete(`${nx},${ny}`)
    state.boxes.add(`${bx},${by}`)
    boxAnim = { from: { x: nx, y: ny }, to: { x: bx, y: by }, t: 0 }
    play('move')
    if (isTarget(bx, by)) play('coin')
  } else {
    undoStack.push(cloneState(state))
    if (undoStack.length > 500) undoStack.shift()
    play('move')
  }

  animFrom = { x: state.px, y: state.py }
  animTo = { x: nx, y: ny }
  animT = 0
  state.px = nx
  state.py = ny
  state.moves++
  moves.value = state.moves

  if (allBoxesOnTargets()) {
    onLevelComplete()
  }
}

function onLevelComplete() {
  play('win')
  levelComplete.value = true
  const cur = bestMoves.value[levelIdx.value]
  if (!cur || state.moves < cur) {
    bestMoves.value[levelIdx.value] = state.moves
    writeBestMoves()
    newRecord.value = true
  }
  if (levelIdx.value + 1 > bestLevel.value) {
    bestLevel.value = levelIdx.value + 1
    writeBestLevel(bestLevel.value)
  }
  if (levelIdx.value >= LEVELS.length - 1) {
    status.value = 'won'
  } else {
    status.value = 'over' // 用 over 显示过关浮层，可继续下一关
  }
}

function undo() {
  if (status.value !== 'running' || undoStack.length === 0) return
  state = undoStack.pop()!
  moves.value = state.moves
  animT = 1
  boxAnim = null
  play('click')
}

function resetLevel() {
  state = parseLevel(levelIdx.value)
  moves.value = 0
  undoStack = []
  animT = 1
  boxAnim = null
  levelComplete.value = false
  newRecord.value = false
  play('select')
}

function nextLevel() {
  if (levelIdx.value < LEVELS.length - 1) {
    levelIdx.value++
    resetLevel()
    status.value = 'running'
    lastTs = 0
    loop()
  }
}

function start() {
  unlock()
  if (status.value === 'idle' || status.value === 'won') {
    levelIdx.value = 0
  }
  resetLevel()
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

function loop(ts?: number) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts! - lastTs, 50) / 16.67 : 1
  lastTs = ts!
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt: number) {
  if (animT < 1) {
    animT = Math.min(1, animT + 0.18 * dt)
  }
  if (boxAnim && boxAnim.t < 1) {
    boxAnim.t = Math.min(1, boxAnim.t + 0.18 * dt)
    if (boxAnim.t >= 1) boxAnim = null
  }
}

function cellSize(): { size: number; ox: number; oy: number } {
  const rows = state.grid.length
  const cols = Math.max(...state.grid.map(r => r.length))
  const size = Math.floor(Math.min((W - 40) / cols, (H - 40) / rows))
  const ox = Math.floor((W - cols * size) / 2)
  const oy = Math.floor((H - rows * size) / 2)
  return { size, ox, oy }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  if (state.grid.length === 0) return
  const { size, ox, oy } = cellSize()

  // 绘制地板和墙
  for (let y = 0; y < state.grid.length; y++) {
    for (let x = 0; x < state.grid[y].length; x++) {
      const cx = ox + x * size
      const cy = oy + y * size
      const cell = state.grid[y][x]
      if (cell === '#') {
        // 墙
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(cx, cy, size, size)
        ctx.strokeStyle = '#334155'
        ctx.lineWidth = 1
        ctx.strokeRect(cx + 0.5, cy + 0.5, size - 1, size - 1)
        // 砖纹
        ctx.strokeStyle = 'rgba(100,116,139,0.3)'
        ctx.beginPath()
        ctx.moveTo(cx, cy + size / 2)
        ctx.lineTo(cx + size, cy + size / 2)
        ctx.stroke()
      } else {
        // 地板
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(cx, cy, size, size)
        ctx.strokeStyle = 'rgba(51,65,85,0.3)'
        ctx.lineWidth = 0.5
        ctx.strokeRect(cx + 0.5, cy + 0.5, size - 1, size - 1)
        if (cell === '.') {
          // 目标点
          ctx.save()
          ctx.shadowColor = '#f59e0b'
          ctx.shadowBlur = 10
          ctx.fillStyle = 'rgba(245,158,11,0.25)'
          ctx.beginPath()
          ctx.arc(cx + size / 2, cy + size / 2, size * 0.22, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#f59e0b'
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.restore()
        }
      }
    }
  }

  // 绘制箱子
  for (const key of state.boxes) {
    const [bx, by] = key.split(',').map(Number)
    let drawX = bx, drawY = by
    if (boxAnim && boxAnim.from.x === bx && boxAnim.from.y === by) {
      // 这个箱子正在移动，实际位置已更新到 to
      drawX = boxAnim.to.x
      drawY = boxAnim.to.y
      const t = boxAnim.t
      drawX = boxAnim.from.x + (boxAnim.to.x - boxAnim.from.x) * t
      drawY = boxAnim.from.y + (boxAnim.to.y - boxAnim.from.y) * t
    }
    const cx = ox + drawX * size
    const cy = oy + drawY * size
    const onTarget = isTarget(bx, by)
    const pad = size * 0.12
    ctx.save()
    if (onTarget) {
      ctx.shadowColor = '#22c55e'
      ctx.shadowBlur = 14
      ctx.fillStyle = '#16a34a'
    } else {
      ctx.shadowColor = '#f59e0b'
      ctx.shadowBlur = 8
      ctx.fillStyle = '#d97706'
    }
    roundRect(cx + pad, cy + pad, size - pad * 2, size - pad * 2, 4)
    ctx.fill()
    // 箱子纹理
    ctx.strokeStyle = onTarget ? '#86efac' : '#fcd34d'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx + pad + 4, cy + pad + 4)
    ctx.lineTo(cx + size - pad - 4, cy + size - pad - 4)
    ctx.moveTo(cx + size - pad - 4, cy + pad + 4)
    ctx.lineTo(cx + pad + 4, cy + size - pad - 4)
    ctx.stroke()
    ctx.restore()
  }

  // 绘制玩家
  let px = state.px, py = state.py
  if (animT < 1) {
    const t = animT
    px = animFrom.x + (animTo.x - animFrom.x) * t
    py = animFrom.y + (animTo.y - animFrom.y) * t
  }
  const pcx = ox + px * size + size / 2
  const pcy = oy + py * size + size / 2
  ctx.save()
  ctx.shadowColor = '#60a5fa'
  ctx.shadowBlur = 14
  ctx.fillStyle = '#3b82f6'
  ctx.beginPath()
  ctx.arc(pcx, pcy, size * 0.32, 0, Math.PI * 2)
  ctx.fill()
  // 眼睛
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(pcx - size * 0.1, pcy - size * 0.05, size * 0.07, 0, Math.PI * 2)
  ctx.arc(pcx + size * 0.1, pcy - size * 0.05, size * 0.07, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.arc(pcx - size * 0.1, pcy - size * 0.05, size * 0.035, 0, Math.PI * 2)
  ctx.arc(pcx + size * 0.1, pcy - size * 0.05, size * 0.035, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  ctx!.beginPath()
  ctx!.roundRect(x, y, w, h, r)
}

function onKey(e: KeyboardEvent) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
    return
  }
  if (status.value !== 'running') return
  switch (e.key) {
    case 'ArrowUp': case 'w': case 'W': e.preventDefault(); tryMove(0, -1); break
    case 'ArrowDown': case 's': case 'S': e.preventDefault(); tryMove(0, 1); break
    case 'ArrowLeft': case 'a': case 'A': e.preventDefault(); tryMove(-1, 0); break
    case 'ArrowRight': case 'd': case 'D': e.preventDefault(); tryMove(1, 0); break
    case 'z': case 'Z': e.preventDefault(); undo(); break
    case 'r': case 'R': e.preventDefault(); resetLevel(); break
  }
}

onMounted(() => {
  const canvas = canvasRef.value!
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
  state = parseLevel(0)
  draw()
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKey)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="推箱子"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#f59e0b"
    instructions="方向键/WASD 移动 · Z 撤销 · R 重置 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">关卡 <b>{{ levelIdx + 1 }}/{{ LEVELS.length }}</b></span>
      <span class="gs-chip">步数 <b>{{ moves }}</b></span>
      <span class="gs-chip gs-chip--accent">已通关 <b>{{ bestLevel }}/{{ LEVELS.length }}</b></span>
      <span v-if="bestMoves[levelIdx]" class="gs-chip">本关最佳 <b>{{ bestMoves[levelIdx] }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>把所有箱子推到发光的目标点上。箱子只能推不能拉，注意别把箱子推到墙角。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 或 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动</li>
          <li><kbd>Z</kbd> 撤销上一步</li>
          <li><kbd>R</kbd> 重置当前关卡</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>已通关</h3>
        <p class="gs-best">{{ bestLevel }} / {{ LEVELS.length }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">📦</div>
          <h2 class="gs-title">推箱子</h2>
          <p class="gs-sub">Sokoban · {{ LEVELS.length }} 关挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'over' && levelComplete" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">第 {{ levelIdx + 1 }} 关完成！</h2>
          <p class="gs-score">步数 <b>{{ moves }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : (bestMoves[levelIdx] ? `本关最佳 ${bestMoves[levelIdx]} 步` : '') }}</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="nextLevel">下一关</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="restart">重玩本关</button>
          </div>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏆</div>
          <h2 class="gs-title gs-title--win">全部通关！</h2>
          <p class="gs-score">最终关步数 <b>{{ moves }}</b></p>
          <p class="gs-sub">你已征服全部 {{ LEVELS.length }} 关推箱子！</p>
          <button class="gs-btn" type="button" @click="start">再玩一次</button>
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
}
</style>
