<script setup>
/**
 * 扫雷 — Minesweeper
 * 经典扫雷：翻开无雷格、数字提示、插旗标记、首击安全（首格 3×3 不布雷）、
 * 空白区域洪泛展开、数字格单击执行 chord（旗数达标时翻开邻格）。
 * 借鉴 GitHub 常见 vanilla 实现（chourouk5885/minesweeper 等）的成熟交互。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:minesweeper-game-best'
const W = 400
const H = 400
const DIFFS = {
  easy: { rows: 9, cols: 9, mines: 10, label: '初级 9×9' },
  normal: { rows: 12, cols: 12, mines: 24, label: '中级 12×12' },
  hard: { rows: 16, cols: 16, mines: 48, label: '高级 16×16' },
}
/** 经典数字配色（与 Linear 调和的柔和亮色） */
const NUM_COLORS = [
  '',
  '#4cc2ff',
  '#34d399',
  '#fbbf24',
  '#fb923c',
  '#f472b6',
  '#a855f7',
  '#38bdf8',
  '#94a3b8',
]

const canvasRef = ref(null)
const diff = ref('easy')
const score = ref(0) // 已翻开格数
const flags = ref(0)
const time = ref(0)
const best = ref(readBest())
const status = ref('idle') // idle | running | over | won
const newRecord = ref(false)
const flagMode = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let acc = 0
let board = []
let rows = 9
let cols = 9
let mineCount = 10
let revealedCount = 0
let safeClick = false // 首击安全已消费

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

function cellAt(r, c) {
  return r >= 0 && r < rows && c >= 0 && c < cols ? board[r][c] : null
}

function initBoard(excludeR = -1, excludeC = -1) {
  rows = DIFFS[diff.value].rows
  cols = DIFFS[diff.value].cols
  mineCount = DIFFS[diff.value].mines
  board = []
  for (let r = 0; r < rows; r++) {
    board.push([])
    for (let c = 0; c < cols; c++) {
      board[r].push({ mine: false, revealed: false, flagged: false, adj: 0 })
    }
  }
  // 首击安全：首格 3×3 邻域不布雷
  let placed = 0
  while (placed < mineCount) {
    const r = Math.floor(Math.random() * rows)
    const c = Math.floor(Math.random() * cols)
    const near =
      Math.abs(r - excludeR) <= 1 && Math.abs(c - excludeC) <= 1
    if (board[r][c].mine || near) continue
    board[r][c].mine = true
    placed++
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let n = 0
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue
          if (cellAt(r + dr, c + dc)?.mine) n++
        }
      }
      board[r][c].adj = n
    }
  }
}

function fullReset() {
  initBoard()
  score.value = 0
  flags.value = 0
  time.value = 0
  acc = 0
  revealedCount = 0
  safeClick = false
  newRecord.value = false
}

function start() {
  unlock()
  // 开始/重开/切难度统一重开：先停旧循环再重置棋盘
  cancelAnimationFrame(raf)
  fullReset()
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (win && time.value > best.value) {
    best.value = time.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(win ? 'win' : 'explode')
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 100) / 16.67 : 1
  lastTs = ts
  if (dt > 0) {
    acc += dt
    if (acc >= 60) {
      acc = 0
      time.value++
    }
  }
  raf = requestAnimationFrame(loop)
}

function reveal(r, c) {
  let cell = cellAt(r, c)
  if (!cell || cell.revealed || cell.flagged) return
  if (!safeClick) {
    // 首击安全：若首格是雷则整体重布（排除首格 3×3），并重新取引用
    if (cell.mine) {
      initBoard(r, c)
      cell = cellAt(r, c)
    }
    safeClick = true
  }
  if (cell.mine) {
    cell.boom = true
    lose()
    draw()
    return
  }
  cell.revealed = true
  revealedCount++
  if (cell.adj === 0) {
    // 洪泛展开空白邻域
    const queue = [[r, c]]
    while (queue.length) {
      const [qr, qc] = queue.pop()
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nb = cellAt(qr + dr, qc + dc)
          if (nb && !nb.revealed && !nb.flagged) {
            nb.revealed = true
            revealedCount++
            if (nb.adj === 0 && !nb.mine) queue.push([qr + dr, qc + dc])
          }
        }
      }
    }
  }
  score.value = revealedCount
  play('pop')
  checkWin()
  draw()
}

function chord(r, c) {
  const cell = cellAt(r, c)
  if (!cell || !cell.revealed || cell.adj === 0) return
  let flagN = 0
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (cellAt(r + dr, c + dc)?.flagged) flagN++
    }
  }
  if (flagN !== cell.adj) return
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nb = cellAt(r + dr, c + dc)
      if (nb && !nb.flagged && !nb.revealed) reveal(r + dr, c + dc)
    }
  }
  draw()
}

function toggleFlag(r, c) {
  const cell = cellAt(r, c)
  if (!cell || cell.revealed) return
  cell.flagged = !cell.flagged
  flags.value += cell.flagged ? 1 : -1
  play('select')
  draw()
}

function checkWin() {
  if (revealedCount === rows * cols - mineCount) finish(true)
}

function lose() {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].mine && !board[r][c].flagged) board[r][c].revealed = true
    }
  }
  draw()
  finish(false)
}

