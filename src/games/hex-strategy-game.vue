<script setup>
/**
 * 六边形策略对战 — Hex Strategy
 * 回合制六边形网格策略对战，玩家 vs AI。7×7 flat-top 六边形棋盘，
 * 双方各 3 单位（战士/弓箭手/法师），每单位每回合可移动+攻击。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:hex-strategy-game-best'
const W = 480
const H = 400
const HEX_SIZE = 24
const BOARD_R = 3 // 半径3 → 直径7，共37格

// 单位类型定义
const UNIT_TYPES = {
  warrior: { name: '战士', icon: '战', hp: 30, atk: 10, move: 2, range: 1, color: '#60a5fa' },
  archer: { name: '弓箭手', icon: '弓', hp: 20, atk: 8, move: 2, range: 2, color: '#34d399' },
  mage: { name: '法师', icon: '法', hp: 15, atk: 12, move: 2, range: 2, color: '#c084fc', aoe: true },
}

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const turn = ref(1)
const currentSide = ref('player') // player | ai
const selectedId = ref(null)
const hudInfo = ref('')

let ctx = null
let cells = [] // {q, r, x, y}
let units = [] // {id, type, side, q, r, hp, maxHp, hasMoved, hasAttacked}
let moveRange = [] // [{q,r}]
let attackRange = [] // [{q,r}]
let unitIdCounter = 0
let aiTimer = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

// ─── 六边形坐标工具 ───
function axialToPixel(q, r) {
  return {
    x: W / 2 + HEX_SIZE * 1.5 * q,
    y: H / 2 + HEX_SIZE * Math.sqrt(3) * (r + q / 2),
  }
}
function pixelToAxial(x, y) {
  const q = ((x - W / 2) * 2 / 3) / HEX_SIZE
  const r = (-(x - W / 2) / 3 + Math.sqrt(3) / 3 * (y - H / 2)) / HEX_SIZE
  return cubeRound(q, r)
}
function cubeRound(q, r) {
  let s = -q - r
  let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s)
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s)
  if (dq > dr && dq > ds) rq = -rr - rs
  else if (dr > ds) rr = -rq - rs
  return { q: rq, r: rr }
}
function hexDist(a, b) {
  return (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2
}
const HEX_DIRS = [{ q: 1, r: 0 }, { q: -1, r: 0 }, { q: 0, r: 1 }, { q: 0, r: -1 }, { q: 1, r: -1 }, { q: -1, r: 1 }]
function cellAt(q, r) {
  return cells.find(c => c.q === q && c.r === r) || null
}
function unitAt(q, r) {
  return units.find(u => u.hp > 0 && u.q === q && u.r === r) || null
}

function buildBoard() {
  cells = []
  for (let q = -BOARD_R; q <= BOARD_R; q++) {
    for (let r = -BOARD_R; r <= BOARD_R; r++) {
      if (Math.abs(q + r) <= BOARD_R) {
        const p = axialToPixel(q, r)
        cells.push({ q, r, x: p.x, y: p.y })
      }
    }
  }
}

function spawnUnit(type, side, q, r) {
  const t = UNIT_TYPES[type]
  units.push({
    id: ++unitIdCounter,
    type, side, q, r,
    hp: t.hp, maxHp: t.hp,
    atk: t.atk, move: t.move, range: t.range,
    hasMoved: false, hasAttacked: false,
  })
}

function fullReset() {
  units = []
  unitIdCounter = 0
  turn.value = 1
  currentSide.value = 'player'
  selectedId.value = null
  moveRange = []
  attackRange = []
  score.value = 0
  newRecord.value = false
  hudInfo.value = ''
  // 玩家：左侧
  spawnUnit('warrior', 'player', -3, 0)
  spawnUnit('archer', 'player', -3, 1)
  spawnUnit('mage', 'player', -2, -1)
  // AI：右侧
  spawnUnit('warrior', 'ai', 3, 0)
  spawnUnit('archer', 'ai', 3, -1)
  spawnUnit('mage', 'ai', 2, 1)
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  play('start')
  draw()
}
function finish(win) {
  status.value = win ? 'won' : 'over'
  if (win) {
    score.value = turn.value * 100 + units.filter(u => u.side === 'player' && u.hp > 0).length * 50
    if (score.value > best.value) {
      best.value = score.value
      newRecord.value = true
      writeBest(best.value)
    }
  }
  play(win ? 'win' : 'gameover')
  draw()
}

// ─── 移动范围计算（BFS，不能穿过单位） ───
function calcMoveRange(unit) {
  const result = []
  const visited = new Set()
  visited.add(`${unit.q},${unit.r}`)
  const queue = [{ q: unit.q, r: unit.r, d: 0 }]
  while (queue.length) {
    const cur = queue.shift()
    if (cur.d >= unit.move) continue
    for (const dir of HEX_DIRS) {
      const nq = cur.q + dir.q, nr = cur.r + dir.r
      const key = `${nq},${nr}`
      if (visited.has(key)) continue
      if (!cellAt(nq, nr)) continue
      if (unitAt(nq, nr)) continue
      visited.add(key)
      result.push({ q: nq, r: nr })
      queue.push({ q: nq, r: nr, d: cur.d + 1 })
    }
  }
  return result
}

function calcAttackRange(unit) {
  const result = []
  for (const c of cells) {
    const d = hexDist({ q: unit.q, r: unit.r }, c)
    if (d >= 1 && d <= unit.range) {
      const target = unitAt(c.q, c.r)
      if (target && target.side !== unit.side) result.push({ q: c.q, r: c.r })
    }
  }
  return result
}

function selectUnit(unit) {
  if (!unit || unit.side !== 'player' || currentSide.value !== 'player') return
  selectedId.value = unit.id
  if (!unit.hasMoved) moveRange = calcMoveRange(unit)
  else moveRange = []
  if (!unit.hasAttacked) attackRange = calcAttackRange(unit)
  else attackRange = []
  const t = UNIT_TYPES[unit.type]
  hudInfo.value = `${t.name} HP${unit.hp}/${unit.maxHp} 攻${unit.atk}`
  play('select')
  draw()
}

function deselect() {
  selectedId.value = null
  moveRange = []
  attackRange = []
  hudInfo.value = ''
  draw()
}

function moveUnit(unit, q, r) {
  unit.q = q
  unit.r = r
  unit.hasMoved = true
  play('move')
  // 移动后更新攻击范围
  if (!unit.hasAttacked) attackRange = calcAttackRange(unit)
  moveRange = []
  draw()
}

function attackUnit(attacker, target) {
  const t = UNIT_TYPES[attacker.type]
  let dmg = attacker.atk
  target.hp -= dmg
  attacker.hasAttacked = true
  attacker.hasMoved = true // 攻击后不能再移动
  play('hit')
  // 法师AOE：对目标周围1格的敌人也造成半伤
  if (t.aoe) {
    for (const u of units) {
      if (u.side === target.side && u.id !== target.id && u.hp > 0) {
        if (hexDist({ q: target.q, r: target.r }, u) <= 1) {
          u.hp -= Math.floor(dmg / 2)
        }
      }
    }
    play('explode')
  }
  // 检查死亡
  for (const u of units) {
    if (u.hp <= 0 && u.side === 'ai') score.value += 50
  }
  units = units.filter(u => u.hp > 0)
  checkWin()
  if (selectedId.value) {
    const sel = units.find(u => u.id === selectedId.value)
    if (sel) {
      attackRange = []
      moveRange = []
    } else {
      deselect()
    }
  }
  draw()
}

function checkWin() {
  const playerAlive = units.filter(u => u.side === 'player').length
  const aiAlive = units.filter(u => u.side === 'ai').length
  if (aiAlive === 0) finish(true)
  else if (playerAlive === 0) finish(false)
}

function endPlayerTurn() {
  if (currentSide.value !== 'player' || status.value !== 'running') return
  deselect()
  currentSide.value = 'ai'
  hudInfo.value = 'AI 回合…'
  play('select')
  draw()
  // 重置AI单位状态
  for (const u of units) if (u.side === 'ai') { u.hasMoved = false; u.hasAttacked = false }
  aiTimer = setTimeout(runAiTurn, 600)
}

function runAiTurn() {
  if (status.value !== 'running') return
  const aiUnits = units.filter(u => u.side === 'ai')
  let idx = 0
  function step() {
    if (status.value !== 'running') return
    if (idx >= aiUnits.length) {
      // AI回合结束
      turn.value++
      currentSide.value = 'player'
      for (const u of units) if (u.side === 'player') { u.hasMoved = false; u.hasAttacked = false }
      hudInfo.value = ''
      play('select')
      draw()
      return
    }
    const unit = aiUnits[idx]
    if (!unit || unit.hp <= 0 || !units.includes(unit)) { idx++; step(); return }
    // 1. 尝试攻击
    let targets = calcAttackRange(unit)
    if (targets.length > 0) {
      // 选最弱的敌人
      let weakest = null, minHp = Infinity
      for (const t of targets) {
        const tu = unitAt(t.q, t.r)
        if (tu && tu.hp < minHp) { minHp = tu.hp; weakest = tu }
      }
      if (weakest) {
        attackUnit(unit, weakest)
        idx++
        setTimeout(step, 500)
        return
      }
    }
    // 2. 向最近敌人移动
    const playerUnits = units.filter(u => u.side === 'player' && u.hp > 0)
    if (playerUnits.length === 0) { idx++; step(); return }
    let nearest = null, minDist = Infinity
    for (const pu of playerUnits) {
      const d = hexDist(unit, pu)
      if (d < minDist) { minDist = d; nearest = pu }
    }
    const moves = calcMoveRange(unit)
    if (moves.length > 0 && nearest) {
      // 选离目标最近的可移动格
      let bestMove = null, bestDist = hexDist(unit, nearest)
      for (const m of moves) {
        const d = hexDist(m, nearest)
        if (d < bestDist) { bestDist = d; bestMove = m }
      }
      if (bestMove) {
        moveUnit(unit, bestMove.q, bestMove.r)
        // 移动后尝试攻击
        targets = calcAttackRange(unit)
        if (targets.length > 0) {
          let weakest = null, minHp = Infinity
          for (const t of targets) {
            const tu = unitAt(t.q, t.r)
            if (tu && tu.hp < minHp) { minHp = tu.hp; weakest = tu }
          }
          if (weakest) {
            setTimeout(() => { attackUnit(unit, weakest); idx++; setTimeout(step, 400) }, 400)
            return
          }
        }
      }
    }
    unit.hasMoved = true
    unit.hasAttacked = true
    idx++
    setTimeout(step, 300)
  }
  step()
}

function onPointer(e) {
  unlock()
  if (status.value !== 'running' || currentSide.value !== 'player') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const axial = pixelToAxial(x, y)
  const cell = cellAt(axial.q, axial.r)
  if (!cell) return
  const clickedUnit = unitAt(cell.q, cell.r)
  const selected = units.find(u => u.id === selectedId.value)

  // 点击攻击范围内的敌人
  if (selected && !selected.hasAttacked && attackRange.some(a => a.q === cell.q && a.r === cell.r) && clickedUnit) {
    attackUnit(selected, clickedUnit)
    return
  }
  // 点击移动范围内的空格
  if (selected && !selected.hasMoved && moveRange.some(m => m.q === cell.q && m.r === cell.r) && !clickedUnit) {
    moveUnit(selected, cell.q, cell.r)
    return
  }
  // 点击己方单位选中
  if (clickedUnit && clickedUnit.side === 'player') {
    selectUnit(clickedUnit)
    return
  }
  // 点击空白取消
  deselect()
}

function onKeyDown(e) {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
  }
  if (e.key === 'e' || e.key === 'E') endPlayerTurn()
}

// ─── 绘制 ───
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 绘制格子
  for (const c of cells) {
    drawHex(c.x, c.y, HEX_SIZE - 1, '#141825', '#1e2436')
  }
  // 移动范围高亮
  for (const m of moveRange) {
    const c = cellAt(m.q, m.r)
    if (c) drawHex(c.x, c.y, HEX_SIZE - 2, 'rgba(96,165,250,0.25)', '#60a5fa')
  }
  // 攻击范围高亮
  for (const a of attackRange) {
    const c = cellAt(a.q, a.r)
    if (c) drawHex(c.x, c.y, HEX_SIZE - 2, 'rgba(248,113,113,0.25)', '#f87171')
  }
  // 选中格高亮
  const selected = units.find(u => u.id === selectedId.value)
  if (selected) {
    const c = cellAt(selected.q, selected.r)
    if (c) drawHex(c.x, c.y, HEX_SIZE - 2, 'rgba(232,121,249,0.3)', '#e879f9')
  }

  // 绘制单位
  for (const u of units) {
    const c = cellAt(u.q, u.r)
    if (!c) continue
    const t = UNIT_TYPES[u.type]
    const baseColor = u.side === 'player' ? '#3b82f6' : '#ef4444'
    // 圆形底座
    ctx.save()
    ctx.shadowColor = baseColor
    ctx.shadowBlur = 8
    ctx.beginPath()
    ctx.arc(c.x, c.y, HEX_SIZE * 0.62, 0, Math.PI * 2)
    ctx.fillStyle = baseColor
    ctx.fill()
    ctx.restore()
    // 内圈
    ctx.beginPath()
    ctx.arc(c.x, c.y, HEX_SIZE * 0.5, 0, Math.PI * 2)
    ctx.fillStyle = '#0b1020'
    ctx.fill()
    // 图标文字
    ctx.fillStyle = t.color
    ctx.font = `700 ${Math.round(HEX_SIZE * 0.55)}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(t.icon, c.x, c.y + 1)
    // HP条
    const hpW = HEX_SIZE * 1.1
    const hpX = c.x - hpW / 2
    const hpY = c.y + HEX_SIZE * 0.72
    ctx.fillStyle = '#1a1a2e'
    ctx.fillRect(hpX, hpY, hpW, 4)
    ctx.fillStyle = u.hp / u.maxHp > 0.4 ? '#34d399' : '#f87171'
    ctx.fillRect(hpX, hpY, hpW * (u.hp / u.maxHp), 4)
    // 已行动标记
    if (u.hasMoved && u.hasAttacked) {
      ctx.fillStyle = 'rgba(255,255,255,0.3)'
      ctx.beginPath()
      ctx.arc(c.x, c.y, HEX_SIZE * 0.62, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawHex(cx, cy, size, fill, stroke) {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i
    const px = cx + size * Math.cos(angle)
    const py = cy + size * Math.sin(angle)
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  buildBoard()
  fullReset()
  draw()
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  clearTimeout(aiTimer)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="六边形策略"
    :ratio="1.2"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#e879f9"
    instructions="点击己方单位选中 · 蓝格移动 · 红格攻击 · E 结束回合"
    @restart="start"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">回合 <b>{{ turn }}</b></span>
      <span class="gs-chip" :class="{ 'gs-chip--accent': currentSide === 'player' }">
        {{ currentSide === 'player' ? '我方' : 'AI' }}
      </span>
      <span class="gs-chip">我方 <b>{{ units.filter(u => u.side === 'player').length }}</b></span>
      <span class="gs-chip">敌方 <b>{{ units.filter(u => u.side === 'ai').length }}</b></span>
      <span class="gs-chip" v-if="hudInfo">{{ hudInfo }}</span>
      <span class="gs-chip gs-chip--life">
        <button class="gs-action end-turn-btn" type="button" :disabled="currentSide !== 'player'" @click="endPlayerTurn">结束回合</button>
      </span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>消灭 AI 全部 3 个单位即获胜。每回合每个单位可移动一次并攻击一次（或移动后攻击）。</p>
        <h3>单位</h3>
        <ul>
          <li><b style="color:#60a5fa">战士</b>：HP30 攻10 近战1格</li>
          <li><b style="color:#34d399">弓箭手</b>：HP20 攻8 远程2格</li>
          <li><b style="color:#c084fc">法师</b>：HP15 攻12 范围溅射</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>点击己方单位选中，蓝色为可移动格，红色为可攻击格</li>
          <li>点击蓝格移动，点击红格敌人攻击</li>
          <li><kbd>E</kbd> 或「结束回合」按钮交给 AI</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⬡</div>
          <h2 class="gs-title">六边形策略</h2>
          <p class="gs-sub">回合制战棋 · 玩家 vs AI</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">战败</h2>
          <p class="gs-score">击杀得分 <b>{{ score }}</b></p>
          <p class="gs-sub">最高纪录 {{ best }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">胜利！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best}` }}</p>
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
.end-turn-btn {
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0 14px;
  width: auto;
  background: rgb(232 121 249 / 0.16);
  color: #e879f9;
  border-color: rgb(232 121 249 / 0.3);
}
.end-turn-btn:hover:not(:disabled) {
  background: rgb(232 121 249 / 0.28);
}
</style>
