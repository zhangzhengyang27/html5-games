<script setup lang="ts">
/**
 * 消消乐 — Match-3
 * 8×8 宝石交换消除，级联连击，条纹/彩虹特殊宝石，5 关目标分数制。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:match3-game-best'
const W = 480
const H = 560
const ROWS = 8
const COLS = 8
const CELL = 52
const GRID_W = COLS * CELL
const GRID_X = Math.floor((W - GRID_W) / 2)
const GRID_Y = 68

const GEM_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#06b6d4']

// 特殊类型: 0=普通 1=横条纹 2=竖条纹 3=彩虹
interface Gem { color: number; special: number }
type Board = (Gem | null)[][]

const LEVELS = [
  { target: 1000, moves: 30 },
  { target: 2000, moves: 30 },
  { target: 3500, moves: 30 },
  { target: 5000, moves: 30 },
  { target: 7000, moves: 30 },
]

const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref<'idle' | 'running' | 'paused' | 'over' | 'won'>('idle')
const score = ref(0)
const best = ref(readBest())
const levelIdx = ref(0)
const movesLeft = ref(30)
const combo = ref(0)
const newRecord = ref(false)
const levelComplete = ref(false)

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let lastTs = 0
let board: Board = []
let selected: { r: number; c: number } | null = null
let phase: 'input' | 'swap' | 'swapback' | 'clear' | 'fall' = 'input'
let animT = 0
let swapA = { r: 0, c: 0 }
let swapB = { r: 0, c: 0 }
let clearSet = new Set<string>()
let fallCols: { from: number; to: number; gem: Gem }[][] = [] // 每列下落数据
let spawnCount: number[] = [] // 每列新生成数量
let comboCount = 0

function readBest(): number {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v: number) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function makeGem(color?: number): Gem {
  return { color: color ?? Math.floor(Math.random() * 6), special: 0 }
}

function initBoard() {
  board = []
  for (let r = 0; r < ROWS; r++) {
    const row: (Gem | null)[] = []
    for (let c = 0; c < COLS; c++) {
      let g: Gem
      do {
        g = makeGem()
      } while (createsMatch(row, c, g.color))
      row.push(g)
    }
    board.push(row)
  }
}

function createsMatch(row: (Gem | null)[], c: number, color: number): boolean {
  // 检查水平
  if (c >= 2 && row[c - 1]?.color === color && row[c - 2]?.color === color) return true
  // 检查垂直（需要看 board 前两行）
  if (board.length >= 2) {
    const r = board.length
    if (board[r - 1][c]?.color === color && board[r - 2][c]?.color === color) return true
  }
  return false
}

function findMatches(): Set<string> {
  const matched = new Set<string>()
  // 水平
  for (let r = 0; r < ROWS; r++) {
    let runStart = 0
    for (let c = 1; c <= COLS; c++) {
      const prev = board[r][c - 1]
      const cur = c < COLS ? board[r][c] : null
      if (!cur || !prev || cur.color !== prev.color || cur.special === 3 || prev.special === 3) {
        const runLen = c - runStart
        if (runLen >= 3 && prev && prev.special !== 3) {
          for (let k = runStart; k < c; k++) matched.add(`${r},${k}`)
        }
        runStart = c
      }
    }
  }
  // 垂直
  for (let c = 0; c < COLS; c++) {
    let runStart = 0
    for (let r = 1; r <= ROWS; r++) {
      const prev = board[r - 1][c]
      const cur = r < ROWS ? board[r][c] : null
      if (!cur || !prev || cur.color !== prev.color || cur.special === 3 || prev.special === 3) {
        const runLen = r - runStart
        if (runLen >= 3 && prev && prev.special !== 3) {
          for (let k = runStart; k < r; k++) matched.add(`${k},${c}`)
        }
        runStart = r
      }
    }
  }
  return matched
}

function key(r: number, c: number) { return `${r},${c}` }

function applySpecialEffects(matched: Set<string>) {
  const toClear = new Set(matched)
  for (const k of matched) {
    const [r, c] = k.split(',').map(Number)
    const g = board[r][c]
    if (!g) continue
    if (g.special === 1) {
      // 横条纹：清除整行
      for (let cc = 0; cc < COLS; cc++) toClear.add(key(r, cc))
    } else if (g.special === 2) {
      // 竖条纹：清除整列
      for (let rr = 0; rr < ROWS; rr++) toClear.add(key(rr, c))
    }
  }
  return toClear
}

function startSwap(r1: number, c1: number, r2: number, c2: number) {
  swapA = { r: r1, c: c1 }
  swapB = { r: r2, c: c2 }
  phase = 'swap'
  animT = 0
  // 实际交换
  const tmp = board[r1][c1]
  board[r1][c1] = board[r2][c2]
  board[r2][c2] = tmp
  play('select')
}

function onSwapComplete() {
  const matches = findMatches()
  // 检查彩虹交换
  const gA = board[swapA.r][swapA.c]
  const gB = board[swapB.r][swapB.c]
  let rainbowTrigger = false
  if (gA?.special === 3 || gB?.special === 3) {
    rainbowTrigger = true
    const rainbowPos = gA?.special === 3 ? swapA : swapB
    const otherPos = gA?.special === 3 ? swapB : swapA
    const otherGem = board[otherPos.r][otherPos.c]
    // 清除所有同色宝石
    const targetColor = otherGem?.color ?? -1
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c]?.color === targetColor || board[r][c]?.special === 3) {
          matches.add(key(r, c))
        }
      }
    }
    matches.add(key(rainbowPos.r, rainbowPos.c))
  }

  if (matches.size === 0 && !rainbowTrigger) {
    // 无匹配，换回
    phase = 'swapback'
    animT = 0
    play('error')
    return
  }

  movesLeft.value--
  comboCount = 0
  beginClear(matches)
}

function beginClear(matched: Set<string>) {
  comboCount++
  combo.value = comboCount
  const toClear = applySpecialEffects(matched)

  // 检测 4 连/5 连，生成特殊宝石（不消除，留在棋盘上）
  createSpecialGems(matched, toClear)

  clearSet = toClear

  // 计分
  let pts = toClear.size * 10 * comboCount
  if (comboCount > 1) pts += comboCount * 20
  score.value += pts
  play('pop')

  phase = 'clear'
  animT = 0
}

/** 从匹配集中检测长连，生成条纹/彩虹宝石 */
function createSpecialGems(matched: Set<string>, toClear: Set<string>) {
  // 收集匹配格坐标
  const cells: { r: number; c: number }[] = []
  for (const k of matched) {
    const [r, c] = k.split(',').map(Number)
    cells.push({ r, c })
  }

  // 检测水平长连
  for (let r = 0; r < ROWS; r++) {
    const rowCells = cells.filter(c => c.r === r).sort((a, b) => a.c - b.c)
    let runStart = 0
    for (let i = 1; i <= rowCells.length; i++) {
      if (i === rowCells.length || rowCells[i].c !== rowCells[i - 1].c + 1) {
        const runLen = i - runStart
        if (runLen >= 4) {
          const run = rowCells.slice(runStart, i)
          // 选交换位置或中间位置生成特殊宝石
          let specialIdx = Math.floor(runLen / 2)
          for (let j = 0; j < run.length; j++) {
            if ((run[j].r === swapA.r && run[j].c === swapA.c) || (run[j].r === swapB.r && run[j].c === swapB.c)) {
              specialIdx = j
              break
            }
          }
          const sc = run[specialIdx]
          const gem = board[sc.r][sc.c]
          if (gem) {
            gem.special = runLen >= 5 ? 3 : 2 // 5连→彩虹，4连→竖条纹
            toClear.delete(key(sc.r, sc.c))
          }
        }
        runStart = i
      }
    }
  }

  // 检测垂直长连
  for (let c = 0; c < COLS; c++) {
    const colCells = cells.filter(cell => cell.c === c).sort((a, b) => a.r - b.r)
    let runStart = 0
    for (let i = 1; i <= colCells.length; i++) {
      if (i === colCells.length || colCells[i].r !== colCells[i - 1].r + 1) {
        const runLen = i - runStart
        if (runLen >= 4) {
          const run = colCells.slice(runStart, i)
          let specialIdx = Math.floor(runLen / 2)
          for (let j = 0; j < run.length; j++) {
            if ((run[j].r === swapA.r && run[j].c === swapA.c) || (run[j].r === swapB.r && run[j].c === swapB.c)) {
              specialIdx = j
              break
            }
          }
          const sc = run[specialIdx]
          const gem = board[sc.r][sc.c]
          if (gem && gem.special === 0) {
            gem.special = runLen >= 5 ? 3 : 1 // 5连→彩虹，4连→横条纹
            toClear.delete(key(sc.r, sc.c))
          }
        }
        runStart = i
      }
    }
  }
}

