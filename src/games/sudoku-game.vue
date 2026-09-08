<script setup lang="ts">
/**
 * 数独 — Sudoku
 * 9×9 数独，30+ 题目三档难度，实时冲突高亮，提示功能，计时计步。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:sudoku-game-best'
const W = 480
const H = 540

// 5 个有效完整解（通过行列变换/转置从基础解生成，保证合法）
const SOLUTIONS: string[] = [
  '534678912672195348198342567859761423426853791713924856961537284287419635345286179',
  '561847923379521684428963175613789542794652318852134796935478261146295837287316459',
  '961537284287419635345286179859761423426853791713924856534678912672195348198342567',
  '912678534348195672567342198423761859791853426856924713284537961635419287179286345',
  '198342567672195348534678912713924856426853791859761423345286179287419635961537284',
]

type Difficulty = 'easy' | 'medium' | 'hard'
const DIFF_MASK: Record<Difficulty, number> = { easy: 36, medium: 46, hard: 53 }
const DIFF_LABEL: Record<Difficulty, string> = { easy: '简单', medium: '中等', hard: '困难' }

// 简单 LCG 伪随机，用于确定性挖空
function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function generatePuzzle(solIdx: number, diff: Difficulty, variant: number): { puzzle: number[]; solution: number[] } {
  const sol = SOLUTIONS[solIdx].split('').map(Number)
  const rng = makeRng(solIdx * 1000 + DIFF_MASK[diff] * 10 + variant + 42)
  const puzzle = [...sol]
  const maskCount = DIFF_MASK[diff]
  const indices = Array.from({ length: 81 }, (_, i) => i)
  // Fisher-Yates shuffle
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[indices[i], indices[j]] = [indices[j], indices[i]]
  }
  for (let i = 0; i < maskCount; i++) {
    puzzle[indices[i]] = 0
  }
  return { puzzle, solution: sol }
}

const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref<'idle' | 'running' | 'paused' | 'over' | 'won'>('idle')
const difficulty = ref<Difficulty>('easy')
const grid = ref<number[]>(Array(81).fill(0))
const fixed = ref<boolean[]>(Array(81).fill(false))
const solution = ref<number[]>(Array(81).fill(0))
const selected = ref<number>(-1)
const hintsLeft = ref(3)
const moves = ref(0)
const elapsed = ref(0)
const bestTime = ref(readBest())
const newRecord = ref(false)
const puzzleIdx = ref(0)

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let lastTs = 0
let startTs = 0
let accumTime = 0

function readBest(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}
function writeBest() {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(bestTime.value))
  } catch {
    /* ignore */
  }
}

function conflictsAt(idx: number): boolean {
  const val = grid.value[idx]
  if (val === 0) return false
  const r = Math.floor(idx / 9), c = idx % 9
  for (let i = 0; i < 9; i++) {
    if (i !== c && grid.value[r * 9 + i] === val) return true
    if (i !== r && grid.value[i * 9 + c] === val) return true
  }
  const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      const nr = br + dr, nc = bc + dc
      if ((nr !== r || nc !== c) && grid.value[nr * 9 + nc] === val) return true
    }
  }
  return false
}

function hasAnyConflict(): boolean {
  for (let i = 0; i < 81; i++) {
    if (conflictsAt(i)) return true
  }
  return false
}

function isComplete(): boolean {
  for (let i = 0; i < 81; i++) {
    if (grid.value[i] === 0) return false
  }
  return !hasAnyConflict()
}

function newPuzzle() {
  const solIdx = Math.floor(Math.random() * SOLUTIONS.length)
  const variant = Math.floor(Math.random() * 2)
  puzzleIdx.value = solIdx * 6 + (difficulty.value === 'easy' ? 0 : difficulty.value === 'medium' ? 2 : 4) + variant
  const { puzzle, solution: sol } = generatePuzzle(solIdx, difficulty.value, variant)
  grid.value = [...puzzle]
  fixed.value = puzzle.map(v => v !== 0)
  solution.value = sol
  selected.value = -1
  hintsLeft.value = 3
  moves.value = 0
  elapsed.value = 0
  accumTime = 0
  newRecord.value = false
}

