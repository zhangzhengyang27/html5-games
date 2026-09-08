<script setup>
/**
 * 数织（Picross / Nonogram）
 * 根据行/列数字提示填充网格，完成图案即过关。
 * 3 个预设关卡：5x5 简单、10x10 中等、10x10 困难。
 * 左键填色，右键标记 X；触屏可切换模式。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:nonogram-game-best'
const W = 480
const H = 480

// ─── 关卡定义（1=填充，0=空）───
const LEVELS = [
  {
    name: '5x5 简单',
    size: 5,
    pattern: [
      [0, 1, 0, 1, 0],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0],
    ],
  },
  {
    name: '10x10 中等',
    size: 10,
    pattern: [
      [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 1, 1, 1, 1, 0, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 1, 1, 1, 1, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
  {
    name: '10x10 困难',
    size: 10,
    pattern: [
      [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 1, 1, 1, 1, 0, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 1, 1, 0, 1, 1, 0, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
      [0, 1, 0, 0, 0, 0, 0, 0, 1, 0],
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    ],
  },
]

const canvasRef = ref(null)
const levelIndex = ref(0)
const status = ref('idle') // idle | running | won
const moves = ref(0)
const elapsed = ref(0)
const best = ref(readBest())
const newRecord = ref(false)
const markMode = ref(false) // false=填色, true=标记X

let ctx = null
let grid = [] // 0=空 1=填 2=X
let timer = null
let startTime = 0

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

function currentLevel() {
  return LEVELS[levelIndex.value]
}

function computeRowClues(pattern) {
  return pattern.map((row) => {
    const clues = []
    let run = 0
    for (const v of row) {
      if (v === 1) run++
      else if (run > 0) {
        clues.push(run)
        run = 0
      }
    }
    if (run > 0) clues.push(run)
    return clues.length ? clues : [0]
  })
}

function computeColClues(pattern) {
  const size = pattern[0].length
  const clues = []
  for (let c = 0; c < size; c++) {
    const col = []
    for (let r = 0; r < pattern.length; r++) col.push(pattern[r][c])
    let run = 0
    const clue = []
    for (const v of col) {
      if (v === 1) run++
      else if (run > 0) {
        clue.push(run)
        run = 0
      }
    }
    if (run > 0) clue.push(run)
    clues.push(clue.length ? clue : [0])
  }
  return clues
}

function initGrid() {
  const size = currentLevel().size
  grid = Array.from({ length: size }, () => Array(size).fill(0))
}

function start() {
  unlock()
  initGrid()
  moves.value = 0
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

function checkWin() {
  const pattern = currentLevel().pattern
  for (let r = 0; r < pattern.length; r++) {
    for (let c = 0; c < pattern[r].length; c++) {
      const filled = grid[r][c] === 1
      if (pattern[r][c] === 1 && !filled) return false
      if (pattern[r][c] === 0 && filled) return false
    }
  }
  return true
}

function finish() {
  status.value = 'won'
  if (timer) clearInterval(timer)
  elapsed.value = Math.floor((Date.now() - startTime) / 1000)
  if (best.value === 0 || elapsed.value < best.value) {
    best.value = elapsed.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('win')
  draw()
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  const lv = currentLevel()
  const size = lv.size
  const clueLeft = size <= 5 ? 60 : 70
  const clueTop = size <= 5 ? 60 : 70
  const pad = 16
  const cell = Math.min((W - clueLeft - pad) / size, (H - clueTop - pad) / size)
  const gx = clueLeft
  const gy = clueTop

  if (x < gx || x >= gx + cell * size || y < gy || y >= gy + cell * size) return

  const col = Math.floor((x - gx) / cell)
  const row = Math.floor((y - gy) / cell)
  if (row < 0 || row >= size || col < 0 || col >= size) return

  const isRight = e.button === 2
  const doMark = isRight || markMode.value

  if (doMark) {
    // 标记 X：空 <-> X
    if (grid[row][col] === 2) grid[row][col] = 0
    else if (grid[row][col] === 0) grid[row][col] = 2
    play('select')
  } else {
    // 填色：空 <-> 填
    if (grid[row][col] === 1) grid[row][col] = 0
    else grid[row][col] = 1
    play('click')
  }
  moves.value++

  if (checkWin()) {
    finish()
  } else {
    draw()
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

  const lv = currentLevel()
  const size = lv.size
  const clueLeft = size <= 5 ? 60 : 70
  const clueTop = size <= 5 ? 60 : 70
  const pad = 16
  const cell = Math.min((W - clueLeft - pad) / size, (H - clueTop - pad) / size)
  const gx = clueLeft
  const gy = clueTop
  const accent = '#f59e0b'

  const rowClues = computeRowClues(lv.pattern)
  const colClues = computeColClues(lv.pattern)

  // 列提示
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.font = `${size <= 5 ? 16 : 13}px var(--font-mono, monospace)`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  for (let c = 0; c < size; c++) {
    const clues = colClues[c]
    const cx = gx + c * cell + cell / 2
    for (let i = 0; i < clues.length; i++) {
      const cy = gy - 6 - (clues.length - 1 - i) * (size <= 5 ? 18 : 14)
      ctx.fillText(String(clues[i]), cx, cy)
    }
  }

  // 行提示
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let r = 0; r < size; r++) {
    const clues = rowClues[r]
    const cy = gy + r * cell + cell / 2
    for (let i = 0; i < clues.length; i++) {
      const cx = gx - 8 - (clues.length - 1 - i) * (size <= 5 ? 20 : 16)
      ctx.fillText(String(clues[i]), cx, cy)
    }
  }

  // 网格
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const x = gx + c * cell
      const y = gy + r * cell
      const state = grid[r][c]

      // 单元格背景
      ctx.fillStyle = 'rgba(255,255,255,0.04)'
      ctx.fillRect(x, y, cell, cell)

      if (state === 1) {
        ctx.save()
        ctx.shadowColor = accent
        ctx.shadowBlur = 8
        ctx.fillStyle = accent
        const inset = cell * 0.08
        roundRect(x + inset, y + inset, cell - inset * 2, cell - inset * 2, cell * 0.12)
        ctx.fill()
        ctx.restore()
      } else if (state === 2) {
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'
        ctx.lineWidth = Math.max(2, cell * 0.06)
        const inset = cell * 0.25
        ctx.beginPath()
        ctx.moveTo(x + inset, y + inset)
        ctx.lineTo(x + cell - inset, y + cell - inset)
        ctx.moveTo(x + cell - inset, y + inset)
        ctx.lineTo(x + inset, y + cell - inset)
        ctx.stroke()
      }
    }
  }

  // 网格线
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 1
  for (let i = 0; i <= size; i++) {
    ctx.beginPath()
    ctx.moveTo(gx + i * cell, gy)
    ctx.lineTo(gx + i * cell, gy + size * cell)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(gx, gy + i * cell)
    ctx.lineTo(gx + size * cell, gy + i * cell)
    ctx.stroke()
  }

  // 每 5 格加粗线
  if (size >= 10) {
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'
    ctx.lineWidth = 2
    for (let i = 0; i <= size; i += 5) {
      ctx.beginPath()
      ctx.moveTo(gx + i * cell, gy)
      ctx.lineTo(gx + i * cell, gy + size * cell)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(gx, gy + i * cell)
      ctx.lineTo(gx + size * cell, gy + i * cell)
      ctx.stroke()
    }
  }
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
  initGrid()
  draw()
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="数织"
    :ratio="1"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#f59e0b"
    instructions="左键填色 · 右键标记 X · 完成图案即过关"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">关卡 <b>{{ currentLevel().name }}</b></span>
      <span class="gs-chip">步数 <b>{{ moves }}</b></span>
      <span class="gs-chip">用时 <b>{{ formatTime(elapsed) }}</b></span>
      <span class="gs-chip gs-chip--accent">最佳 <b>{{ best ? formatTime(best) : '—' }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointerDown"
      @contextmenu.prevent
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>根据行/列的数字提示填充网格。数字表示该行/列中连续填充格的数量，多个数字表示多段连续填充，中间至少隔一个空格。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>左键</kbd> 填充 / 取消填充</li>
          <li><kbd>右键</kbd> 标记 X / 取消标记</li>
          <li>触屏可点击下方按钮切换模式</li>
        </ul>
        <h3>最佳用时</h3>
        <p class="gs-best">{{ best ? formatTime(best) : '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🧩</div>
          <h2 class="gs-title">数织</h2>
          <p class="gs-sub">Picross · 根据提示还原图案</p>
          <div class="gs-btns">
            <select v-model="levelIndex" class="nono-select" @change="play('click')">
              <option v-for="(lv, i) in LEVELS" :key="i" :value="i">{{ lv.name }}</option>
            </select>
          </div>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">图案完成！</h2>
          <p class="gs-score">用时 <b>{{ formatTime(elapsed) }}</b> · 步数 <b>{{ moves }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : `最佳用时 ${formatTime(best)}` }}</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="start">再来一局</button>
            <button
              v-if="levelIndex < LEVELS.length - 1"
              class="gs-btn gs-btn--ghost"
              type="button"
              @click="levelIndex++; start()"
            >下一关</button>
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
.nono-select {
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