function onClearComplete() {
  // 处理特殊宝石生成：4连→条纹，5连→彩虹
  // 简化处理：在被清除的位置中，如果原本是4连中心，留下条纹宝石
  // 为简化，我们在清除前已记录，这里直接进入下落

  // 清除宝石
  for (const k of clearSet) {
    const [r, c] = k.split(',').map(Number)
    board[r][c] = null
  }

  // 下落 + 生成
  fallCols = []
  spawnCount = []
  for (let c = 0; c < COLS; c++) {
    const col: { from: number; to: number; gem: Gem }[] = []
    let writeRow = ROWS - 1
    let spawned = 0
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r][c]) {
        if (r !== writeRow) {
          col.push({ from: r, to: writeRow, gem: board[r][c]! })
          board[writeRow][c] = board[r][c]
          board[r][c] = null
        }
        writeRow--
      }
    }
    // 顶部填充新宝石
    for (let r = writeRow; r >= 0; r--) {
      const g = makeGem()
      board[r][c] = g
      col.push({ from: -1 - spawned, to: r, gem: g }) // 从屏幕上方落入
      spawned++
    }
    fallCols.push(col)
    spawnCount.push(spawned)
  }

  phase = 'fall'
  animT = 0
  play('move')
}

function onFallComplete() {
  // 检查级联
  const matches = findMatches()
  if (matches.size > 0) {
    beginClear(matches)
  } else {
    combo.value = 0
    phase = 'input'
    selected = null
    checkGameState()
  }
}