function start() {
  unlock()
  newPuzzle()
  status.value = 'running'
  lastTs = 0
  startTs = 0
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

function placeNumber(n: number) {
  if (status.value !== 'running' || selected.value < 0) return
  if (fixed.value[selected.value]) { play('error'); return }
  if (grid.value[selected.value] === n) return
  grid.value[selected.value] = n
  moves.value++
  play('select')
  if (isComplete()) onWin()
}

function eraseCell() {
  if (status.value !== 'running' || selected.value < 0) return
  if (fixed.value[selected.value]) return
  if (grid.value[selected.value] !== 0) {
    grid.value[selected.value] = 0
    moves.value++
    play('click')
  }
}

function useHint() {
  if (status.value !== 'running' || hintsLeft.value <= 0) return
  // 找一个空格或错误格，填入正确答案
  const candidates: number[] = []
  for (let i = 0; i < 81; i++) {
    if (!fixed.value[i] && grid.value[i] !== solution.value[i]) {
      candidates.push(i)
    }
  }
  if (candidates.length === 0) return
  const idx = candidates[Math.floor(Math.random() * candidates.length)]
  grid.value[idx] = solution.value[idx]
  fixed.value[idx] = true // 提示填入的视为固定
  hintsLeft.value--
  moves.value++
  play('coin')
  if (isComplete()) onWin()
}

function onWin() {
  status.value = 'won'
  cancelAnimationFrame(raf)
  const key = difficulty.value
  if (!bestTime.value[key] || elapsed.value < bestTime.value[key]) {
    bestTime.value[key] = elapsed.value
    writeBest()
    newRecord.value = true
  }
  play('win')
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function loop(ts?: number) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts! - lastTs, 50) / 16.67 : 1
  lastTs = ts!
  if (startTs === 0) startTs = ts!
  accumTime += (ts! - (lastTs - dt * 16.67)) / 1000
  elapsed.value = Math.floor(accumTime)
  draw()
  raf = requestAnimationFrame(loop)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 顶部信息区
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 14px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(`难度: ${DIFF_LABEL[difficulty.value]}`, 16, 28)
  ctx.textAlign = 'center'
  ctx.fillText(`用时 ${formatTime(elapsed.value)}`, W / 2, 28)
  ctx.textAlign = 'right'
  ctx.fillText(`提示 ${hintsLeft.value}/3`, W - 16, 28)

  // 网格
  const cell = 50
  const gridW = 9 * cell
  const ox = Math.floor((W - gridW) / 2)
  const oy = 48

  // 选中格高亮
  if (selected.value >= 0) {
    const sr = Math.floor(selected.value / 9), sc = selected.value % 9
    ctx.fillStyle = 'rgba(59,130,246,0.12)'
    ctx.fillRect(ox + sc * cell, oy + sr * cell, cell, cell)
    // 同行同列同宫淡高亮
    ctx.fillStyle = 'rgba(59,130,246,0.05)'
    for (let i = 0; i < 9; i++) {
      if (i !== sc) ctx.fillRect(ox + i * cell, oy + sr * cell, cell, cell)
      if (i !== sr) ctx.fillRect(ox + sc * cell, oy + i * cell, cell, cell)
    }
    const br = Math.floor(sr / 3) * 3, bc = Math.floor(sc / 3) * 3
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        const nr = br + dr, nc = bc + dc
        if (nr !== sr || nc !== sc) ctx.fillRect(ox + nc * cell, oy + nr * cell, cell, cell)
      }
    }
  }

  // 单元格
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9
    const x = ox + c * cell, y = oy + r * cell
    const val = grid.value[i]
    const isFixed = fixed.value[i]
    const conflict = conflictsAt(i)

    // 背景
    ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(30,41,59,0.4)' : 'rgba(15,23,42,0.6)'
    ctx.fillRect(x, y, cell, cell)

    if (val !== 0) {
      ctx.save()
      if (conflict) {
        ctx.shadowColor = '#ef4444'
        ctx.shadowBlur = 10
        ctx.fillStyle = '#ef4444'
      } else if (isFixed) {
        ctx.shadowColor = '#3b82f6'
        ctx.shadowBlur = 6
        ctx.fillStyle = '#e2e8f0'
      } else {
        ctx.shadowColor = '#22c55e'
        ctx.shadowBlur = 6
        ctx.fillStyle = '#4ade80'
      }
      ctx.font = '700 26px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(val), x + cell / 2, y + cell / 2 + 1)
      ctx.restore()
    }
  }

  // 网格线
  ctx.strokeStyle = 'rgba(71,85,105,0.5)'
  ctx.lineWidth = 1
  for (let i = 0; i <= 9; i++) {
    ctx.beginPath()
    ctx.moveTo(ox + i * cell, oy)
    ctx.lineTo(ox + i * cell, oy + gridW)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(ox, oy + i * cell)
    ctx.lineTo(ox + gridW, oy + i * cell)
    ctx.stroke()
  }
  // 粗线（宫格）
  ctx.strokeStyle = '#3b82f6'
  ctx.lineWidth = 2.5
  ctx.shadowColor = '#3b82f6'
  ctx.shadowBlur = 4
  for (let i = 0; i <= 9; i += 3) {
    ctx.beginPath()
    ctx.moveTo(ox + i * cell, oy)
    ctx.lineTo(ox + i * cell, oy + gridW)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(ox, oy + i * cell)
    ctx.lineTo(ox + gridW, oy + i * cell)
    ctx.stroke()
  }
  ctx.shadowBlur = 0

  // 选中格边框
  if (selected.value >= 0) {
    const sr = Math.floor(selected.value / 9), sc = selected.value % 9
    ctx.strokeStyle = '#60a5fa'
    ctx.lineWidth = 3
    ctx.shadowColor = '#60a5fa'
    ctx.shadowBlur = 8
    ctx.strokeRect(ox + sc * cell + 1, oy + sr * cell + 1, cell - 2, cell - 2)
    ctx.shadowBlur = 0
  }
}

