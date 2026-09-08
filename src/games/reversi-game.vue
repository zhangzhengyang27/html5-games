<script setup>
/**
 * 黑白棋 — Reversi / Othello
 * 8×8 经典黑白棋：双人对战或挑战启发式 AI。
 * 规则：落子夹住对手棋子即可翻转，无合法落子自动跳过，双方均无子可下即终局。
 * 借鉴 GitHub 上成熟的 vanilla 实现（权重表 + 贪心，参考 BeijiYang/Othello-Game 等）。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:reversi-game-best'
const W = 400
const H = 400
const N = 8
const EMPTY = 0
const BLACK = 1
const WHITE = 2

/** 位置权重表：角最高、边次之、C/X 格为陷阱（Linear 风格棋盘） */
const POS_W = [
  [100, -20, 10, 5, 5, 10, -20, 100],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [100, -20, 10, 5, 5, 10, -20, 100],
]

const canvasRef = ref(null)
const mode = ref('ai') // ai | 2p
const score = ref({ black: 2, white: 2 })
const turn = ref(BLACK)
const best = ref(readBest())
const status = ref('idle') // idle | running | over
const newRecord = ref(false)
const thinking = ref(false)
const passMsg = ref('')

let ctx = null
let board = []
let anims = []
let aiTimer = 0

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

function initBoard() {
  board = Array.from({ length: N }, () => Array(N).fill(EMPTY))
  board[3][3] = WHITE
  board[3][4] = BLACK
  board[4][3] = BLACK
  board[4][4] = WHITE
  anims = []
}

function inRange(r, c) {
  return r >= 0 && r < N && c >= 0 && c < N
}

/** 返回 (r,c) 落子后能翻转的对方棋子坐标数组 */
function flips(r, c, player) {
  if (!inRange(r, c) || board[r][c] !== EMPTY) return []
  const opp = player === BLACK ? WHITE : BLACK
  const dirs = [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ]
  const out = []
  for (const [dr, dc] of dirs) {
    const chain = []
    let nr = r + dr
    let nc = c + dc
    while (inRange(nr, nc) && board[nr][nc] === opp) {
      chain.push([nr, nc])
      nr += dr
      nc += dc
    }
    if (chain.length && inRange(nr, nc) && board[nr][nc] === player) {
      out.push(...chain)
    }
  }
  return out
}

function legalMoves(player) {
  const out = []
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (flips(r, c, player).length) out.push([r, c])
    }
  }
  return out
}

function countDiscs() {
  let b = 0
  let w = 0
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (board[r][c] === BLACK) b++
      else if (board[r][c] === WHITE) w++
    }
  }
  return { black: b, white: w }
}

function start() {
  unlock()
  initBoard()
  turn.value = BLACK
  status.value = 'running'
  passMsg.value = ''
  newRecord.value = false
  thinking.value = false
  aiTimer = 0
  updateScore()
  play('start')
  draw()
}

function updateScore() {
  score.value = countDiscs()
}

function place(r, c) {
  const player = turn.value
  const flipped = flips(r, c, player)
  if (!flipped.length) return false
  board[r][c] = player
  anims = anims.filter((a) => !(a.r === r && a.c === c))
  for (const [fr, fc] of flipped) {
    anims = anims.filter((a) => !(a.r === fr && a.c === fc))
    anims.push({ r: fr, c: fc, t: 0, from: player === BLACK ? WHITE : BLACK, to: player })
    board[fr][fc] = player
  }
  anims.push({ r, c, t: 0, from: EMPTY, to: player })
  play('move')
  updateScore()
  return true
}

function nextTurn() {
  const opp = turn.value === BLACK ? WHITE : BLACK
  if (legalMoves(opp).length) {
    turn.value = opp
    passMsg.value = ''
    // AI 回合：延迟思考后落子
    if (mode.value === 'ai' && turn.value === WHITE) {
      thinking.value = true
      aiTimer = 12
    }
  } else if (legalMoves(turn.value).length) {
    passMsg.value = `${turn.value === BLACK ? '黑方' : '白方'} 无子可下，自动跳过`
    play('select')
  } else {
    finish()
  }
}

function finish() {
  status.value = 'over'
  const { black, white } = countDiscs()
  const diffN = Math.abs(black - white)
  if (diffN > best.value) {
    best.value = diffN
    newRecord.value = true
    writeBest(best.value)
  }
  play('win')
}

/** AI：权重表 + 当前翻转数贪心，角优先（避免 C/X 陷阱） */
function aiMove() {
  const player = WHITE
  const moves = legalMoves(player)
  if (!moves.length) return
  let bestMove = moves[0]
  let bestScore = -Infinity
  for (const [r, c] of moves) {
    const flipped = flips(r, c, player)
    let s = POS_W[r][c] + flipped.length * 2
    // 下角后若紧邻格子随后会被对手占据，轻微惩罚开放 C/X
    if (board[r][c] === EMPTY) {
      const near = [
        [r - 1, c - 1],
        [r - 1, c],
        [r - 1, c + 1],
        [r, c - 1],
        [r, c + 1],
        [r + 1, c - 1],
        [r + 1, c],
        [r + 1, c + 1],
      ].filter(([nr, nc]) => inRange(nr, nc) && board[nr][nc] === EMPTY)
      s += (POS_W[r][c] > 50 ? 0 : near.length) * 4 // 开放度惩罚
    }
    if (s > bestScore) {
      bestScore = s
      bestMove = [r, c]
    }
  }
  place(bestMove[0], bestMove[1])
  thinking.value = false
  nextTurn()
}