function checkGameState() {
  const lvl = LEVELS[levelIdx.value]
  if (score.value >= lvl.target) {
    // 过关
    levelComplete.value = true
    play('win')
    if (score.value > best.value) {
      best.value = score.value
      writeBest(best.value)
      newRecord.value = true
    }
    if (levelIdx.value >= LEVELS.length - 1) {
      status.value = 'won'
    } else {
      status.value = 'over'
    }
    return
  }
  if (movesLeft.value <= 0) {
    // 失败
    if (score.value > best.value) {
      best.value = score.value
      writeBest(best.value)
      newRecord.value = true
    }
    status.value = 'over'
    levelComplete.value = false
    play('gameover')
  }
}

function nextLevel() {
  if (levelIdx.value < LEVELS.length - 1) {
    levelIdx.value++
    startLevel()
  }
}

function startLevel() {
  const lvl = LEVELS[levelIdx.value]
  movesLeft.value = lvl.moves
  combo.value = 0
  comboCount = 0
  selected = null
  phase = 'input'
  initBoard()
  levelComplete.value = false
  newRecord.value = false
}

function start() {
  unlock()
  if (status.value === 'idle' || status.value === 'won') {
    levelIdx.value = 0
    score.value = 0
  }
  startLevel()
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
  score.value = 0
  levelIdx.value = 0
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
  if (phase === 'input') return
  animT += 0.08 * dt
  if (animT >= 1) {
    animT = 1
    if (phase === 'swap') onSwapComplete()
    else if (phase === 'swapback') {
      // 换回
      const tmp = board[swapA.r][swapA.c]
      board[swapA.r][swapA.c] = board[swapB.r][swapB.c]
      board[swapB.r][swapB.c] = tmp
      phase = 'input'
      selected = null
    }
    else if (phase === 'clear') onClearComplete()
    else if (phase === 'fall') onFallComplete()
  }
}

function gemX(c: number) { return GRID_X + c * CELL + CELL / 2 }
function gemY(r: number) { return GRID_Y + r * CELL + CELL / 2 }

