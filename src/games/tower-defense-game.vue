<script setup>
/**
 * 塔防 — Tower Defense
 * 15×10 网格，敌人沿 S 形路径前进，3 种防御塔（箭/炮/冰）可升级，
 * 10 波敌人含 Boss，实时 requestAnimationFrame 循环。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:tower-defense-game-best'
const W = 600
const H = 400
const COLS = 15
const ROWS = 10
const CELL = 40

// 路径关键点（网格坐标 col,row），S 形
const PATH_WAYPOINTS = [
  { c: -1, r: 2 },
  { c: 5, r: 2 },
  { c: 5, r: 7 },
  { c: 10, r: 7 },
  { c: 10, r: 2 },
  { c: 15, r: 2 },
]

// 塔类型
const TOWER_TYPES = {
  arrow: { name: '箭塔', icon: '▲', color: '#2dd4bf', cost: 50, damage: 8, range: 100, fireRate: 0.5, projSpeed: 8, splash: 0, slow: 0 },
  cannon: { name: '炮塔', icon: '●', color: '#f97316', cost: 100, damage: 20, range: 80, fireRate: 1.5, projSpeed: 5, splash: 45, slow: 0 },
  ice: { name: '冰塔', icon: '◆', color: '#60a5fa', cost: 75, damage: 4, range: 90, fireRate: 0.8, projSpeed: 7, splash: 0, slow: 0.5, slowDur: 2 },
}

// 敌人类型
const ENEMY_TYPES = {
  normal: { name: '普通', color: '#a3e635', hp: 30, speed: 1.0, gold: 10, size: 10 },
  fast: { name: '快速', color: '#facc15', hp: 15, speed: 2.2, gold: 15, size: 8 },
  tank: { name: '坦克', color: '#94a3b8', hp: 120, speed: 0.5, gold: 25, size: 14 },
  boss: { name: 'Boss', color: '#a855f7', hp: 600, speed: 0.4, gold: 150, size: 18 },
}

// 波次配置
const WAVES = [
  [{ type: 'normal', count: 6, interval: 0.8 }],
  [{ type: 'normal', count: 8, interval: 0.7 }, { type: 'fast', count: 3, interval: 0.5 }],
  [{ type: 'normal', count: 6, interval: 0.6 }, { type: 'tank', count: 2, interval: 1.5 }],
  [{ type: 'fast', count: 10, interval: 0.4 }],
  [{ type: 'normal', count: 8, interval: 0.5 }, { type: 'tank', count: 3, interval: 1.2 }, { type: 'fast', count: 5, interval: 0.4 }],
  [{ type: 'tank', count: 6, interval: 1.0 }],
  [{ type: 'normal', count: 12, interval: 0.4 }, { type: 'fast', count: 8, interval: 0.3 }],
  [{ type: 'tank', count: 4, interval: 0.8 }, { type: 'fast', count: 10, interval: 0.35 }],
  [{ type: 'normal', count: 15, interval: 0.3 }, { type: 'tank', count: 5, interval: 0.7 }, { type: 'fast', count: 8, interval: 0.3 }],
  [{ type: 'boss', count: 1, interval: 1 }, { type: 'tank', count: 4, interval: 1.0 }, { type: 'fast', count: 10, interval: 0.3 }],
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
const selectedCell = ref(null) // {c, r} for building
const selectedTower = ref(null) // tower object for upgrade/sell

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
      // 到达终点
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
    // 找射程内最前面的敌人（waypointIdx最大，且距离目标最近）
    let target = null
    let bestProgress = -1
    for (const e of enemies) {
      if (e.hp <= 0) continue
      const d = Math.hypot(e.x - tower.x, e.y - tower.y)
      if (d <= tower.range) {
        const progress = e.waypointIdx * 1000 - Math.hypot(
          gridToPixel(PATH_WAYPOINTS[e.waypointIdx]?.c ?? 15, PATH_WAYPOINTS[e.waypointIdx]?.r ?? 2).x - e.x,
          gridToPixel(PATH_WAYPOINTS[e.waypointIdx]?.c ?? 15, PATH_WAYPOINTS[e.waypointIdx]?.r ?? 2).y - e.y
        )
        if (progress > bestProgress) { bestProgress = progress; target = e }
      }
    }
    if (target) {
      // 发射子弹
      bullets.push({
        x: tower.x, y: tower.y,
        targetId: target.id,
        damage: tower.damage,
        speed: tower.projSpeed,
        splash: tower.splash,
        slow: tower.slow,
        slowDur: tower.slowDur,
        color: tower.color,
        size: tower.type === 'cannon' ? 5 : 3,
      })
      tower.cooldown = tower.fireRate
      if (tower.type === 'arrow') play('shoot')
      else if (tower.type === 'cannon') play('explode')
      else play('pop')
    }
  }

  // 更新子弹
  for (const b of bullets) {
    const target = enemies.find(e => e.id === b.targetId && e.hp > 0)
    if (!target) { b.dead = true; continue }
    const dx = target.x - b.x, dy = target.y - b.y
    const dist = Math.hypot(dx, dy)
    const move = b.speed * dt
    if (dist <= move + target.size) {
      // 命中
      if (b.splash > 0) {
        // 溅射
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

  // 点击已有塔
  const tower = towers.find(t => t.c === c && t.r === r)
  if (tower) {
    selectedTower.value = tower
    selectedCell.value = null
    play('select')
    draw()
    return
  }
  // 点击空格（非路径）
  if (!isPathCell(c, r)) {
    selectedCell.value = { c, r }
    selectedTower.value = null
    play('select')
    draw()
    return
  }
  // 点击路径或其他：取消选择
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
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(x, y, CELL, CELL)
      } else {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(x, y, CELL, CELL)
        ctx.strokeStyle = 'rgba(255,255,255,0.03)'
        ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1)
      }
    }
  }

  // 路径中心线
  ctx.strokeStyle = 'rgba(45,212,191,0.15)'
  ctx.lineWidth = 20
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 0; i < PATH_WAYPOINTS.length; i++) {
    const p = gridToPixel(PATH_WAYPOINTS[i].c, PATH_WAYPOINTS[i].r)
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()

  // 起点/终点标记
  const startP = gridToPixel(0, 2)
  const endP = gridToPixel(14, 2)
  ctx.fillStyle = '#2dd4bf'
  ctx.font = '600 10px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('入', startP.x, startP.y + 3)
  ctx.fillStyle = '#f87171'
  ctx.fillText('出', endP.x, endP.y + 3)

  // 选中空格高亮
  if (selectedCell.value) {
    const { c, r } = selectedCell.value
    ctx.fillStyle = 'rgba(45,212,191,0.2)'
    ctx.fillRect(c * CELL, r * CELL, CELL, CELL)
    ctx.strokeStyle = '#2dd4bf'
    ctx.lineWidth = 2
    ctx.strokeRect(c * CELL + 1, r * CELL + 1, CELL - 2, CELL - 2)
  }

  // 选中塔的射程
  if (selectedTower.value) {
    ctx.beginPath()
    ctx.arc(selectedTower.value.x, selectedTower.value.y, selectedTower.value.range, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(45,212,191,0.08)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(45,212,191,0.4)'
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
    ctx.shadowBlur = 6
    ctx.fill()
    ctx.shadowBlur = 0
  }
}

function drawTower(tower) {
  const { x, y } = tower
  // 底座
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.arc(x, y, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = tower.color
  ctx.lineWidth = 2
  ctx.stroke()
  // 形状
  ctx.save()
  ctx.shadowColor = tower.color
  ctx.shadowBlur = 8
  ctx.fillStyle = tower.color
  if (tower.type === 'arrow') {
    // 三角形
    ctx.beginPath()
    ctx.moveTo(x, y - 10)
    ctx.lineTo(x - 8, y + 7)
    ctx.lineTo(x + 8, y + 7)
    ctx.closePath()
    ctx.fill()
  } else if (tower.type === 'cannon') {
    // 圆形
    ctx.beginPath()
    ctx.arc(x, y, 9, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // 菱形
    ctx.beginPath()
    ctx.moveTo(x, y - 10)
    ctx.lineTo(x + 9, y)
    ctx.lineTo(x, y + 10)
    ctx.lineTo(x - 9, y)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  // 等级点
  for (let i = 0; i < tower.level; i++) {
    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    ctx.arc(x - 8 + i * 8, y + 14, 2, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawEnemy(e) {
  ctx.save()
  ctx.shadowColor = e.color
  ctx.shadowBlur = 6
  ctx.beginPath()
  ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2)
  ctx.fillStyle = e.color
  ctx.fill()
  ctx.restore()
  // 减速效果
  if (e.slowTimer > 0) {
    ctx.strokeStyle = '#60a5fa'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(e.x, e.y, e.size + 3, 0, Math.PI * 2)
    ctx.stroke()
  }
  // HP 条
  const hpW = e.size * 2.2
  const hpX = e.x - hpW / 2
  const hpY = e.y - e.size - 7
  ctx.fillStyle = '#1a1a2e'
  ctx.fillRect(hpX, hpY, hpW, 3)
  ctx.fillStyle = e.hp / e.maxHp > 0.4 ? '#34d399' : '#f87171'
  ctx.fillRect(hpX, hpY, hpW * (e.hp / e.maxHp), 3)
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
    title="塔防"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#2dd4bf"
    instructions="点击空格建塔 · 点击塔升级/出售 · 空格开始"
    @restart="start"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent">金币 <b>{{ gold }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ lives }}</b></span>
      <span class="gs-chip">波次 <b>{{ waveNum }}/10</b></span>
      <span class="gs-chip">击杀 <b>{{ kills }}</b></span>
      <span class="gs-chip" v-if="!waveActive && status === 'running' && waveNum < 10">
        <button class="wave-btn" type="button" @click="startWave">▶ 下一波</button>
      </span>
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

      <!-- 建造面板 -->
      <div v-if="selectedCell" class="build-panel">
        <div class="panel-title">建造防御塔</div>
        <button
          v-for="(t, key) in TOWER_TYPES"
          :key="key"
          class="build-btn"
          type="button"
          :disabled="gold < t.cost"
          @click="placeTower(key, selectedCell.c, selectedCell.r)"
        >
          <span class="build-icon" :style="{ color: t.color }">{{ t.icon }}</span>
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
        <p>在非路径格子上建造防御塔，阻止敌人到达终点。生命归零失败，通关 10 波获胜。</p>
        <h3>防御塔</h3>
        <ul>
          <li><b style="color:#2dd4bf">▲ 箭塔</b> 50金：射速快，单体低伤</li>
          <li><b style="color:#f97316">● 炮塔</b> 100金：射速慢，范围溅射</li>
          <li><b style="color:#60a5fa">◆ 冰塔</b> 75金：攻击附带减速</li>
        </ul>
        <h3>敌人</h3>
        <ul>
          <li>普通：均衡 · 快速：高速低血</li>
          <li>坦克：低速高血 · Boss：第10波超高血</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>点击空格选择建造塔</li>
          <li>点击已有塔可升级（最高3级）或出售（返还60%）</li>
          <li>「下一波」按钮开始新波次</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏰</div>
          <h2 class="gs-title">塔防</h2>
          <p class="gs-sub">经典塔防 · 10 波挑战 · 3 种防御塔</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">基地沦陷</h2>
          <p class="gs-score">击杀 <b>{{ kills }}</b> · 波次 <b>{{ waveNum }}</b></p>
          <p class="gs-sub">最高纪录 {{ best }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">防守成功！</h2>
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
  background: rgb(45 212 191 / 0.16);
  color: #2dd4bf;
  border-color: rgb(45 212 191 / 0.3);
}
.wave-btn:hover {
  background: rgb(45 212 191 / 0.28);
}
.build-panel {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(10, 15, 26, 0.96);
  border: 1px solid rgba(45, 212, 191, 0.4);
  border-radius: 12px;
  padding: 14px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 200px;
}
.panel-title {
  color: #2dd4bf;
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
  background: rgba(45, 212, 191, 0.12);
  border-color: rgba(45, 212, 191, 0.4);
}
.build-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.build-btn.upgrade {
  background: rgba(45, 212, 191, 0.1);
  border-color: rgba(45, 212, 191, 0.3);
  color: #2dd4bf;
  justify-content: center;
}
.build-btn.sell {
  background: rgba(250, 204, 21, 0.1);
  border-color: rgba(250, 204, 21, 0.3);
  color: #facc15;
  justify-content: center;
}
.build-icon {
  font-weight: 700;
  font-size: 1rem;
  width: 18px;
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
