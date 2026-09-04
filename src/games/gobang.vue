<template>
  <GameShell
    title="五子棋"
    :ratio="1"
    :show-restart="state !== 'idle'"
    accent="#a78bfa"
    instructions="点击交叉点落子 · 先连成五子者胜 · 支持悔棋"
    @restart="newGame"
  >
    <template #hud>
      <span class="gs-chip"
        >模式 <b>{{ modeLabel }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >回合 <b>{{ turnLabel }}</b></span
      >
      <span class="gs-chip"
        >手数 <b>{{ history.length }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >战绩 <b>{{ wins }}胜 {{ losses }}负 {{ draws }}平</b></span
      >
    </template>

    <canvas
      ref="canvasRef"
      class="board"
      @click="onTap"
      @mousemove="onHover"
      @mouseleave="clearHover"
    />

    <template #info>
      <div class="gs-info">
        <h3>规则</h3>
        <p>黑白轮流落子，横、竖、斜任一方向先连成 5 子者获胜。</p>
        <h3>操作</h3>
        <ul>
          <li>点击棋盘交叉点落子</li>
          <li>悔棋：双人退一步，人机退两步</li>
        </ul>
        <h3>对战 AI</h3>
        <p>选择「人机对战」，你执黑先行，白棋由电脑实时评估攻防落子。</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="state === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⚫</div>
          <h2 class="gs-title">五子棋</h2>
          <p class="gs-sub">选择对战模式</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="chooseMode('ai')">人机对战</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="chooseMode('pvp')">
              双人对弈
            </button>
          </div>
        </div>
      </div>
      <div v-else-if="state === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title" :class="resultClass">{{ resultText }}</h2>
          <p class="gs-sub">{{ wins }} 胜 · {{ losses }} 负 · {{ draws }} 平</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="newGame">再来一局</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="backToMenu">换个模式</button>
          </div>
        </div>
      </div>
    </template>

    <template #actions>
      <button class="gs-action" type="button" :disabled="!canUndo" @click="undo">
        <AppIcon icon="ms:undo" :size="18" />
      </button>
    </template>
  </GameShell>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useCanvasStage } from '@/composables/useCanvas'
import GameShell from '@/components/games/GameShell.vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const N = 15
const SCORE_KEY = 'h5g:gobang-score'

const { canvasRef, ctxRef, size, registerTargetEvent } = useCanvasStage({ pauseWhenHidden: false })

const state = ref('idle') // idle | playing | over
const mode = ref('ai') // ai | pvp
const currentPlayer = ref(1) // 1 black(你/先), 2 white
const history = ref([])
const winner = ref(0) // 0 none, 1, 2, 3 draw
const winLine = ref([])
const thinking = ref(false)
const hover = ref({ x: -1, y: -1 })

const rec = readRec()
const wins = ref(rec.w)
const losses = ref(rec.l)
const draws = ref(rec.d)

let board = emptyBoard()
let aiTimer = 0

function emptyBoard() {
  return Array.from({ length: N }, () => Array(N).fill(0))
}
function readRec() {
  try {
    const raw = JSON.parse(localStorage.getItem(SCORE_KEY) || '{}')
    return { w: raw.w || 0, l: raw.l || 0, d: raw.d || 0 }
  } catch {
    return { w: 0, l: 0, d: 0 }
  }
}
function saveRec() {
  try {
    localStorage.setItem(
      SCORE_KEY,
      JSON.stringify({ w: wins.value, l: losses.value, d: draws.value })
    )
  } catch {
    /* ignore */
  }
}

const modeLabel = computed(() => (mode.value === 'ai' ? '人机' : '双人'))
const turnLabel = computed(() => {
  if (state.value === 'over') return winner.value === 3 ? '平局' : winnerLabel()
  if (mode.value === 'ai') return currentPlayer.value === 1 ? '你(黑)' : 'AI(白)'
  return currentPlayer.value === 1 ? '黑' : '白'
})
function winnerLabel() {
  if (mode.value === 'ai') return winner.value === 1 ? '你胜' : 'AI胜'
  return winner.value === 1 ? '黑胜' : '白胜'
}
const resultText = computed(() => {
  if (winner.value === 3) return '平局'
  if (mode.value === 'ai') return winner.value === 1 ? '你赢了！' : '电脑获胜'
  return winner.value === 1 ? '黑棋获胜！' : '白棋获胜！'
})
const resultClass = computed(() =>
  winner.value === 1 || (mode.value === 'pvp' && winner.value !== 3)
    ? 'gs-title--win'
    : 'gs-title--lose'
)
const canUndo = computed(
  () => state.value === 'playing' && history.value.length > 0 && !thinking.value
)

function cell() {
  return Math.min(size.width, size.height) / (N + 1)
}
function ox() {
  return (size.width - cell() * (N - 1)) / 2
}
function oy() {
  return (size.height - cell() * (N - 1)) / 2
}

function chooseMode(m) {
  unlock()
  mode.value = m
  newGame()
}
function newGame() {
  window.clearTimeout(aiTimer)
  board = emptyBoard()
  history.value = []
  currentPlayer.value = 1
  winner.value = 0
  winLine.value = []
  thinking.value = false
  state.value = 'playing'
  play('start')
  draw()
}
function backToMenu() {
  state.value = 'idle'
  draw()
}

function inB(x, y) {
  return x >= 0 && y >= 0 && x < N && y < N
}

function place(x, y, player) {
  board[x][y] = player
  history.value.push({ x, y, player })
}

function onTap(e) {
  if (state.value !== 'playing' || thinking.value) return
  if (mode.value === 'ai' && currentPlayer.value === 2) return
  const { x, y } = toCell(e)
  if (!inB(x, y) || board[x][y] !== 0) return
  doMove(x, y, currentPlayer.value)
}

function toCell(e) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const mx = e.clientX - rect.left
  const my = e.clientY - rect.top
  const c = cell()
  const x = Math.round((mx - ox()) / c)
  const y = Math.round((my - oy()) / c)
  return { x, y }
}

