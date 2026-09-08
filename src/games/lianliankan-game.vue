<script setup lang="ts">
/**
 * 连连看 — Lianliankan
 * 配对相同图案，≤2 拐点折线连接消除，限时清空，提示/重排。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:lianliankan-game-best'
const W = 500
const H = 620
const ROWS = 10
const COLS = 8
const CELL = 46
const GRID_W = COLS * CELL
const GRID_H = ROWS * CELL
const GRID_X = Math.floor((W - GRID_W) / 2)
const GRID_Y = 60

// 全网格（含边界）：(ROWS+2) × (COLS+2)，边界恒空
const FULL_ROWS = ROWS + 2
const FULL_COLS = COLS + 2

const PATTERNS = ['🍎', '🍊', '🍋', '🍇', '🍉', '🍓', '🍑', '🍒', '🥝', '🍍', '🥥', '🍌']
const PATTERN_COLORS = ['#ef4444', '#f97316', '#eab308', '#a855f7', '#22c55e', '#ec4899', '#fb923c', '#dc2626', '#84cc16', '#facc15', '#a16207', '#fde047']

const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref<'idle' | 'running' | 'paused' | 'over' | 'won'>('idle')
const score = ref(0)
const best = ref(readBest())
const timeLeft = ref(180)
const hintsLeft = ref(3)
const shufflesLeft = ref(3)
const pairsLeft = ref(40)
const newRecord = ref(false)

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let lastTs = 0
let grid: number[][] = [] // FULL_ROWS × FULL_COLS, 0=空, 1-12=图案
let selected: { r: number; c: number } | null = null
let hintPair: { r1: number; c1: number; r2: number; c2: number } | null = null
let hintPulse = 0
let connPath: { r: number; c: number }[] | null = null
let connT = 0 // 连线动画 0..1
let connFrom = { r: 0, c: 0 }
let connTo = { r: 0, c: 0 }
let accumTime = 0

function readBest(): number {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v: number) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function isEmpty(r: number, c: number): boolean {
  if (r < 0 || r >= FULL_ROWS || c < 0 || c >= FULL_COLS) return false
  return grid[r][c] === 0
}

function clearRow(r: number, c1: number, c2: number): boolean {
  const lo = Math.min(c1, c2), hi = Math.max(c1, c2)
  for (let c = lo + 1; c < hi; c++) {
    if (grid[r][c] !== 0) return false
  }
  return true
}

function clearCol(c: number, r1: number, r2: number): boolean {
  const lo = Math.min(r1, r2), hi = Math.max(r1, r2)
  for (let r = lo + 1; r < hi; r++) {
    if (grid[r][c] !== 0) return false
  }
  return true
}

/** 查找 ≤2 拐点的连接路径，返回拐点列表（含起点终点），不可连返回 null */
function findPath(r1: number, c1: number, r2: number, c2: number): { r: number; c: number }[] | null {
  // 0 拐点：同行或同列
  if (r1 === r2 && clearRow(r1, c1, c2)) return [{ r: r1, c: c1 }, { r: r2, c: c2 }]
  if (c1 === c2 && clearCol(c1, r1, r2)) return [{ r: r1, c: c1 }, { r: r2, c: c2 }]

  // 1 拐点：(r1,c2) 或 (r2,c1)
  if (isEmpty(r1, c2) && clearRow(r1, c1, c2) && clearCol(c2, r1, r2))
    return [{ r: r1, c: c1 }, { r: r1, c: c2 }, { r: r2, c: c2 }]
  if (isEmpty(r2, c1) && clearCol(c1, r1, r2) && clearRow(r2, c1, c2))
    return [{ r: r1, c: c1 }, { r: r2, c: c1 }, { r: r2, c: c2 }]

  // 2 拐点：遍历每一行作为中间水平线
  for (let r = 0; r < FULL_ROWS; r++) {
    if (r === r1 || r === r2) continue
    if (isEmpty(r, c1) && isEmpty(r, c2) && clearCol(c1, r1, r) && clearRow(r, c1, c2) && clearCol(c2, r, r2))
      return [{ r: r1, c: c1 }, { r, c: c1 }, { r, c: c2 }, { r: r2, c: c2 }]
  }
  // 遍历每一列作为中间垂直线
  for (let c = 0; c < FULL_COLS; c++) {
    if (c === c1 || c === c2) continue
    if (isEmpty(r1, c) && isEmpty(r2, c) && clearRow(r1, c1, c) && clearCol(c, r1, r2) && clearRow(r2, c, c2))
      return [{ r: r1, c: c1 }, { r: r1, c }, { r: r2, c }, { r: r2, c: c2 }]
  }
  return null
}