function drawGem(x: number, y: number, gem: Gem, scale: number, alpha: number) {
  if (!ctx) return
  const r = CELL * 0.38 * scale
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.shadowColor = GEM_COLORS[gem.color]
  ctx.shadowBlur = 12

  if (gem.special === 3) {
    // 彩虹宝石：多彩渐变
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, '#fff')
    grad.addColorStop(0.3, '#f472b6')
    grad.addColorStop(0.6, '#a855f7')
    grad.addColorStop(1, '#3b82f6')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    // 星星
    ctx.fillStyle = '#fff'
    ctx.font = `${r * 1.2}px serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('✦', x, y + 1)
  } else {
    ctx.fillStyle = GEM_COLORS[gem.color]
    // 形状
    ctx.beginPath()
    if (gem.color === 0) {
      ctx.arc(x, y, r, 0, Math.PI * 2)
    } else if (gem.color === 1) {
      // 菱形
      ctx.moveTo(x, y - r)
      ctx.lineTo(x + r, y)
      ctx.lineTo(x, y + r)
      ctx.lineTo(x - r, y)
      ctx.closePath()
    } else if (gem.color === 2) {
      // 三角
      ctx.moveTo(x, y - r)
      ctx.lineTo(x + r * 0.9, y + r * 0.7)
      ctx.lineTo(x - r * 0.9, y + r * 0.7)
      ctx.closePath()
    } else if (gem.color === 3) {
      // 星形
      for (let i = 0; i < 5; i++) {
        const a = (i * 4 * Math.PI) / 5 - Math.PI / 2
        const a2 = a + (2 * Math.PI) / 5
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
        ctx.lineTo(x + Math.cos(a2) * r * 0.45, y + Math.sin(a2) * r * 0.45)
      }
      ctx.closePath()
    } else if (gem.color === 4) {
      // 心形
      ctx.moveTo(x, y + r * 0.8)
      ctx.bezierCurveTo(x - r * 1.2, y - r * 0.2, x - r * 0.5, y - r, x, y - r * 0.3)
      ctx.bezierCurveTo(x + r * 0.5, y - r, x + r * 1.2, y - r * 0.2, x, y + r * 0.8)
    } else {
      // 方形
      ctx.roundRect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7, 6)
    }
    ctx.fill()

    // 高光
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.beginPath()
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, Math.PI * 2)
    ctx.fill()

    // 条纹标记
    if (gem.special === 1 || gem.special === 2) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2.5
      ctx.shadowColor = '#fff'
      ctx.shadowBlur = 4
      ctx.beginPath()
      if (gem.special === 1) {
        ctx.moveTo(x - r * 0.6, y)
        ctx.lineTo(x + r * 0.6, y)
      } else {
        ctx.moveTo(x, y - r * 0.6)
        ctx.lineTo(x, y + r * 0.6)
      }
      ctx.stroke()
    }
  }
  ctx.restore()
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 顶部 HUD
  const lvl = LEVELS[levelIdx.value]
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 13px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(`关卡 ${levelIdx.value + 1}/${LEVELS.length}`, 16, 26)
  ctx.textAlign = 'center'
  ctx.fillText(`目标 ${lvl.target}`, W / 2, 26)
  ctx.textAlign = 'right'
  ctx.fillText(`步数 ${movesLeft.value}`, W - 16, 26)

  // 分数条
  const barW = W - 64
  const barX = 32
  const barY = 38
  const progress = Math.min(1, score.value / lvl.target)
  ctx.fillStyle = 'rgba(30,41,59,0.8)'
  ctx.roundRect(barX, barY, barW, 10, 5)
  ctx.fill()
  ctx.save()
  ctx.shadowColor = '#ec4899'
  ctx.shadowBlur = 8
  ctx.fillStyle = '#ec4899'
  ctx.roundRect(barX, barY, barW * progress, 10, 5)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = '#f9a8d4'
  ctx.font = '700 14px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`${score.value} / ${lvl.target}`, W / 2, barY + 24)

  // 连击
  if (combo.value > 1) {
    ctx.save()
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 12
    ctx.fillStyle = '#fbbf24'
    ctx.font = '700 18px system-ui, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(`${combo.value}x COMBO!`, W - 16, GRID_Y - 8)
    ctx.restore()
  }

  // 网格背景
  ctx.fillStyle = 'rgba(15,23,42,0.6)'
  ctx.fillRect(GRID_X, GRID_Y, GRID_W, GRID_W)
  ctx.strokeStyle = 'rgba(71,85,105,0.3)'
  ctx.lineWidth = 1
  for (let i = 0; i <= COLS; i++) {
    ctx.beginPath()
    ctx.moveTo(GRID_X + i * CELL, GRID_Y)
    ctx.lineTo(GRID_X + i * CELL, GRID_Y + GRID_W)
    ctx.stroke()
  }
  for (let i = 0; i <= ROWS; i++) {
    ctx.beginPath()
    ctx.moveTo(GRID_X, GRID_Y + i * CELL)
    ctx.lineTo(GRID_X + GRID_W, GRID_Y + i * CELL)
    ctx.stroke()
  }

  // 选中高亮
  if (selected && phase === 'input') {
    ctx.save()
    ctx.strokeStyle = '#f472b6'
    ctx.lineWidth = 3
    ctx.shadowColor = '#f472b6'
    ctx.shadowBlur = 10
    ctx.strokeRect(GRID_X + selected.c * CELL + 2, GRID_Y + selected.r * CELL + 2, CELL - 4, CELL - 4)
    ctx.restore()
  }

  // 绘制宝石
  const t = animT
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const gem = board[r][c]
      if (!gem) continue
      let x = gemX(c)
      let y = gemY(r)
      let scale = 1
      let alpha = 1

      // 交换动画
      if ((phase === 'swap' || phase === 'swapback') && ((r === swapA.r && c === swapA.c) || (r === swapB.r && c === swapB.c))) {
        const from = (r === swapA.r && c === swapA.c) ? swapA : swapB
        const to = (r === swapA.r && c === swapA.c) ? swapB : swapA
        const tt = phase === 'swapback' ? 1 - t : t
        x = gemX(from.c) + (gemX(to.c) - gemX(from.c)) * tt
        y = gemY(from.r) + (gemY(to.r) - gemY(from.r)) * tt
      }

      // 清除动画
      if (phase === 'clear' && clearSet.has(key(r, c))) {
        scale = 1 - t * 0.8
        alpha = 1 - t
      }

      // 下落动画
      if (phase === 'fall') {
        const colData = fallCols[c]
        if (colData) {
          for (const fd of colData) {
            if (fd.to === r && fd.gem === gem) {
              const fromY = fd.from < 0 ? GRID_Y - CELL + fd.from * CELL : gemY(fd.from)
              y = fromY + (gemY(r) - fromY) * t
              break
            }
          }
        }
      }

      drawGem(x, y, gem, scale, alpha)
    }
  }
}

function onPointer(e: PointerEvent) {
  unlock()
  if (status.value !== 'running' || phase !== 'input') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const c = Math.floor((x - GRID_X) / CELL)
  const r = Math.floor((y - GRID_Y) / CELL)
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return

  if (!selected) {
    selected = { r, c }
    play('click')
    draw()
    return
  }

  if (selected.r === r && selected.c === c) {
    selected = null
    play('click')
    draw()
    return
  }

  // 检查是否相邻
  const dr = Math.abs(selected.r - r)
  const dc = Math.abs(selected.c - c)
  if (dr + dc === 1) {
    startSwap(selected.r, selected.c, r, c)
  } else {
    selected = { r, c }
    play('click')
    draw()
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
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
    title="消消乐"
    :ratio="480/560"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#ec4899"
    instructions="点击选中宝石，再点击相邻宝石交换 · 三个及以上同色消除 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">关卡 <b>{{ levelIdx + 1 }}/{{ LEVELS.length }}</b></span>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">步数 <b>{{ movesLeft }}</b></span>
      <span v-if="combo > 1" class="gs-chip gs-chip--combo is-on">连击 <b>{{ combo }}x</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>在限定步数内达到目标分数即可过关，共 {{ LEVELS.length }} 关，目标分数逐关递增。</p>
        <h3>操作</h3>
        <ul>
          <li>点击一个宝石选中，再点击相邻宝石交换</li>
          <li>交换后形成 ≥3 个同色连线则消除，否则自动换回</li>
          <li>消除后上方宝石下落，级联消除有连击加分</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>特殊宝石</h3>
        <ul>
          <li><b>4 连</b>：生成条纹宝石，消除时清除整行/列</li>
          <li><b>5 连</b>：生成彩虹宝石，交换时清除全场同色</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">💎</div>
          <h2 class="gs-title">消消乐</h2>
          <p class="gs-sub">Match-3 · {{ LEVELS.length }} 关 · 连击挑战</p>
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
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : `最高分 ${best}` }}</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="nextLevel">下一关</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="restart">重新开始</button>
          </div>
        </div>
      </div>
      <div v-else-if="status === 'over' && !levelComplete" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">步数用尽</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🏆 新纪录！' : `最高分 ${best}` }}</p>
          <button class="gs-btn" type="button" @click="restart">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏆</div>
          <h2 class="gs-title gs-title--win">全部通关！</h2>
          <p class="gs-score">最终得分 <b>{{ score }}</b></p>
          <p class="gs-sub">你已征服全部 {{ LEVELS.length }} 关消消乐！</p>
          <button class="gs-btn" type="button" @click="restart">再玩一次</button>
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