function onPointer(e) {
  unlock()
  if (status.value !== 'running' || thinking.value) return
  if (mode.value === 'ai' && turn.value !== BLACK) return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const c = Math.floor(x / (W / N))
  const r = Math.floor(y / (H / N))
  if (place(r, c)) {
    nextTurn()
    draw()
  } else {
    play('error')
  }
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
  // 简单动画循环：翻转动画 + AI 延迟
  let raf = 0
  const loop = () => {
    let dirty = false
    for (const a of anims) {
      if (a.t < 1) {
        a.t += 0.14
        dirty = true
      }
    }
    anims = anims.filter((a) => a.t < 1)
    if (aiTimer > 0) {
      aiTimer--
      if (aiTimer === 0 && status.value === 'running' && thinking.value) {
        aiMove()
        dirty = true
      }
    }
    if (dirty) draw()
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)
  onBeforeUnmount(() => cancelAnimationFrame(raf))
})

watch(muted, (m) => {
  if (!m) unlock()
})

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const cell = W / N

  // 棋盘：Linear 风格深色格 + 半透明细线
  ctx.fillStyle = '#0d0e0f'
  ctx.fillRect(0, 0, W, H)
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#131415' : '#0f1011'
      ctx.fillRect(c * cell, r * cell, cell, cell)
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'
  ctx.lineWidth = 1
  for (let i = 0; i <= N; i++) {
    ctx.beginPath()
    ctx.moveTo(i * cell + 0.5, 0)
    ctx.lineTo(i * cell + 0.5, H)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, i * cell + 0.5)
    ctx.lineTo(W, i * cell + 0.5)
    ctx.stroke()
  }

  // 合法落子提示（当前玩家）
  const player = turn.value
  const moves = status.value === 'running' && !(mode.value === 'ai' && thinking.value) ? legalMoves(player) : []
  for (const [r, c] of moves) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.beginPath()
    ctx.arc(c * cell + cell / 2, r * cell + cell / 2, cell * 0.18, 0, Math.PI * 2)
    ctx.fill()
  }

  // 棋子 + 翻转动画（宽度收缩→换色展开）
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (board[r][c] === EMPTY) continue
      const anim = anims.find((a) => a.r === r && a.c === c)
      const x = c * cell + cell / 2
      const y = r * cell + cell / 2
      if (anim && anim.t < 0.5) {
        // 收缩阶段显示旧色
        const w = cell * 0.72 * (1 - anim.t * 2)
        drawDisc(x, y, w, anim.from)
      } else if (anim && anim.t < 1) {
        // 展开阶段显示新色
        const w = cell * 0.72 * ((anim.t - 0.5) * 2)
        drawDisc(x, y, w, anim.to)
      } else {
        drawDisc(x, y, cell * 0.72, board[r][c])
      }
    }
  }

  // AI 思考指示
  if (thinking.value) {
    ctx.fillStyle = '#8a8f98'
    ctx.font = '600 13px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('AI 思考中…', W / 2, 20)
  }
}

function drawDisc(x, y, w, color) {
  if (w <= 0.5) return
  const isBlack = color === BLACK
  ctx.save()
  ctx.shadowColor = isBlack ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.12)'
  ctx.shadowBlur = 6
  ctx.fillStyle = isBlack ? '#111214' : '#f4f4f5'
  ctx.beginPath()
  ctx.arc(x, y, w / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // 高光
  ctx.fillStyle = isBlack ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.arc(x - w * 0.15, y - w * 0.18, w * 0.16, 0, Math.PI * 2)
  ctx.fill()
}
</script>

<template>
  <GameShell
    title="黑白棋"
    :ratio="1"
    :show-restart="status !== 'idle'"
    accent="#10b981"
    instructions="点击高亮点落子 · 夹住对方棋子即可翻转 · 无子可下自动跳过"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >黑 <b>{{ score.black }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >白 <b>{{ score.white }}</b></span
      >
      <span class="gs-chip"
        >纪录 <b>{{ best || '—' }}</b></span
      >
      <span class="gs-chip">{{ turn === 1 ? '⚫ 黑方' : '⚪ 白方' }}</span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>终局时己方棋子多者获胜。落子必须夹住一条直线上的对方棋子，被夹住的全部翻转。</p>
        <h3>模式</h3>
        <p>
          <label class="gs-radio">
            <input type="radio" value="ai" v-model="mode" @change="start" />
            <span>挑战 AI（执黑先行）</span>
          </label>
          <label class="gs-radio">
            <input type="radio" value="2p" v-model="mode" @change="start" />
            <span>双人对战</span>
          </label>
        </p>
        <h3>技巧</h3>
        <ul>
          <li>四角不可被翻转，优先占角</li>
          <li>角旁 C/X 位易被反夹，谨慎落子</li>
          <li>AI 会评估位置权重与可下点</li>
        </ul>
        <h3>最大胜差纪录</h3>
        <p class="gs-best">{{ best || '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⚫</div>
          <h2 class="gs-title">黑白棋</h2>
          <p class="gs-sub">经典 Reversi · 夹住即翻转</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2
            class="gs-title"
            :class="score.black === score.white ? '' : score.black > score.white ? 'gs-title--win' : 'gs-title--lose'"
          >
            {{ score.black === score.white ? '平局' : score.black > score.white ? '黑方获胜！' : '白方获胜！' }}
          </h2>
          <p class="gs-score">
            黑 <b>{{ score.black }}</b> · 白 <b>{{ score.white }}</b>
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最大胜差纪录 ${best}` }}</p>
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
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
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
  accent-color: #10b981;
}
</style>