/** 查找任意一对可消除的相同图案 */
function findAnyPair(): { r1: number; c1: number; r2: number; c2: number } | null {
  const cells: { r: number; c: number; v: number }[] = []
  for (let r = 1; r <= ROWS; r++) {
    for (let c = 1; c <= COLS; c++) {
      if (grid[r][c] !== 0) cells.push({ r, c, v: grid[r][c] })
    }
  }
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      if (cells[i].v === cells[j].v) {
        if (findPath(cells[i].r, cells[i].c, cells[j].r, cells[j].c)) {
          return { r1: cells[i].r, c1: cells[i].c, r2: cells[j].r, c2: cells[j].c }
        }
      }
    }
  }
  return null
}

function initBoard() {
  grid = []
  for (let r = 0; r < FULL_ROWS; r++) {
    grid.push(new Array(FULL_COLS).fill(0))
  }
  // 生成 40 对
  const pairs: number[] = []
  for (let i = 0; i < 40; i++) {
    const v = (i % PATTERNS.length) + 1
    pairs.push(v, v)
  }
  // Fisher-Yates
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pairs[i], pairs[j]] = [pairs[j], pairs[i]]
  }
  let idx = 0
  for (let r = 1; r <= ROWS; r++) {
    for (let c = 1; c <= COLS; c++) {
      grid[r][c] = pairs[idx++]
    }
  }
  // 确保初始有解
  if (!findAnyPair()) shuffleBoard()
}

function shuffleBoard() {
  const tiles: number[] = []
  for (let r = 1; r <= ROWS; r++) {
    for (let c = 1; c <= COLS; c++) {
      if (grid[r][c] !== 0) {
        tiles.push(grid[r][c])
        grid[r][c] = 0
      }
    }
  }
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  let idx = 0
  for (let r = 1; r <= ROWS; r++) {
    for (let c = 1; c <= COLS; c++) {
      if (idx < tiles.length) grid[r][c] = tiles[idx++]
    }
  }
  // 确保有解
  if (!findAnyPair() && tiles.length > 0) shuffleBoard()
}

function trySelect(r: number, c: number) {
  if (status.value !== 'running') return
  if (r < 1 || r > ROWS || c < 1 || c > COLS) return
  if (grid[r][c] === 0) return
  if (connPath) return // 连线动画中

  if (!selected) {
    selected = { r, c }
    hintPair = null
    play('click')
    return
  }

  if (selected.r === r && selected.c === c) {
    selected = null
    play('click')
    return
  }

  // 检查是否相同图案
  if (grid[selected.r][selected.c] !== grid[r][c]) {
    selected = { r, c }
    play('error')
    return
  }

  // 查找路径
  const path = findPath(selected.r, selected.c, r, c)
  if (path) {
    connPath = path
    connT = 0
    connFrom = { ...selected }
    connTo = { r, c }
    play('select')
  } else {
    selected = { r, c }
    play('error')
  }
}

function onConnComplete() {
  if (!connPath) return
  // 消除
  grid[connFrom.r][connFrom.c] = 0
  grid[connTo.r][connTo.c] = 0
  pairsLeft.value--
  score.value += 100
  timeLeft.value = Math.min(999, timeLeft.value + 2)
  play('coin')
  connPath = null
  selected = null
  hintPair = null

  if (pairsLeft.value <= 0) {
    onWin()
    return
  }

  // 检查死局
  if (!findAnyPair()) {
    shuffleBoard()
    play('move')
  }
}

function onWin() {
  status.value = 'won'
  cancelAnimationFrame(raf)
  const finalScore = score.value + timeLeft.value * 10 // 时间奖励
  score.value = finalScore
  if (finalScore > best.value) {
    best.value = finalScore
    writeBest(best.value)
    newRecord.value = true
  }
  play('win')
}