function doMove(x, y, player) {
  place(x, y, player)
  play('block')
  const line = winAt(x, y, player)
  if (line) {
    winLine.value = line
    endGame(player)
    draw()
    return
  }
  if (history.value.length >= N * N) {
    endGame(3)
    draw()
    return
  }
  currentPlayer.value = player === 1 ? 2 : 1
  draw()
  if (mode.value === 'ai' && currentPlayer.value === 2) {
    thinking.value = true
    aiTimer = window.setTimeout(aiMove, 360)
  }
}

function endGame(w) {
  winner.value = w
  state.value = 'over'
  if (mode.value === 'ai') {
    if (w === 1) {
      wins.value += 1
      play('win')
    } else if (w === 2) {
      losses.value += 1
      play('lose')
    } else {
      draws.value += 1
      play('draw')
    }
    saveRec()
  } else {
    play(w === 3 ? 'draw' : 'win')
  }
}

function undo() {
  if (!canUndo.value) return
  const steps = mode.value === 'ai' ? 2 : 1
  for (let i = 0; i < steps; i++) {
    const last = history.value.pop()
    if (!last) break
    board[last.x][last.y] = 0
  }
  winner.value = 0
  winLine.value = []
  state.value = 'playing'
  currentPlayer.value = mode.value === 'ai' ? 1 : history.value.length % 2 === 0 ? 1 : 2
  thinking.value = false
  play('click')
  draw()
}

/* ───────── AI：基于棋型评分的攻防启发式 ───────── */
const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

function lineScore(count, open) {
  if (count >= 5) return 1e7
  if (count === 4) return open === 2 ? 1e6 : open === 1 ? 1e5 : 0
  if (count === 3) return open === 2 ? 1e4 : open === 1 ? 1e3 : 0
  if (count === 2) return open === 2 ? 1e2 : open === 1 ? 10 : 0
  if (count === 1) return open === 2 ? 5 : open === 1 ? 1 : 0
  return 0
}

function scoreAt(x, y, who) {
  let total = 0
  for (const [dx, dy] of DIRS) {
    let count = 1
    let open = 0
    let i = 1
    while (inB(x + dx * i, y + dy * i) && board[x + dx * i][y + dy * i] === who) {
      count++
      i++
    }
    if (inB(x + dx * i, y + dy * i) && board[x + dx * i][y + dy * i] === 0) open++
    i = 1
    while (inB(x - dx * i, y - dy * i) && board[x - dx * i][y - dy * i] === who) {
      count++
      i++
    }
    if (inB(x - dx * i, y - dy * i) && board[x - dx * i][y - dy * i] === 0) open++
    total += lineScore(count, open)
  }
  return total
}

function candidates() {
  const set = new Set()
  let any = false
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      if (board[x][y] !== 0) {
        any = true
        for (let dx = -2; dx <= 2; dx++) {
          for (let dy = -2; dy <= 2; dy++) {
            const nx = x + dx
            const ny = y + dy
            if (inB(nx, ny) && board[nx][ny] === 0) set.add(nx * N + ny)
          }
        }
      }
    }
  }
  if (!any) return [{ x: (N - 1) / 2, y: (N - 1) / 2 }]
  return [...set].map((k) => ({ x: Math.floor(k / N), y: k % N }))
}