function onPointer(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const c = Math.floor(x / (W / cols))
  const r = Math.floor(y / (H / rows))
  const cell = cellAt(r, c)
  if (!cell) return
  if (e.button === 2 || flagMode.value) {
    toggleFlag(r, c)
  } else if (cell.revealed) {
    chord(r, c)
  } else {
    reveal(r, c)
  }
}

function onContextMenu(e) {
  e.preventDefault()
}
function onKeyDown(e) {
  if (e.key === 'f' || e.key === 'F') flagMode.value = !flagMode.value
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  initBoard()
  draw()
  canvas.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  canvasRef.value?.removeEventListener('contextmenu', onContextMenu)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => {
  if (!m) unlock()
})

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const cw = W / cols
  const ch = H / rows

  // 底板
  ctx.fillStyle = '#0b0c0d'
  ctx.fillRect(0, 0, W, H)

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = board[r][c]
      const x = c * cw
      const y = r * ch
      const pad = 1
      if (cell.revealed) {
        ctx.fillStyle = cell.boom ? '#3a1114' : '#101113'
        ctx.fillRect(x + pad, y + pad, cw - pad * 2, ch - pad * 2)
        if (cell.boom) {
          ctx.strokeStyle = '#f87171'
          ctx.lineWidth = 2
          ctx.strokeRect(x + pad + 1, y + pad + 1, cw - pad * 2 - 2, ch - pad * 2 - 2)
        }
        if (cell.mine && cell.boom) {
          drawEmoji('💣', x + cw / 2, y + ch / 2, cw * 0.62)
        } else if (cell.mine && cell.flagged) {
          drawEmoji('🚩', x + cw / 2, y + ch / 2, cw * 0.56)
        } else if (cell.adj > 0 && !cell.mine) {
          ctx.fillStyle = NUM_COLORS[cell.adj]
          ctx.font = `700 ${Math.round(cw * 0.5)}px Inter, system-ui, sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(cell.adj), x + cw / 2, y + ch / 2 + 1)
        }
      } else {
        // 未翻开：Linear 表面阶差 + 半透明细边
        ctx.fillStyle = '#1c1d1e'
        ctx.fillRect(x + pad, y + pad, cw - pad * 2, ch - pad * 2)
        ctx.strokeStyle = 'rgba(255,255,255,0.05)'
        ctx.lineWidth = 1
        ctx.strokeRect(x + pad + 0.5, y + pad + 0.5, cw - pad * 2 - 1, ch - pad * 2 - 1)
        if (cell.flagged) {
          drawEmoji('🚩', x + cw / 2, y + ch / 2, cw * 0.56)
        }
      }
    }
  }
}

function drawEmoji(emoji, x, y, size) {
  ctx.font = `${Math.round(size)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(emoji, x, y + 1)
}
</script>

<template>
  <GameShell
    title="扫雷"
    :ratio="1"
    :show-restart="status !== 'idle'"
    accent="#7170ff"
    instructions="左键翻开 · 右键/插旗模式 标雷 · 点击数字格快速展开周围 · F 切换插旗模式"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >剩余雷 <b>{{ Math.max(mineCount - flags, 0) }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >用时 <b>{{ time }}s</b></span
      >
      <span class="gs-chip"
        >最快 <b>{{ best || '—' }}s</b></span
      >
      <span class="gs-chip gs-chip--life">
        <button class="gs-action" type="button" :class="{ 'is-flag': flagMode }" @click="flagMode = !flagMode">
          🚩 插旗
        </button>
      </span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>翻开所有不含雷的格子即获胜。数字表示周围 8 格的地雷数，用数字推理避开地雷。</p>
        <h3>操作</h3>
        <ul>
          <li>左键 / 触屏点击：翻开格子</li>
          <li>右键（或 🚩 插旗按钮 / <kbd>F</kbd>）：标记地雷</li>
          <li>点击已翻开的数字格：若周围旗数与数字相等，自动展开其余格子</li>
        </ul>
        <h3>难度</h3>
        <p>
          <label class="gs-radio" v-for="(d, key) in DIFFS" :key="key">
            <input type="radio" :value="key" v-model="diff" @change="start" />
            <span>{{ d.label }}</span>
          </label>
        </p>
        <h3>最快纪录</h3>
        <p class="gs-best">{{ best ? `${best}s` : '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">💣</div>
          <h2 class="gs-title">扫雷</h2>
          <p class="gs-sub">经典扫雷 · 首击必安全</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">踩到雷了！</h2>
          <p class="gs-score">
            用时 <b>{{ time }}s</b> · 翻开 <b>{{ score }}</b> 格
          </p>
          <p class="gs-sub">最快纪录 {{ best ? `${best}s` : '—' }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">全部排雷成功！</h2>
          <p class="gs-score">
            用时 <b>{{ time }}s</b>
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最快纪录 ${best}s` }}</p>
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
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.gs-action {
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 600;
  gap: 2px;
  padding: 0 10px;
  min-width: 0;
}
.gs-action.is-flag {
  background: rgb(113 112 255 / 0.16);
  color: #7170ff;
}
.gs-radio {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
  cursor: pointer;
  color: rgb(var(--color-text-rgb) / 0.82);
}
.gs-radio input {
  accent-color: #7170ff;
}
</style>