function useHint() {
  if (status.value !== 'running' || hintsLeft.value <= 0) return
  const pair = findAnyPair()
  if (pair) {
    hintPair = pair
    hintPulse = 0
    hintsLeft.value--
    play('coin')
  }
}

function useShuffle() {
  if (status.value !== 'running' || shufflesLeft.value <= 0) return
  shuffleBoard()
  shufflesLeft.value--
  selected = null
  hintPair = null
  play('move')
}

function start() {
  unlock()
  score.value = 0
  timeLeft.value = 180
  hintsLeft.value = 3
  shufflesLeft.value = 3
  pairsLeft.value = 40
  selected = null
  hintPair = null
  connPath = null
  accumTime = 0
  newRecord.value = false
  initBoard()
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
  accumTime += dt * 16.67 / 1000
  if (accumTime >= 1) {
    accumTime -= 1
    timeLeft.value--
    if (timeLeft.value <= 0) {
      timeLeft.value = 0
      onLose()
      return
    }
  }
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function onLose() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    writeBest(best.value)
    newRecord.value = true
  }
  play('gameover')
}

function update(dt: number) {
  if (connPath) {
    connT += 0.1 * dt
    if (connT >= 1) {
      connT = 1
      onConnComplete()
    }
  }
  if (hintPair) {
    hintPulse += 0.08 * dt
  }
}