function aiMove() {
  if (state.value !== 'playing') {
    thinking.value = false
    return
  }
  const AI = 2
  const YOU = 1
  const list = candidates()
  let best = list[0]
  let bestVal = -1
  for (const { x, y } of list) {
    const attack = scoreAt(x, y, AI)
    const defend = scoreAt(x, y, YOU)
    const val = attack + defend * 0.85 + Math.random() * 2
    if (val > bestVal) {
      bestVal = val
      best = { x, y }
    }
  }
  thinking.value = false
  doMove(best.x, best.y, AI)
}

function winAt(x, y, player) {
  for (const [dx, dy] of DIRS) {
    const line = [{ x, y }]
    for (let i = 1; i < 5; i++) {
      const nx = x + dx * i
      const ny = y + dy * i
      if (inB(nx, ny) && board[nx][ny] === player) line.push({ x: nx, y: ny })
      else break
    }
    for (let i = 1; i < 5; i++) {
      const nx = x - dx * i
      const ny = y - dy * i
      if (inB(nx, ny) && board[nx][ny] === player) line.unshift({ x: nx, y: ny })
      else break
    }
    if (line.length >= 5) return line
  }
  return null
}

/* ───────── 绘制 ───────── */
function draw() {
  const ctx = ctxRef.value
  if (!ctx || !size.width || !size.height) return
  const W = size.width
  const H = size.height
  const c = cell()
  const X0 = ox()
  const Y0 = oy()

  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#e8c07a')
  bg.addColorStop(1, '#d9a95c')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.strokeStyle = 'rgba(80,50,10,0.55)'
  ctx.lineWidth = 1
  for (let i = 0; i < N; i++) {
    ctx.beginPath()
    ctx.moveTo(X0 + i * c, Y0)
    ctx.lineTo(X0 + i * c, Y0 + (N - 1) * c)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(X0, Y0 + i * c)
    ctx.lineTo(X0 + (N - 1) * c, Y0 + i * c)
    ctx.stroke()
  }

  ctx.fillStyle = 'rgba(80,50,10,0.75)'
  for (const sx of [3, 7, 11]) {
    for (const sy of [3, 7, 11]) {
      ctx.beginPath()
      ctx.arc(X0 + sx * c, Y0 + sy * c, Math.max(3, c * 0.09), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 悬停预览
  if (
    state.value === 'playing' &&
    hover.value.x >= 0 &&
    board[hover.value.x]?.[hover.value.y] === 0 &&
    !(mode.value === 'ai' && currentPlayer.value === 2)
  ) {
    ctx.globalAlpha = 0.4
    drawStone(ctx, X0 + hover.value.x * c, Y0 + hover.value.y * c, c * 0.4, currentPlayer.value)
    ctx.globalAlpha = 1
  }

  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      if (board[x][y]) drawStone(ctx, X0 + x * c, Y0 + y * c, c * 0.4, board[x][y])
    }
  }

  // 最后一手
  const last = history.value[history.value.length - 1]
  if (last) {
    ctx.strokeStyle = '#f43f5e'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(X0 + last.x * c, Y0 + last.y * c, c * 0.44, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 胜利连线
  if (winLine.value.length) {
    const a = winLine.value[0]
    const b = winLine.value[winLine.value.length - 1]
    ctx.strokeStyle = 'rgba(52,211,153,0.9)'
    ctx.lineWidth = Math.max(3, c * 0.12)
    ctx.lineCap = 'round'
    ctx.shadowColor = 'rgba(52,211,153,0.9)'
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.moveTo(X0 + a.x * c, Y0 + a.y * c)
    ctx.lineTo(X0 + b.x * c, Y0 + b.y * c)
    ctx.stroke()
    ctx.shadowBlur = 0
  }
}

function drawStone(ctx, cx, cy, r, player) {
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 4
  ctx.shadowOffsetY = 2
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r)
  if (player === 1) {
    g.addColorStop(0, '#5b5b5b')
    g.addColorStop(1, '#000')
  } else {
    g.addColorStop(0, '#fff')
    g.addColorStop(1, '#c9c9c9')
  }
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function onHover(e) {
  if (state.value !== 'playing') return
  hover.value = toCell(e)
  draw()
}
function clearHover() {
  hover.value = { x: -1, y: -1 }
  draw()
}

watch(
  () => [size.width, size.height],
  () => draw(),
  { deep: false }
)

registerTargetEvent(window, 'resize', () => draw())
onBeforeUnmount(() => window.clearTimeout(aiTimer))

void muted
</script>

<style scoped>
.board {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
}
</style>
