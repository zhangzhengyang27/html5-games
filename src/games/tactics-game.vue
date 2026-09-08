<script setup>
/**
 * 回合制战棋 — Tactics
 * Advance Wars 风格方格战棋：12×10 地图、地形系统、3 种单位、
 * 资金与生产、A* 寻路、占领城市/HQ，玩家 vs AI。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:tactics-game-best'
const W = 520
const H = 400
const COLS = 12
const ROWS = 10
const CELL = 40
const OFFX = 20

// 地形类型
const TERRAIN = {
  GRASS: { name: '草地', color: '#1a2e1a', cost: 1, def: 0, pass: true },
  ROAD: { name: '道路', color: '#3d3524', cost: 1, def: 0, pass: true },
  MOUNTAIN: { name: '山地', color: '#3a3a3a', cost: 2, def: 0.3, pass: true, footOnly: true },
  WATER: { name: '水域', color: '#0f2847', cost: 99, def: 0, pass: false },
  CITY: { name: '城市', color: '#2a1f3d', cost: 1, def: 0.2, pass: true, capturable: true, income: 300 },
  FACTORY: { name: '工厂', color: '#3d2a1a', cost: 1, def: 0.1, pass: true, factory: true },
  HQ_P: { name: '我方总部', color: '#1a2a4a', cost: 1, def: 0.4, pass: true, capturable: true, hq: 'player' },
  HQ_E: { name: '敌方总部', color: '#4a1a1a', cost: 1, def: 0.4, pass: true, capturable: true, hq: 'ai' },
}

// 单位类型
const UNIT_TYPES = {
  infantry: { name: '步兵', icon: '步', hp: 10, atk: 5, move: 3, range: [1, 1], cost: 500, canCapture: true, canMountain: true },
  tank: { name: '坦克', icon: '坦', hp: 20, atk: 10, move: 4, range: [1, 1], cost: 1000 },
  artillery: { name: '炮兵', icon: '炮', hp: 15, atk: 12, move: 3, range: [2, 3], cost: 800, noCounter: true },
}

// 地图定义
const MAP_STR = [
  '..^^......F.',
  '.o.~~.......',
  '....~~....o.',
  ',,,,,,,,,,,,',
  '....~~......',
  '.o.~~..F....',
  '..^^.......o',
  '............',
  'P..........E',
  '............',
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const turn = ref(1)
const currentSide = ref('player')
const selectedId = ref(null)
const selectedFactory = ref(null)
const money = ref({ player: 1000, ai: 1000 })
const hudInfo = ref('')
const showProduce = ref(false)

let ctx = null
let map = [] // {terrain, owner}
let units = []
let unitIdCounter = 0
let moveRange = []
let attackRange = []
let aiTimer = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function cellAt(c, r) {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null
  return map[r][c]
}
function unitAt(c, r) {
  return units.find(u => u.hp > 0 && u.c === c && u.r === r) || null
}
function cellPixel(c, r) {
  return { x: OFFX + c * CELL, y: r * CELL }
}

function buildMap() {
  map = []
  for (let r = 0; r < ROWS; r++) {
    const row = []
    for (let c = 0; c < COLS; c++) {
      const ch = MAP_STR[r][c]
      let terrain = TERRAIN.GRASS
      let owner = null
      if (ch === ',') terrain = TERRAIN.ROAD
      else if (ch === '^') terrain = TERRAIN.MOUNTAIN
      else if (ch === '~') terrain = TERRAIN.WATER
      else if (ch === 'o') { terrain = TERRAIN.CITY; owner = 'neutral' }
      else if (ch === 'F') terrain = TERRAIN.FACTORY
      else if (ch === 'P') { terrain = TERRAIN.HQ_P; owner = 'player' }
      else if (ch === 'E') { terrain = TERRAIN.HQ_E; owner = 'ai' }
      row.push({ terrain, owner, c, r })
    }
    map.push(row)
  }
}

function spawnUnit(type, side, c, r) {
  const t = UNIT_TYPES[type]
  units.push({
    id: ++unitIdCounter, type, side, c, r,
    hp: t.hp, maxHp: t.hp, atk: t.atk,
    hasMoved: false, hasAttacked: false,
  })
}

function fullReset() {
  units = []
  unitIdCounter = 0
  turn.value = 1
  currentSide.value = 'player'
  selectedId.value = null
  selectedFactory.value = null
  moveRange = []
  attackRange = []
  score.value = 0
  newRecord.value = false
  money.value = { player: 1000, ai: 1000 }
  hudInfo.value = ''
  showProduce.value = false
  buildMap()
  // 玩家初始单位
  spawnUnit('infantry', 'player', 1, 8)
  spawnUnit('tank', 'player', 2, 7)
  spawnUnit('artillery', 'player', 0, 7)
  // AI 初始单位
  spawnUnit('infantry', 'ai', 10, 8)
  spawnUnit('tank', 'ai', 9, 7)
  spawnUnit('artillery', 'ai', 11, 7)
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
    score.value = turn.value * 100 + money.value.player
    if (score.value > best.value) {
      best.value = score.value
      newRecord.value = true
      writeBest(best.value)
    }
  }
  play(win ? 'win' : 'gameover')
  draw()
}

function checkWin() {
  const playerUnits = units.filter(u => u.side === 'player' && u.hp > 0)
  const aiUnits = units.filter(u => u.side === 'ai' && u.hp > 0)
  // HQ 被占领
  const playerHQ = map.flat().find(cell => cell.terrain.hq === 'player')
  const aiHQ = map.flat().find(cell => cell.terrain.hq === 'ai')
  if (playerHQ && playerHQ.owner === 'ai') { finish(false); return }
  if (aiHQ && aiHQ.owner === 'player') { finish(true); return }
  // 全灭
  if (aiUnits.length === 0) finish(true)
  else if (playerUnits.length === 0) finish(false)
}

// ─── 移动范围（Dijkstra，考虑地形消耗） ───
function calcMoveRange(unit) {
  const t = UNIT_TYPES[unit.type]
  const result = []
  const dist = {}
  dist[`${unit.c},${unit.r}`] = 0
  const queue = [{ c: unit.c, r: unit.r, d: 0 }]
  while (queue.length) {
    queue.sort((a, b) => a.d - b.d)
    const cur = queue.shift()
    if (cur.d > dist[`${cur.c},${cur.r}`]) continue
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]]
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc, nr = cur.r + dr
      const cell = cellAt(nc, nr)
      if (!cell) continue
      if (!cell.terrain.pass) continue
      if (cell.terrain.footOnly && !t.canMountain) continue
      const occupant = unitAt(nc, nr)
      if (occupant && occupant.id !== unit.id) continue
      const cost = cell.terrain.footOnly ? 2 : 1
      const nd = cur.d + cost
      if (nd > t.move) continue
      const key = `${nc},${nr}`
      if (dist[key] !== undefined && dist[key] <= nd) continue
      dist[key] = nd
      if (!occupant) result.push({ c: nc, r: nr })
      queue.push({ c: nc, r: nr, d: nd })
    }
  }
  return result
}

function calcAttackRange(unit) {
  const t = UNIT_TYPES[unit.type]
  const result = []
  const [minR, maxR] = t.range
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const d = Math.abs(c - unit.c) + Math.abs(r - unit.r)
      if (d >= minR && d <= maxR) {
        const target = unitAt(c, r)
        if (target && target.side !== unit.side) result.push({ c, r })
      }
    }
  }
  return result
}

function selectUnit(unit) {
  if (!unit || unit.side !== 'player' || currentSide.value !== 'player') return
  selectedId.value = unit.id
  selectedFactory.value = null
  showProduce.value = false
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
  selectedFactory.value = null
  showProduce.value = false
  moveRange = []
  attackRange = []
  hudInfo.value = ''
  draw()
}

function moveUnit(unit, c, r) {
  unit.c = c
  unit.r = r
  unit.hasMoved = true
  play('move')
  if (!unit.hasAttacked) attackRange = calcAttackRange(unit)
  moveRange = []
  // 城市回血
  const cell = cellAt(c, r)
  if (cell && cell.owner === unit.side && cell.terrain.capturable) {
    unit.hp = Math.min(unit.maxHp, unit.hp + 2)
  }
  draw()
}

function attackUnit(attacker, target) {
  const atkType = UNIT_TYPES[attacker.type]
  const defType = UNIT_TYPES[target.type]
  const defCell = cellAt(target.c, target.r)
  const defBonus = defCell && defCell.owner === target.side ? defCell.terrain.def : 0
  // 攻击方伤害
  let dmg = Math.round(attacker.atk * (0.5 + 0.5 * attacker.hp / attacker.maxHp) * (1 - defBonus))
  target.hp -= dmg
  attacker.hasMoved = true
  attacker.hasAttacked = true
  play('hit')
  // 反击
  if (target.hp > 0 && !atkType.noCounter) {
    const [minR, maxR] = defType.range
    const dist = Math.abs(attacker.c - target.c) + Math.abs(attacker.r - target.r)
    if (dist >= minR && dist <= maxR) {
      const atkCell = cellAt(attacker.c, attacker.r)
      const atkDefBonus = atkCell && atkCell.owner === attacker.side ? atkCell.terrain.def : 0
      let counter = Math.round(target.atk * (0.5 + 0.5 * target.hp / target.maxHp) * (1 - atkDefBonus) * 0.7)
      attacker.hp -= counter
      play('block')
    }
  }
  // 清理死亡
  for (const u of units) {
    if (u.hp <= 0 && u.side === 'ai') score.value += 100
  }
  units = units.filter(u => u.hp > 0)
  checkWin()
  if (selectedId.value && !units.find(u => u.id === selectedId.value)) deselect()
  else { moveRange = []; attackRange = [] }
  draw()
}

function capture(unit) {
  const cell = cellAt(unit.c, unit.r)
  if (!cell || !cell.terrain.capturable || cell.owner === unit.side) return
  cell.owner = unit.side
  unit.hasMoved = true
  unit.hasAttacked = true
  play('coin')
  checkWin()
  deselect()
  draw()
}

function produceUnit(type) {
  if (!selectedFactory.value) return
  const t = UNIT_TYPES[type]
  if (money.value.player < t.cost) { play('error'); return }
  if (unitAt(selectedFactory.value.c, selectedFactory.value.r)) { play('error'); return }
  money.value.player -= t.cost
  spawnUnit(type, 'player', selectedFactory.value.c, selectedFactory.value.r)
  units[units.length - 1].hasMoved = true
  units[units.length - 1].hasAttacked = true
  showProduce.value = false
  selectedFactory.value = null
  play('coin')
  draw()
}

function endPlayerTurn() {
  if (currentSide.value !== 'player' || status.value !== 'running') return
  deselect()
  currentSide.value = 'ai'
  hudInfo.value = 'AI 回合…'
  play('select')
  draw()
  for (const u of units) if (u.side === 'ai') { u.hasMoved = false; u.hasAttacked = false }
  aiTimer = setTimeout(runAiTurn, 600)
}

function collectIncome(side) {
  let income = 500
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = map[r][c]
      if (cell.owner === side && cell.terrain.income) income += cell.terrain.income
    }
  }
  money.value[side] += income
}

function runAiTurn() {
  if (status.value !== 'running') return
  collectIncome('ai')
  const aiUnits = units.filter(u => u.side === 'ai')
  let idx = 0
  function step() {
    if (status.value !== 'running') return
    if (idx >= aiUnits.length) {
      // AI 生产
      const factories = []
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (map[r][c].terrain.factory && !unitAt(c, r)) factories.push({ c, r })
      }
      if (factories.length > 0 && money.value.ai >= 500) {
        const f = factories[0]
        let type = 'infantry'
        if (money.value.ai >= 1000 && Math.random() > 0.5) type = 'tank'
        else if (money.value.ai >= 800 && Math.random() > 0.5) type = 'artillery'
        const t = UNIT_TYPES[type]
        if (money.value.ai >= t.cost) {
          money.value.ai -= t.cost
          spawnUnit(type, 'ai', f.c, f.r)
          units[units.length - 1].hasMoved = true
          units[units.length - 1].hasAttacked = true
          play('coin')
        }
      }
      turn.value++
      currentSide.value = 'player'
      collectIncome('player')
      for (const u of units) if (u.side === 'player') { u.hasMoved = false; u.hasAttacked = false }
      hudInfo.value = ''
      play('select')
      draw()
      return
    }
    const unit = aiUnits[idx]
    if (!unit || unit.hp <= 0 || !units.includes(unit)) { idx++; step(); return }
    // 尝试攻击
    let targets = calcAttackRange(unit)
    if (targets.length > 0) {
      let weakest = null, minHp = Infinity
      for (const t of targets) {
        const tu = unitAt(t.c, t.r)
        if (tu && tu.hp < minHp) { minHp = tu.hp; weakest = tu }
      }
      if (weakest) { attackUnit(unit, weakest); idx++; setTimeout(step, 450); return }
    }
    // 移动向最近敌人或玩家HQ
    const playerUnits = units.filter(u => u.side === 'player' && u.hp > 0)
    const playerHQ = map.flat().find(cell => cell.terrain.hq === 'player')
    let targetPos = playerHQ ? { c: playerHQ.c, r: playerHQ.r } : null
    if (playerUnits.length > 0) {
      let nearest = null, minDist = Infinity
      for (const pu of playerUnits) {
        const d = Math.abs(pu.c - unit.c) + Math.abs(pu.r - unit.r)
        if (d < minDist) { minDist = d; nearest = pu }
      }
      if (nearest && (!targetPos || minDist < 8)) targetPos = { c: nearest.c, r: nearest.r }
    }
    const moves = calcMoveRange(unit)
    if (moves.length > 0 && targetPos) {
      let bestMove = null, bestDist = Math.abs(targetPos.c - unit.c) + Math.abs(targetPos.r - unit.r)
      for (const m of moves) {
        const d = Math.abs(targetPos.c - m.c) + Math.abs(targetPos.r - m.r)
        if (d < bestDist) { bestDist = d; bestMove = m }
      }
      if (bestMove) {
        moveUnit(unit, bestMove.c, bestMove.r)
        // 步兵尝试占领
        const t = UNIT_TYPES[unit.type]
        const cell = cellAt(unit.c, unit.r)
        if (t.canCapture && cell && cell.terrain.capturable && cell.owner !== 'ai') {
          cell.owner = 'ai'
          unit.hasMoved = true
          unit.hasAttacked = true
          play('coin')
          checkWin()
          idx++
          setTimeout(step, 400)
          return
        }
        // 移动后攻击
        targets = calcAttackRange(unit)
        if (targets.length > 0) {
          let weakest = null, minHp = Infinity
          for (const t of targets) {
            const tu = unitAt(t.c, t.r)
            if (tu && tu.hp < minHp) { minHp = tu.hp; weakest = tu }
          }
          if (weakest) {
            setTimeout(() => { attackUnit(unit, weakest); idx++; setTimeout(step, 400) }, 350)
            return
          }
        }
      }
    }
    unit.hasMoved = true
    unit.hasAttacked = true
    idx++
    setTimeout(step, 250)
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
  const c = Math.floor((x - OFFX) / CELL)
  const r = Math.floor(y / CELL)
  const cell = cellAt(c, r)
  if (!cell) return
  const clickedUnit = unitAt(c, r)
  const selected = units.find(u => u.id === selectedId.value)

  // 攻击
  if (selected && !selected.hasAttacked && attackRange.some(a => a.c === c && a.r === r) && clickedUnit) {
    attackUnit(selected, clickedUnit)
    return
  }
  // 移动
  if (selected && !selected.hasMoved && moveRange.some(m => m.c === c && m.r === r) && !clickedUnit) {
    moveUnit(selected, c, r)
    return
  }
  // 选中己方单位
  if (clickedUnit && clickedUnit.side === 'player') {
    selectUnit(clickedUnit)
    return
  }
  // 选中工厂
  if (!clickedUnit && cell.terrain.factory) {
    selectedId.value = null
    moveRange = []
    attackRange = []
    selectedFactory.value = cell
    showProduce.value = true
    hudInfo.value = '工厂 — 选择生产单位'
    play('select')
    draw()
    return
  }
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
  ctx.fillStyle = '#05070f'
  ctx.fillRect(0, 0, W, H)

  // 地形
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = map[r][c]
      const p = cellPixel(c, r)
      ctx.fillStyle = cell.terrain.color
      ctx.fillRect(p.x, p.y, CELL, CELL)
      ctx.strokeStyle = 'rgba(255,255,255,0.04)'
      ctx.lineWidth = 1
      ctx.strokeRect(p.x + 0.5, p.y + 0.5, CELL - 1, CELL - 1)
      // 地形标记
      if (cell.terrain === TERRAIN.MOUNTAIN) {
        ctx.fillStyle = '#5a5a5a'
        ctx.font = `${CELL * 0.5}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('▲', p.x + CELL / 2, p.y + CELL / 2)
      } else if (cell.terrain === TERRAIN.WATER) {
        ctx.fillStyle = '#1e40af'
        ctx.font = `${CELL * 0.4}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('〜', p.x + CELL / 2, p.y + CELL / 2)
      } else if (cell.terrain === TERRAIN.CITY) {
        const ownerColor = cell.owner === 'player' ? '#60a5fa' : cell.owner === 'ai' ? '#f87171' : '#9ca3af'
        ctx.fillStyle = ownerColor
        ctx.font = `${CELL * 0.45}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('🏠', p.x + CELL / 2, p.y + CELL / 2)
      } else if (cell.terrain === TERRAIN.FACTORY) {
        ctx.fillStyle = '#fbbf24'
        ctx.font = `${CELL * 0.45}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('🏭', p.x + CELL / 2, p.y + CELL / 2)
      } else if (cell.terrain.hq) {
        const hqColor = cell.terrain.hq === 'player' ? '#60a5fa' : '#f87171'
        ctx.fillStyle = hqColor
        ctx.font = `${CELL * 0.5}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('★', p.x + CELL / 2, p.y + CELL / 2)
      }
    }
  }

  // 移动范围
  for (const m of moveRange) {
    const p = cellPixel(m.c, m.r)
    ctx.fillStyle = 'rgba(96,165,250,0.3)'
    ctx.fillRect(p.x, p.y, CELL, CELL)
  }
  // 攻击范围
  for (const a of attackRange) {
    const p = cellPixel(a.c, a.r)
    ctx.fillStyle = 'rgba(248,113,113,0.35)'
    ctx.fillRect(p.x, p.y, CELL, CELL)
  }
  // 选中工厂
  if (selectedFactory.value) {
    const p = cellPixel(selectedFactory.value.c, selectedFactory.value.r)
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 2.5
    ctx.strokeRect(p.x + 1, p.y + 1, CELL - 2, CELL - 2)
  }
  // 选中单位
  const selected = units.find(u => u.id === selectedId.value)
  if (selected) {
    const p = cellPixel(selected.c, selected.r)
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 2.5
    ctx.strokeRect(p.x + 1, p.y + 1, CELL - 2, CELL - 2)
  }

  // 单位
  for (const u of units) {
    const p = cellPixel(u.c, u.r)
    const t = UNIT_TYPES[u.type]
    const baseColor = u.side === 'player' ? '#3b82f6' : '#ef4444'
    ctx.save()
    ctx.shadowColor = baseColor
    ctx.shadowBlur = 6
    ctx.beginPath()
    ctx.arc(p.x + CELL / 2, p.y + CELL / 2, CELL * 0.36, 0, Math.PI * 2)
    ctx.fillStyle = baseColor
    ctx.fill()
    ctx.restore()
    ctx.beginPath()
    ctx.arc(p.x + CELL / 2, p.y + CELL / 2, CELL * 0.28, 0, Math.PI * 2)
    ctx.fillStyle = '#0b1020'
    ctx.fill()
    ctx.fillStyle = '#facc15'
    ctx.font = `700 ${Math.round(CELL * 0.32)}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(t.icon, p.x + CELL / 2, p.y + CELL / 2 + 1)
    // HP 条
    const hpW = CELL * 0.7
    const hpX = p.x + (CELL - hpW) / 2
    const hpY = p.y + CELL - 6
    ctx.fillStyle = '#1a1a2e'
    ctx.fillRect(hpX, hpY, hpW, 3)
    ctx.fillStyle = u.hp / u.maxHp > 0.4 ? '#34d399' : '#f87171'
    ctx.fillRect(hpX, hpY, hpW * (u.hp / u.maxHp), 3)
    // 已行动
    if (u.hasMoved && u.hasAttacked) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)'
      ctx.beginPath()
      ctx.arc(p.x + CELL / 2, p.y + CELL / 2, CELL * 0.36, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  fullReset()
  draw()
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  clearTimeout(aiTimer)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => { if (!m) unlock() })

const canCaptureSelected = computed(() => {
  if (!selectedId.value) return false
  const unit = units.find(u => u.id === selectedId.value)
  if (!unit || unit.side !== 'player' || unit.hasMoved) return false
  const t = UNIT_TYPES[unit.type]
  if (!t.canCapture) return false
  const cell = cellAt(unit.c, unit.r)
  return cell && cell.terrain.capturable && cell.owner !== 'player'
})

function captureSelectedUnit() {
  const unit = units.find(u => u.id === selectedId.value)
  if (unit) capture(unit)
}
</script>

<template>
  <GameShell
    title="回合制战棋"
    :ratio="1.3"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#facc15"
    instructions="点击单位选中 · 蓝格移动 · 红格攻击 · 点击工厂生产 · E 结束回合"
    @restart="start"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">回合 <b>{{ turn }}</b></span>
      <span class="gs-chip" :class="{ 'gs-chip--accent': currentSide === 'player' }">{{ currentSide === 'player' ? '我方' : 'AI' }}</span>
      <span class="gs-chip gs-chip--accent">资金 <b>{{ money.player }}</b></span>
      <span class="gs-chip">我方 <b>{{ units.filter(u => u.side === 'player').length }}</b></span>
      <span class="gs-chip">敌方 <b>{{ units.filter(u => u.side === 'ai').length }}</b></span>
      <span class="gs-chip" v-if="hudInfo">{{ hudInfo }}</span>
      <span class="gs-chip gs-chip--life">
        <button class="gs-action end-turn-btn" type="button" :disabled="currentSide !== 'player'" @click="endPlayerTurn">结束回合</button>
      </span>
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />
      <!-- 生产面板 -->
      <div v-if="showProduce && selectedFactory" class="produce-panel">
        <div class="produce-title">生产单位</div>
        <button
          v-for="(t, key) in UNIT_TYPES"
          :key="key"
          class="produce-btn"
          type="button"
          :disabled="money.player < t.cost"
          @click="produceUnit(key)"
        >
          <span class="produce-icon">{{ t.icon }}</span>
          <span class="produce-name">{{ t.name }}</span>
          <span class="produce-cost">{{ t.cost }}金</span>
        </button>
        <button class="produce-cancel" type="button" @click="deselect">取消</button>
      </div>
      <!-- 占领按钮 -->
      <div v-if="selectedId" class="capture-wrap">
        <button
          v-if="canCaptureSelected"
          class="capture-btn"
          type="button"
          @click="captureSelectedUnit"
        >占领</button>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>占领敌方总部（★）或消灭所有敌军即获胜。己方总部被占领或全军覆没则失败。</p>
        <h3>单位</h3>
        <ul>
          <li><b style="color:#facc15">步兵</b> 500金：可占领城市/总部，可翻山</li>
          <li><b style="color:#facc15">坦克</b> 1000金：高攻高血，近战</li>
          <li><b style="color:#facc15">炮兵</b> 800金：远程2-3格，无反击</li>
        </ul>
        <h3>地形</h3>
        <ul>
          <li>🏠 城市：占领后每回合+300金，站上回血</li>
          <li>🏭 工厂：可生产新单位</li>
          <li>▲ 山地：+30%防御，仅步兵可通行（消耗2）</li>
          <li>〜 水域：不可通行</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⚔️</div>
          <h2 class="gs-title">回合制战棋</h2>
          <p class="gs-sub">Advance Wars 风格 · 玩家 vs AI</p>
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
.stage-wrap {
  position: relative;
  width: 100%;
  height: 100%;
}
.end-turn-btn {
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0 14px;
  width: auto;
  background: rgb(250 204 21 / 0.16);
  color: #facc15;
  border-color: rgb(250 204 21 / 0.3);
}
.end-turn-btn:hover:not(:disabled) {
  background: rgb(250 204 21 / 0.28);
}
.produce-panel {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(11, 16, 32, 0.95);
  border: 1px solid rgba(250, 204, 21, 0.4);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 10;
  min-width: 180px;
}
.produce-title {
  color: #facc15;
  font-weight: 700;
  font-size: 0.875rem;
  text-align: center;
  margin-bottom: 4px;
}
.produce-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.1);
  background: rgba(255,255,255,0.04);
  color: rgb(var(--color-text-rgb));
  cursor: pointer;
  font-family: var(--font-body);
  font-size: 0.8125rem;
}
.produce-btn:hover:not(:disabled) {
  background: rgba(250, 204, 21, 0.12);
  border-color: rgba(250, 204, 21, 0.4);
}
.produce-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.produce-icon {
  font-weight: 700;
  color: #facc15;
  width: 20px;
}
.produce-name {
  flex: 1;
  text-align: left;
}
.produce-cost {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: #fbbf24;
}
.produce-cancel {
  margin-top: 4px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.1);
  background: transparent;
  color: rgb(var(--color-text-secondary-rgb));
  cursor: pointer;
  font-family: var(--font-body);
  font-size: 0.75rem;
}
.produce-cancel:hover {
  color: #f87171;
}
.capture-wrap {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
}
.capture-btn {
  padding: 8px 20px;
  border-radius: 999px;
  border: none;
  background: #facc15;
  color: #0b0b12;
  font-weight: 700;
  font-size: 0.8125rem;
  cursor: pointer;
  font-family: var(--font-body);
}
.capture-btn:hover {
  transform: translateY(-1px);
}
</style>