function cellCenter(r: number, c: number) {
  return { x: GRID_X + (c - 1) * CELL + CELL / 2, y: GRID_Y + (r - 1) * CELL + CELL / 2 }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 顶部
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 13px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(`得分 ${score.value}`, 16, 28)
  ctx.textAlign = 'center'
  const timeColor = timeLeft.value <= 30 ? '#ef4444' : '#94a3b8'
  ctx.fillStyle = timeColor
  ctx.font = '700 16px system-ui, sans-serif'
  const m = Math.floor(timeLeft.value / 60)
  const s = timeLeft.value % 60
  ctx.fillText(`${m}:${s.toString().padStart(2, '0')}`, W / 2, 30)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 13px system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(`剩余 ${pairsLeft.value} 对`, W - 16, 28)

  // 网格背景
  ctx.fillStyle = 'rgba(15,23,42,0.5)'
  ctx.fillRect(GRID_X - 4, GRID_Y - 4, GRID_W + 8, GRID_H + 8)
  ctx.strokeStyle = 'rgba(16,185,129,0.3)'
  ctx.lineWidth = 1
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath()
    ctx.moveTo(GRID_X, GRID_Y + r * CELL)
    ctx.lineTo(GRID_X + GRID_W, GRID_Y + r * CELL)
    ctx.stroke()
  }
  for (let c = 0; c <= COLS; c++) {
    ctx.beginPath()
    ctx.moveTo(GRID_X + c * CELL, GRID_Y)
    ctx.lineTo(GRID_X + c * CELL, GRID_Y + GRID_H)
    ctx.stroke()
  }

  // 提示高亮
  if (hintPair) {
    const pulse = 0.5 + 0.5 * Math.sin(hintPulse * 3)
    ctx.save()
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 12 + pulse * 8
    ctx.strokeStyle = `rgba(251,191,36,${0.6 + pulse * 0.4})`
    ctx.lineWidth = 3
    const p1 = cellCenter(hintPair.r1, hintPair.c1)
    const p2 = cellCenter(hintPair.r2, hintPair.c2)
    ctx.strokeRect(p1.x - CELL / 2 + 2, p1.y - CELL / 2 + 2, CELL - 4, CELL - 4)
    ctx.strokeRect(p2.x - CELL / 2 + 2, p2.y - CELL / 2 + 2, CELL - 4, CELL - 4)
    ctx.restore()
  }

  // 选中高亮
  if (selected) {
    const p = cellCenter(selected.r, selected.c)
    ctx.save()
    ctx.strokeStyle = '#10b981'
    ctx.lineWidth = 3
    ctx.shadowColor = '#10b981'
    ctx.shadowBlur = 10
    ctx.strokeRect(p.x - CELL / 2 + 2, p.y - CELL / 2 + 2, CELL - 4, CELL - 4)
    ctx.restore()
  }

  // 绘制方块
  for (let r = 1; r <= ROWS; r++) {
    for (let c = 1; c <= COLS; c++) {
      const v = grid[r][c]
      if (v === 0) continue
      const p = cellCenter(r, c)
      const pad = 3
      ctx.save()
      ctx.shadowColor = PATTERN_COLORS[v - 1]
      ctx.shadowBlur = 6
      ctx.fillStyle = 'rgba(30,41,59,0.9)'
      ctx.beginPath()
      ctx.roundRect(p.x - CELL / 2 + pad, p.y - CELL / 2 + pad, CELL - pad * 2, CELL - pad * 2, 6)
      ctx.fill()
      ctx.strokeStyle = PATTERN_COLORS[v - 1]
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.font = `${CELL * 0.55}px serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(PATTERNS[v - 1], p.x, p.y + 1)
      ctx.restore()
    }
  }

  // 连线动画
  if (connPath && connPath.length >= 2) {
    const totalLen = connPath.length - 1
    const drawLen = totalLen * connT
    ctx.save()
    ctx.strokeStyle = '#10b981'
    ctx.lineWidth = 3
    ctx.shadowColor = '#10b981'
    ctx.shadowBlur = 12
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i <= Math.floor(drawLen); i++) {
      const pt = cellCenter(connPath[i].r, connPath[i].c)
      if (i === 0) ctx.moveTo(pt.x, pt.y)
      else ctx.lineTo(pt.x, pt.y)
    }
    // 部分段
    const frac = drawLen - Math.floor(drawLen)
    if (frac > 0 && Math.floor(drawLen) < connPath.length - 1) {
      const from = cellCenter(connPath[Math.floor(drawLen)].r, connPath[Math.floor(drawLen)].c)
      const to = cellCenter(connPath[Math.floor(drawLen) + 1].r, connPath[Math.floor(drawLen) + 1].c)
      ctx.lineTo(from.x + (to.x - from.x) * frac, from.y + (to.y - from.y) * frac)
    }
    ctx.stroke()
    ctx.restore()
  }

  // 底部按钮提示
  ctx.fillStyle = 'rgba(148,163,184,0.6)'
  ctx.font = '12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`H 提示(${hintsLeft.value})  ·  手动重排(${shufflesLeft.value})  ·  空格 暂停`, W / 2, H - 16)
}

function onPointer(e: PointerEvent) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const c = Math.floor((x - GRID_X) / CELL) + 1
  const r = Math.floor((y - GRID_Y) / CELL) + 1
  trySelect(r, c)
}

function onKey(e: KeyboardEvent) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
    return
  }
  if (status.value !== 'running') return
  if (e.key === 'h' || e.key === 'H') {
    e.preventDefault()
    useHint()
  } else if (e.key === 's' || e.key === 'S') {
    e.preventDefault()
    useShuffle()
  }
}

onMounted(() => {
  const canvas = canvasRef.value!
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
  initBoard()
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
    title="连连看"
    :ratio="500/620"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#10b981"
    instructions="点击两个相同图案，可用≤2拐点折线连接则消除 · H 提示 · S 重排 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip" :style="timeLeft <= 30 ? 'color:#ef4444' : ''">时间 <b>{{ Math.floor(timeLeft/60) }}:{{ (timeLeft%60).toString().padStart(2,'0') }}</b></span>
      <span class="gs-chip">剩余 <b>{{ pairsLeft }}</b> 对</span>
      <span class="gs-chip">提示 <b>{{ hintsLeft }}/3</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在 180 秒内消除全部 40 对图案。每消除一对 +2 秒，剩余时间转化为分数奖励。</p>
        <h3>规则</h3>
        <ul>
          <li>点击两个相同图案，若可用不超过 2 个拐点的折线连接则消除</li>
          <li>连线不能穿过其他未消除方块，但可绕棋盘外围</li>
          <li>无可消除对时自动重排</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>点击方块选中 / 配对</li>
          <li><kbd>H</kbd> 提示一对可消除的（共 3 次）</li>
          <li><kbd>S</kbd> 手动重排（共 3 次）</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔗</div>
          <h2 class="gs-title">连连看</h2>
          <p class="gs-sub">Lianliankan · 40 对 · 限时挑战</p>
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
          <h2 class="gs-title gs-title--lose">时间到！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : `最高分 ${best}` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">全部消除！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : `最高分 ${best}` }}</p>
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