function onPointer(e: PointerEvent) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const cell = 50
  const ox = Math.floor((W - 9 * cell) / 2)
  const oy = 48
  const c = Math.floor((x - ox) / cell)
  const r = Math.floor((y - oy) / cell)
  if (r >= 0 && r < 9 && c >= 0 && c < 9) {
    selected.value = r * 9 + c
    play('click')
    draw()
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
    return
  }
  if (status.value !== 'running') return
  if (e.key >= '1' && e.key <= '9') {
    e.preventDefault()
    placeNumber(Number(e.key))
  } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
    e.preventDefault()
    eraseCell()
  } else if (e.key === 'h' || e.key === 'H') {
    e.preventDefault()
    useHint()
  } else if (e.key === 'ArrowUp' && selected.value >= 9) {
    e.preventDefault(); selected.value -= 9; play('click'); draw()
  } else if (e.key === 'ArrowDown' && selected.value < 72) {
    e.preventDefault(); selected.value += 9; play('click'); draw()
  } else if (e.key === 'ArrowLeft' && selected.value % 9 > 0) {
    e.preventDefault(); selected.value -= 1; play('click'); draw()
  } else if (e.key === 'ArrowRight' && selected.value % 9 < 8) {
    e.preventDefault(); selected.value += 1; play('click'); draw()
  }
}

function setDifficulty(d: Difficulty) {
  difficulty.value = d
  play('select')
}

onMounted(() => {
  const canvas = canvasRef.value!
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
  newPuzzle()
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
    title="数独"
    :ratio="480/540"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#3b82f6"
    instructions="点击格子选中 · 数字键 1-9 填入 · Delete 清除 · H 提示 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">难度 <b>{{ DIFF_LABEL[difficulty] }}</b></span>
      <span class="gs-chip">步数 <b>{{ moves }}</b></span>
      <span class="gs-chip">用时 <b>{{ formatTime(elapsed) }}</b></span>
      <span class="gs-chip gs-chip--accent">提示 <b>{{ hintsLeft }}/3</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在 9×9 网格中填入数字 1-9，使每行、每列、每个 3×3 宫格内数字不重复。</p>
        <h3>操作</h3>
        <ul>
          <li>点击格子选中，<kbd>1</kbd>-<kbd>9</kbd> 填入数字</li>
          <li><kbd>Delete</kbd> / <kbd>Backspace</kbd> 清除</li>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 移动选中格</li>
          <li><kbd>H</kbd> 使用提示（共 3 次）</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>难度选择</h3>
        <div class="gs-btns" style="margin-top:4px">
          <button
            class="gs-btn"
            :class="{ 'gs-btn--ghost': difficulty !== 'easy' }"
            type="button"
            style="padding:6px 14px;font-size:0.8125rem"
            @click="setDifficulty('easy')"
          >简单</button>
          <button
            class="gs-btn"
            :class="{ 'gs-btn--ghost': difficulty !== 'medium' }"
            type="button"
            style="padding:6px 14px;font-size:0.8125rem"
            @click="setDifficulty('medium')"
          >中等</button>
          <button
            class="gs-btn"
            :class="{ 'gs-btn--ghost': difficulty !== 'hard' }"
            type="button"
            style="padding:6px 14px;font-size:0.8125rem"
            @click="setDifficulty('hard')"
          >困难</button>
        </div>
        <h3>最佳用时</h3>
        <p class="gs-best" v-if="bestTime[difficulty]">{{ formatTime(bestTime[difficulty]) }}</p>
        <p v-else style="color:rgb(var(--color-text-secondary-rgb));font-size:0.8125rem">暂无记录</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🔢</div>
          <h2 class="gs-title">数独</h2>
          <p class="gs-sub">Sudoku · 30+ 题目 · 三档难度</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">完成！</h2>
          <p class="gs-score">用时 <b>{{ formatTime(elapsed) }}</b> · 步数 <b>{{ moves }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : (bestTime[difficulty] ? `最佳 ${formatTime(bestTime[difficulty])}` : '') }}</p>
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
}
</style>
