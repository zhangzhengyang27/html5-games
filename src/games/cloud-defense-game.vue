<script setup>
/**
 * 云架构塔防 — 放置云服务节点抵御 DDoS 攻击波。
 * 12×8 网格，S 形路径，4 种防御节点（CDN/防火墙/负载均衡/WAF），
 * 10 波敌人含 Boss，第 5/10 波有 Boss 流量。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:cloud-defense-game-best'
const W = 600
const H = 400
const COLS = 12
const ROWS = 8
const CELL = 50

// S 形路径（网格坐标）
const PATH_WAYPOINTS = [
  { c: -1, r: 1 },
  { c: 3, r: 1 },
  { c: 3, r: 5 },
  { c: 7, r: 5 },
  { c: 7, r: 2 },
  { c: 10, r: 2 },
  { c: 10, r: 6 },
  { c: 12, r: 6 },
]

// 防御节点类型
const TOWER_TYPES = {
  cdn: { name: 'CDN 节点', icon: '🌐', color: '#3b82f6', cost: 50, damage: 6, range: 110, fireRate: 0.4, projSpeed: 10, splash: 0, slow: 0, slowDur: 0, pierce: false },
  firewall: { name: '防火墙', icon: '🔥', color: '#ef4444', cost: 100, damage: 18, range: 85, fireRate: 1.4, projSpeed: 5, splash: 50, slow: 0, slowDur: 0, pierce: false },
  lb: { name: '负载均衡器', icon: '⚖️', color: '#22c55e', cost: 75, damage: 3, range: 95, fireRate: 0.7, projSpeed: 8, splash: 0, slow: 0.45, slowDur: 2.5, pierce: false },
  waf: { name: 'WAF', icon: '🛡️', color: '#a855f7', cost: 150, damage: 35, range: 120, fireRate: 1.8, projSpeed: 12, splash: 0, slow: 0, slowDur: 0, pierce: true },
}

// 敌人类型（DDoS 攻击流量）
const ENEMY_TYPES = {
  small: { name: '小流量', color: '#4ade80', hp: 20, speed: 1.8, gold: 8, size: 7 },
  pulse: { name: '脉冲波', color: '#facc15', hp: 45, speed: 1.2, gold: 12, size: 9 },
  large: { name: '大流量', color: '#f97316', hp: 100, speed: 0.7, gold: 20, size: 12 },
  boss: { name: 'Boss 流量', color: '#dc2626', hp: 500, speed: 0.5, gold: 120, size: 16 },
}

// 10 波配置，第 5/10 波有 Boss
const WAVES = [
  [{ type: 'small', count: 8, interval: 0.6 }],
  [{ type: 'small', count: 10, interval: 0.5 }, { type: 'pulse', count: 3, interval: 0.8 }],
  [{ type: 'pulse', count: 8, interval: 0.6 }, { type: 'small', count: 6, interval: 0.4 }],
  [{ type: 'small', count: 12, interval: 0.35 }, { type: 'large', count: 2, interval: 1.5 }],
  [{ type: 'boss', count: 1, interval: 1 }, { type: 'pulse', count: 6, interval: 0.6 }],
  [{ type: 'large', count: 4, interval: 1.2 }, { type: 'small', count: 10, interval: 0.35 }],
  [{ type: 'pulse', count: 12, interval: 0.4 }, { type: 'large', count: 3, interval: 1.0 }],
  [{ type: 'small', count: 15, interval: 0.3 }, { type: 'large', count: 5, interval: 0.9 }],
  [{ type: 'pulse', count: 10, interval: 0.35 }, { type: 'large', count: 6, interval: 0.8 }, { type: 'small', count: 8, interval: 0.3 }],
  [{ type: 'boss', count: 1, interval: 1 }, { type: 'large', count: 5, interval: 0.9 }, { type: 'pulse', count: 8, interval: 0.4 }],
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const gold = ref(150)
const lives = ref(20)
const waveNum = ref(0)
const waveActive = ref(false)
const kills = ref(0)
const selectedCell = ref(null)
const selectedTower = ref(null)

let ctx = null
let raf = 0
let lastTs = 0
let towers = []
let enemies = []
let bullets = []
let pathCells = new Set()
let spawnQueue = []
let spawnTimer = 0
let towerIdCounter = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function gridToPixel(c, r) {
  return { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 }
}

function buildPathCells() {
  pathCells = new Set()
  for (let i = 0; i < PATH_WAYPOINTS.length - 1; i++) {
    const a = PATH_WAYPOINTS[i]
    const b = PATH_WAYPOINTS[i + 1]
    if (a.c === b.c) {
      const minR = Math.min(a.r, b.r), maxR = Math.max(a.r, b.r)
      for (let r = minR; r <= maxR; r++) pathCells.add(`${a.c},${r}`)
    } else {
      const minC = Math.min(a.c, b.c), maxC = Math.max(a.c, b.c)
      for (let c = minC; c <= maxC; c++) pathCells.add(`${c},${a.r}`)
    }
  }
}

function isPathCell(c, r) {
  return pathCells.has(`${c},${r}`)
}

function fullReset() {
  towers = []
  enemies = []
  bullets = []
  spawnQueue = []
  spawnTimer = 0
  towerIdCounter = 0
  gold.value = 150
  lives.value = 20
  waveNum.value = 0
  waveActive.value = false
  kills.value = 0
  score.value = 0
  newRecord.value = false
  selectedCell.value = null
  selectedTower.value = null
  buildPathCells()
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  score.value = kills.value * 10 + gold.value + (win ? 500 : 0)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(win ? 'win' : 'gameover')
  draw()
}

function startWave() {
  if (waveActive.value || status.value !== 'running') return
  if (waveNum.value >= WAVES.length) return
  const config = WAVES[waveNum.value]
  spawnQueue = []
  let delay = 0
  for (const group of config) {
    for (let i = 0; i < group.count; i++) {
      spawnQueue.push({ type: group.type, time: delay })
      delay += group.interval
    }
  }
  spawnTimer = 0
  waveActive.value = true
  play('select')
}

function spawnEnemy(type) {
  const t = ENEMY_TYPES[type]
  const start = gridToPixel(PATH_WAYPOINTS[0].c, PATH_WAYPOINTS[0].r)
  enemies.push({
    id: Math.random(),
    type,
    x: start.x,
    y: start.y,
    hp: t.hp,
    maxHp: t.hp,
    speed: t.speed,
    gold: t.gold,
    size: t.size,
    color: t.color,
    waypointIdx: 1,
    slowTimer: 0,
    slowAmount: 0,
  })
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  const dtSec = dt / 60

  // 生成敌人
  if (waveActive.value && spawnQueue.length > 0) {
    spawnTimer += dtSec
    while (spawnQueue.length > 0 && spawnTimer >= spawnQueue[0].time) {
      spawnEnemy(spawnQueue[0].type)
      spawnQueue.shift()
    }
  }

  // 移动敌人
  for (const e of enemies) {
    if (e.hp <= 0) continue
    let speed = e.speed * 1.5
    if (e.slowTimer > 0) {
      speed *= (1 - e.slowAmount)
      e.slowTimer -= dtSec
    }
    const target = PATH_WAYPOINTS[e.waypointIdx]
    if (!target) {
      e.hp = 0
      lives.value--
      play('hit')
      if (lives.value <= 0) { finish(false); return }
      continue
    }
    const tp = gridToPixel(target.c, target.r)
    const dx = tp.x - e.x, dy = tp.y - e.y
    const dist = Math.hypot(dx, dy)
    const move = speed * dt
    if (dist <= move) {
      e.x = tp.x
      e.y = tp.y
      e.waypointIdx++
    } else {
      e.x += (dx / dist) * move
      e.y += (dy / dist) * move
    }
  }

  // 塔攻击
  for (const tower of towers) {
    tower.cooldown -= dtSec
    if (tower.cooldown > 0) continue
    let target = null
    let bestProgress = -1
    for (const e of enemies) {
      if (e.hp <= 0) continue
      const d = Math.hypot(e.x - tower.x, e.y - tower.y)
      if (d <= tower.range) {
        const nextWp = PATH_WAYPOINTS[e.waypointIdx]
        const ntx = nextWp ? gridToPixel(nextWp.c, nextWp.r).x : W
        const nty = nextWp ? gridToPixel(nextWp.c, nextWp.r).y : H
        const progress = e.waypointIdx * 1000 - Math.hypot(ntx - e.x, nty - e.y)
        if (progress > bestProgress) { bestProgress = progress; target = e }
      }
    }
    if (target) {
      bullets.push({
        x: tower.x, y: tower.y,
        targetId: target.id,
        damage: tower.damage,
        speed: tower.projSpeed,
        splash: tower.splash,
        slow: tower.slow,
        slowDur: tower.slowDur,
        color: tower.color,
        size: tower.type === 'firewall' ? 5 : 3,
        pierce: tower.pierce,
        hitIds: [],
      })
      tower.cooldown = tower.fireRate
      if (tower.type === 'cdn') play('shoot')
      else if (tower.type === 'firewall') play('explode')
      else play('pop')
    }
  }

  // 更新子弹
  for (const b of bullets) {
    if (b.pierce) {
      // 穿透弹：直线飞行，穿过敌人造成伤害
      b.x += b.vx * dt
      b.y += b.vy * dt
      for (const e of enemies) {
        if (e.hp <= 0 || b.hitIds.includes(e.id)) continue
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.size + b.size) {
          e.hp -= b.damage
          b.hitIds.push(e.id)
          if (e.hp <= 0) onEnemyKilled(e)
          if (b.hitIds.length >= 3) { b.dead = true; break }
        }
      }
      if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) b.dead = true
    } else {
      const target = enemies.find(e => e.id === b.targetId && e.hp > 0)
      if (!target) { b.dead = true; continue }
      const dx = target.x - b.x, dy = target.y - b.y
      const dist = Math.hypot(dx, dy)
      const move = b.speed * dt
      if (dist <= move + target.size) {
        if (b.splash > 0) {
          for (const e of enemies) {
            if (e.hp <= 0) continue
            if (Math.hypot(e.x - target.x, e.y - target.y) <= b.splash) {
              e.hp -= b.damage
              if (e.hp <= 0) onEnemyKilled(e)
            }
          }
        } else {
          target.hp -= b.damage
          if (b.slow > 0) {
            target.slowTimer = b.slowDur
            target.slowAmount = b.slow
          }
          if (target.hp <= 0) onEnemyKilled(target)
        }
        b.dead = true
      } else {
        b.x += (dx / dist) * move
        b.y += (dy / dist) * move
      }
    }
  }
  bullets = bullets.filter(b => !b.dead)

  // 清理死亡敌人
  enemies = enemies.filter(e => e.hp > 0)

  // 检查波次结束
  if (waveActive.value && spawnQueue.length === 0 && enemies.length === 0) {
    waveActive.value = false
    waveNum.value++
    gold.value += 30 + waveNum.value * 5
    play('coin')
    if (waveNum.value >= WAVES.length) {
      finish(true)
    }
  }
}

function onEnemyKilled(e) {
  gold.value += e.gold
  kills.value++
  play('pop')
}

function placeTower(type, c, r) {
  const t = TOWER_TYPES[type]
  if (gold.value < t.cost) { play('error'); return }
  if (isPathCell(c, r)) { play('error'); return }
  if (towers.some(tw => tw.c === c && tw.r === r)) { play('error'); return }
  gold.value -= t.cost
  const pos = gridToPixel(c, r)
  towers.push({
    id: ++towerIdCounter,
    type, c, r,
    x: pos.x, y: pos.y,
    damage: t.damage,
    range: t.range,
    fireRate: t.fireRate,
    projSpeed: t.projSpeed,
    splash: t.splash,
    slow: t.slow,
    slowDur: t.slowDur,
    pierce: t.pierce,
    color: t.color,
    level: 1,
    cooldown: 0,
    totalCost: t.cost,
  })
  selectedCell.value = null
  play('coin')
  draw()
}

function upgradeTower(tower) {
  if (tower.level >= 3) { play('error'); return }
  const cost = Math.round(TOWER_TYPES[tower.type].cost * (tower.level === 1 ? 0.8 : 1.2))
  if (gold.value < cost) { play('error'); return }
  gold.value -= cost
  tower.level++
  tower.damage = Math.round(tower.damage * 1.5)
  tower.range = Math.round(tower.range * 1.1)
  tower.fireRate = tower.fireRate * 0.85
  tower.totalCost += cost
  play('score')
  draw()
}

function sellTower(tower) {
  const refund = Math.round(tower.totalCost * 0.6)
  gold.value += refund
  towers = towers.filter(t => t.id !== tower.id)
  selectedTower.value = null
  play('coin')
  draw()
}

function onPointer(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const c = Math.floor(x / CELL)
  const r = Math.floor(y / CELL)
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return

  const tower = towers.find(t => t.c === c && t.r === r)
  if (tower) {
    selectedTower.value = tower
    selectedCell.value = null
    play('select')
    draw()
    return
  }
  if (!isPathCell(c, r)) {
    selectedCell.value = { c, r }
    selectedTower.value = null
    play('select')
    draw()
    return
  }
  selectedCell.value = null
  selectedTower.value = null
  draw()
}

function onKeyDown(e) {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
  }
}

// ─── 绘制 ───
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#0a0f1a'
  ctx.fillRect(0, 0, W, H)

  // 网格
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = c * CELL, y = r * CELL
      if (isPathCell(c, r)) {
        ctx.fillStyle = '#1e1b4b'
        ctx.fillRect(x, y, CELL, CELL)
      } else {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(x, y, CELL, CELL)
        ctx.strokeStyle = 'rgba(255,255,255,0.03)'
        ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1)
      }
    }
  }

  // 路径中心线（数据流效果）
  ctx.strokeStyle = 'rgba(129,140,248,0.2)'
  ctx.lineWidth = 22
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 0; i < PATH_WAYPOINTS.length; i++) {
    const p = gridToPixel(PATH_WAYPOINTS[i].c, PATH_WAYPOINTS[i].r)
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()

  // 流动虚线
  ctx.strokeStyle = 'rgba(129,140,248,0.35)'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 8])
  ctx.lineDashOffset = -(Date.now() / 50) % 16
  ctx.beginPath()
  for (let i = 0; i < PATH_WAYPOINTS.length; i++) {
    const p = gridToPixel(PATH_WAYPOINTS[i].c, PATH_WAYPOINTS[i].r)
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()
  ctx.setLineDash([])

  // 起点/终点标记
  const startP = gridToPixel(0, 1)
  const endP = gridToPixel(11, 6)
  ctx.fillStyle = '#4ade80'
  ctx.font = '600 10px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('IN', startP.x, startP.y + 3)
  ctx.fillStyle = '#f87171'
  ctx.fillText('OUT', endP.x, endP.y + 3)

  // 选中空格高亮
  if (selectedCell.value) {
    const { c, r } = selectedCell.value
    ctx.fillStyle = 'rgba(129,140,248,0.2)'
    ctx.fillRect(c * CELL, r * CELL, CELL, CELL)
    ctx.strokeStyle = '#818cf8'
    ctx.lineWidth = 2
    ctx.strokeRect(c * CELL + 1, r * CELL + 1, CELL - 2, CELL - 2)
  }

  // 选中塔的射程
  if (selectedTower.value) {
    ctx.beginPath()
    ctx.arc(selectedTower.value.x, selectedTower.value.y, selectedTower.value.range, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(129,140,248,0.08)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(129,140,248,0.4)'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  // 塔
  for (const tower of towers) {
    drawTower(tower)
  }

  // 敌人
  for (const e of enemies) {
    drawEnemy(e)
  }

  // 子弹
  for (const b of bullets) {
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2)
    ctx.fillStyle = b.color
    ctx.shadowColor = b.color
    ctx.shadowBlur = b.pierce ? 10 : 6
    ctx.fill()
    ctx.shadowBlur = 0
  }
}

function drawTower(tower) {
  const { x, y } = tower
  // 底座（服务器机架）
  ctx.fillStyle = '#1e1b4b'
  roundRect(x - 16, y - 16, 32, 32, 6)
  ctx.fill()
  ctx.strokeStyle = tower.color
  ctx.lineWidth = 2
  ctx.stroke()
  // 图标
  ctx.save()
  ctx.shadowColor = tower.color
  ctx.shadowBlur = 8
  ctx.font = '16px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(TOWER_TYPES[tower.type].icon, x, y)
  ctx.restore()
  // 等级点
  for (let i = 0; i < tower.level; i++) {
    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    ctx.arc(x - 8 + i * 8, y + 20, 2, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawEnemy(e) {
  ctx.save()
  ctx.shadowColor = e.color
  ctx.shadowBlur = 6
  // 数据包形状（圆角矩形）
  const w = e.size * 2.2, h = e.size * 1.8
  roundRect(e.x - w / 2, e.y - h / 2, w, h, 4)
  ctx.fillStyle = e.color
  ctx.fill()
  ctx.restore()
  // 数据包线条
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(e.x - e.size * 0.8, e.y - 2)
  ctx.lineTo(e.x + e.size * 0.8, e.y - 2)
  ctx.moveTo(e.x - e.size * 0.8, e.y + 2)
  ctx.lineTo(e.x + e.size * 0.5, e.y + 2)
  ctx.stroke()
  // 减速效果
  if (e.slowTimer > 0) {
    ctx.strokeStyle = '#22c55e'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(e.x, e.y, e.size + 4, 0, Math.PI * 2)
    ctx.stroke()
  }
  // HP 条
  const hpW = e.size * 2.4
  const hpX = e.x - hpW / 2
  const hpY = e.y - e.size - 8
  ctx.fillStyle = '#1a1a2e'
  ctx.fillRect(hpX, hpY, hpW, 3)
  ctx.fillStyle = e.hp / e.maxHp > 0.4 ? '#34d399' : '#f87171'
  ctx.fillRect(hpX, hpY, hpW * (e.hp / e.maxHp), 3)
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
  fullReset()
  draw()
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => { if (!m) unlock() })

const upgradeCost = computed(() => {
  if (!selectedTower.value) return 0
  return Math.round(TOWER_TYPES[selectedTower.value.type].cost * (selectedTower.value.level === 1 ? 0.8 : 1.2))
})
const sellValue = computed(() => {
  if (!selectedTower.value) return 0
  return Math.round(selectedTower.value.totalCost * 0.6)
})
</script>

<template>
  <GameShell
    title="云架构塔防"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#818cf8"
    instructions="点击空格建节点 · 点击节点升级/出售 · 空格开始"
    @restart="start"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent">金币 <b>{{ gold }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ lives }}</b></span>
      <span class="gs-chip">波次 <b>{{ waveNum }}/10</b></span>
      <span class="gs-chip">拦截 <b>{{ kills }}</b></span>
      <span class="gs-chip" v-if="!waveActive && status === 'running' && waveNum < 10">
        <button class="wave-btn" type="button" @click="startWave">▶ 下一波</button>
      </span>
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

      <!-- 建造面板 -->
      <div v-if="selectedCell" class="build-panel">
        <div class="panel-title">部署防御节点</div>
        <button
          v-for="(t, key) in TOWER_TYPES"
          :key="key"
          class="build-btn"
          type="button"
          :disabled="gold < t.cost"
          @click="placeTower(key, selectedCell.c, selectedCell.r)"
        >
          <span class="build-icon">{{ t.icon }}</span>
          <span class="build-name">{{ t.name }}</span>
          <span class="build-cost">{{ t.cost }}金</span>
        </button>
        <button class="panel-cancel" type="button" @click="selectedCell = null">取消</button>
      </div>

      <!-- 升级/出售面板 -->
      <div v-if="selectedTower" class="build-panel">
        <div class="panel-title">{{ TOWER_TYPES[selectedTower.type].name }} Lv.{{ selectedTower.level }}</div>
        <div class="tower-stats">
          伤害 {{ selectedTower.damage }} · 射程 {{ selectedTower.range }} · 射速 {{ (1/selectedTower.fireRate).toFixed(1) }}/s
        </div>
        <div class="build-btns">
          <button
            v-if="selectedTower.level < 3"
            class="build-btn upgrade"
            type="button"
            :disabled="gold < upgradeCost"
            @click="upgradeTower(selectedTower)"
          >⬆ 升级 ({{ upgradeCost }}金)</button>
          <button class="build-btn sell" type="button" @click="sellTower(selectedTower)">💰 出售 (+{{ sellValue }}金)</button>
        </div>
        <button class="panel-cancel" type="button" @click="selectedTower = null">关闭</button>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>作为云架构师，在服务器地图上部署防御节点，抵御 10 波 DDoS 攻击流量。生命归零失败，通关 10 波获胜。</p>
        <h3>防御节点</h3>
        <ul>
          <li><b style="color:#3b82f6">🌐 CDN</b> 50金：射速快，单体低伤</li>
          <li><b style="color:#ef4444">🔥 防火墙</b> 100金：范围溅射攻击</li>
          <li><b style="color:#22c55e">⚖️ 负载均衡</b> 75金：攻击附带减速</li>
          <li><b style="color:#a855f7">🛡️ WAF</b> 150金：高伤穿透，可穿 3 个目标</li>
        </ul>
        <h3>攻击流量</h3>
        <ul>
          <li>小流量：高速低血 · 脉冲波：中等</li>
          <li>大流量：低速高血 · Boss：第 5/10 波超高血</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>点击非路径格子选择部署节点</li>
          <li>点击已有节点可升级（最高3级）或出售（返还60%）</li>
          <li>「下一波」按钮开始新波次</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">☁️</div>
          <h2 class="gs-title">云架构塔防</h2>
          <p class="gs-sub">部署云节点 · 抵御 DDoS · 10 波挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">服务宕机！</h2>
          <p class="gs-score">拦截 <b>{{ kills }}</b> · 波次 <b>{{ waveNum }}</b></p>
          <p class="gs-sub">最高纪录 {{ best }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">防御成功！</h2>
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
.wave-btn {
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0 12px;
  width: auto;
  background: rgb(129 140 248 / 0.16);
  color: #818cf8;
  border-color: rgb(129 140 248 / 0.3);
}
.wave-btn:hover {
  background: rgb(129 140 248 / 0.28);
}
.build-panel {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(10, 15, 26, 0.96);
  border: 1px solid rgba(129, 140, 248, 0.4);
  border-radius: 12px;
  padding: 14px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 200px;
}
.panel-title {
  color: #818cf8;
  font-weight: 700;
  font-size: 0.8125rem;
  text-align: center;
}
.tower-stats {
  font-size: 0.6875rem;
  color: rgba(255,255,255,0.6);
  text-align: center;
}
.build-btn {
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
.build-btn:hover:not(:disabled) {
  background: rgba(129, 140, 248, 0.12);
  border-color: rgba(129, 140, 248, 0.4);
}
.build-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.build-btn.upgrade {
  background: rgba(129, 140, 248, 0.1);
  border-color: rgba(129, 140, 248, 0.3);
  color: #818cf8;
  justify-content: center;
}
.build-btn.sell {
  background: rgba(250, 204, 21, 0.1);
  border-color: rgba(250, 204, 21, 0.3);
  color: #facc15;
  justify-content: center;
}
.build-icon {
  font-size: 1rem;
  width: 20px;
}
.build-name {
  flex: 1;
  text-align: left;
}
.build-cost {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: #fbbf24;
}
.build-btns {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.panel-cancel {
  margin-top: 2px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.1);
  background: transparent;
  color: rgb(var(--color-text-secondary-rgb));
  cursor: pointer;
  font-family: var(--font-body);
  font-size: 0.75rem;
}
.panel-cancel:hover {
  color: #f87171;
}
</style>
