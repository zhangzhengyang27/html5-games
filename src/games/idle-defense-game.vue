<script setup>
/**
 * 放置塔防 — Idle Defense
 * 基地在左，僵尸从右进攻，3 种自动武器（大砍刀/回旋斧/冲锋枪）+ 肉铺被动收入，
 * 用金币升级武器和收入，撑过 20 波即通关。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:idle-defense-game-best'
const W = 560
const H = 400
const BASE_X = 60
const BASE_Y = H / 2

// 武器定义
const WEAPON_DEFS = {
  machete: { name: '大砍刀', icon: '🔪', baseDamage: 6, baseRange: 70, baseRate: 0.25, baseCost: 30, color: '#f87171' },
  boomerang: { name: '回旋斧', icon: '🪓', baseDamage: 12, baseRange: 160, baseRate: 1.0, baseCost: 60, color: '#fbbf24' },
  smg: { name: '冲锋枪', icon: '🔫', baseDamage: 3, baseRange: 220, baseRate: 0.08, baseCost: 80, color: '#60a5fa' },
}

// 僵尸类型
const ZOMBIE_TYPES = {
  normal: { name: '普通', color: '#4ade80', hp: 25, speed: 0.6, gold: 5, size: 12, dmg: 1 },
  fast: { name: '快速', color: '#facc15', hp: 12, speed: 1.4, gold: 8, size: 9, dmg: 1 },
  tank: { name: '坦克', color: '#94a3b8', hp: 100, speed: 0.35, gold: 20, size: 16, dmg: 3 },
  boss: { name: 'Boss', color: '#a855f7', hp: 400, speed: 0.3, gold: 100, size: 22, dmg: 5 },
}

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const gold = ref(50)
const baseHp = ref(100)
const waveNum = ref(0)
const waveActive = ref(false)
const kills = ref(0)

// 武器等级
const weaponLevels = ref({ machete: 1, boomerang: 1, smg: 1 })
const incomeLevel = ref(1)

let ctx = null
let raf = 0
let lastTs = 0
let zombies = []
let bullets = []
let boomerangs = []
let slashes = [] // 砍击特效
let weaponCooldowns = { machete: 0, boomerang: 0, smg: 0 }
let spawnQueue = []
let spawnTimer = 0
let incomeTimer = 0
let zombieIdCounter = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function weaponStat(key) {
  const def = WEAPON_DEFS[key]
  const lv = weaponLevels.value[key]
  return {
    damage: Math.round(def.baseDamage * (1 + (lv - 1) * 0.4)),
    range: Math.round(def.baseRange * (1 + (lv - 1) * 0.1)),
    rate: def.baseRate * Math.pow(0.9, lv - 1),
    cost: Math.round(def.baseCost * Math.pow(1.6, lv - 1)),
  }
}

function incomeRate() {
  return 1 + (incomeLevel.value - 1) * 0.8
}
function incomeCost() {
  return Math.round(40 * Math.pow(1.7, incomeLevel.value - 1))
}

function upgradeWeapon(key) {
  const cost = weaponStat(key).cost
  if (gold.value < cost) { play('error'); return }
  gold.value -= cost
  weaponLevels.value[key]++
  play('score')
}
function upgradeIncome() {
  const cost = incomeCost()
  if (gold.value < cost) { play('error'); return }
  gold.value -= cost
  incomeLevel.value++
  play('coin')
}

// 生成波次配置
function genWave(n) {
  const groups = []
  const baseCount = 4 + n * 2
  if (n % 5 === 0) {
    // Boss 波
    groups.push({ type: 'boss', count: 1, interval: 1 })
    groups.push({ type: 'tank', count: Math.floor(n / 5), interval: 1.2 })
    groups.push({ type: 'normal', count: baseCount, interval: 0.6 })
  } else {
    groups.push({ type: 'normal', count: baseCount, interval: 0.7 })
    if (n >= 2) groups.push({ type: 'fast', count: Math.floor(n * 1.5), interval: 0.4 })
    if (n >= 3) groups.push({ type: 'tank', count: Math.floor(n / 2), interval: 1.0 })
  }
  return groups
}

function fullReset() {
  zombies = []
  bullets = []
  boomerangs = []
  slashes = []
  spawnQueue = []
  spawnTimer = 0
  incomeTimer = 0
  weaponCooldowns = { machete: 0, boomerang: 0, smg: 0 }
  zombieIdCounter = 0
  gold.value = 50
  baseHp.value = 100
  waveNum.value = 0
  waveActive.value = false
  kills.value = 0
  score.value = 0
  newRecord.value = false
  weaponLevels.value = { machete: 1, boomerang: 1, smg: 1 }
  incomeLevel.value = 1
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
  score.value = kills.value * 5 + waveNum.value * 50 + (win ? 1000 : 0)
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
  if (waveNum.value >= 20) return
  waveNum.value++
  const config = genWave(waveNum.value)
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

function spawnZombie(type) {
  const t = ZOMBIE_TYPES[type]
  const hpScale = 1 + (waveNum.value - 1) * 0.08
  zombies.push({
    id: ++zombieIdCounter,
    type,
    x: W + 20,
    y: BASE_Y + (Math.random() - 0.5) * 120,
    hp: Math.round(t.hp * hpScale),
    maxHp: Math.round(t.hp * hpScale),
    speed: t.speed,
    gold: t.gold,
    size: t.size,
    color: t.color,
    dmg: t.dmg,
    hitFlash: 0,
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

  // 被动收入
  incomeTimer += dtSec
  if (incomeTimer >= 1) {
    incomeTimer -= 1
    gold.value += Math.round(incomeRate())
  }

  // 生成僵尸
  if (waveActive.value && spawnQueue.length > 0) {
    spawnTimer += dtSec
    while (spawnQueue.length > 0 && spawnTimer >= spawnQueue[0].time) {
      spawnZombie(spawnQueue[0].type)
      spawnQueue.shift()
    }
  }

  // 移动僵尸
  for (const z of zombies) {
    if (z.hp <= 0) continue
    if (z.hitFlash > 0) z.hitFlash -= dtSec
    const dx = BASE_X - z.x
    const dy = BASE_Y - z.y
    const dist = Math.hypot(dx, dy)
    const move = z.speed * 1.2 * dt
    if (dist <= move + 20) {
      // 攻击基地
      baseHp.value -= z.dmg
      z.hp = 0
      play('hit')
      if (baseHp.value <= 0) { baseHp.value = 0; finish(false); return }
    } else {
      z.x += (dx / dist) * move
      z.y += (dy / dist) * move
    }
  }

  // 武器攻击
  for (const key of ['machete', 'boomerang', 'smg']) {
    weaponCooldowns[key] -= dtSec
    if (weaponCooldowns[key] > 0) continue
    const stat = weaponStat(key)
    const wx = BASE_X + 10
    const wy = key === 'machete' ? BASE_Y - 50 : key === 'boomerang' ? BASE_Y : BASE_Y + 50
    // 找最近的僵尸
    let target = null
    let minDist = Infinity
    for (const z of zombies) {
      if (z.hp <= 0) continue
      const d = Math.hypot(z.x - wx, z.y - wy)
      if (d <= stat.range && d < minDist) { minDist = d; target = z }
    }
    if (!target) continue
    weaponCooldowns[key] = stat.rate

    if (key === 'machete') {
      // 近战砍击
      target.hp -= stat.damage
      target.hitFlash = 0.1
      slashes.push({ x: target.x, y: target.y, life: 0.2, color: WEAPON_DEFS.machete.color })
      play('pop')
      if (target.hp <= 0) onZombieKilled(target)
    } else if (key === 'boomerang') {
      // 回旋斧：飞出再回来
      boomerangs.push({
        x: wx, y: wy,
        startX: wx, startY: wy,
        targetX: target.x, targetY: target.y,
        phase: 'out', // out | back
        damage: stat.damage,
        speed: 5,
        hit: new Set(),
        color: WEAPON_DEFS.boomerang.color,
        angle: 0,
      })
      play('shoot')
    } else if (key === 'smg') {
      // 冲锋枪子弹
      bullets.push({
        x: wx, y: wy,
        targetId: target.id,
        damage: stat.damage,
        speed: 10,
        color: WEAPON_DEFS.smg.color,
      })
      play('shoot')
    }
  }

  // 更新子弹
  for (const b of bullets) {
    const target = zombies.find(z => z.id === b.targetId && z.hp > 0)
    if (!target) { b.dead = true; continue }
    const dx = target.x - b.x, dy = target.y - b.y
    const dist = Math.hypot(dx, dy)
    const move = b.speed * dt
    if (dist <= move + target.size) {
      target.hp -= b.damage
      target.hitFlash = 0.08
      b.dead = true
      if (target.hp <= 0) onZombieKilled(target)
    } else {
      b.x += (dx / dist) * move
      b.y += (dy / dist) * move
    }
  }
  bullets = bullets.filter(b => !b.dead)

  // 更新回旋斧
  for (const bo of boomerangs) {
    bo.angle += 0.3 * dt
    if (bo.phase === 'out') {
      const dx = bo.targetX - bo.x, dy = bo.targetY - bo.y
      const dist = Math.hypot(dx, dy)
      const move = bo.speed * dt
      if (dist <= move) {
        bo.x = bo.targetX
        bo.y = bo.targetY
        bo.phase = 'back'
      } else {
        bo.x += (dx / dist) * move
        bo.y += (dy / dist) * move
      }
    } else {
      const dx = bo.startX - bo.x, dy = bo.startY - bo.y
      const dist = Math.hypot(dx, dy)
      const move = bo.speed * 1.2 * dt
      if (dist <= move + 5) {
        bo.dead = true
        continue
      } else {
        bo.x += (dx / dist) * move
        bo.y += (dy / dist) * move
      }
    }
    // 碰撞伤害（飞出和飞回都造成伤害）
    for (const z of zombies) {
      if (z.hp <= 0 || bo.hit.has(z.id)) continue
      if (Math.hypot(z.x - bo.x, z.y - bo.y) <= z.size + 8) {
        z.hp -= bo.damage
        z.hitFlash = 0.1
        bo.hit.add(z.id)
        if (z.hp <= 0) onZombieKilled(z)
      }
    }
  }
  boomerangs = boomerangs.filter(b => !b.dead)

  // 更新砍击特效
  for (const s of slashes) s.life -= dtSec
  slashes = slashes.filter(s => s.life > 0)

  // 清理死亡僵尸
  zombies = zombies.filter(z => z.hp > 0)

  // 检查波次结束
  if (waveActive.value && spawnQueue.length === 0 && zombies.length === 0) {
    waveActive.value = false
    gold.value += 20 + waveNum.value * 3
    play('coin')
    if (waveNum.value >= 20) {
      finish(true)
    }
  }
}

function onZombieKilled(z) {
  gold.value += z.gold
  kills.value++
  play('pop')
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
  const bg = ctx.createLinearGradient(0, 0, W, 0)
  bg.addColorStop(0, '#1a1206')
  bg.addColorStop(0.3, '#0f0d08')
  bg.addColorStop(1, '#0a0a0f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 地面
  ctx.fillStyle = 'rgba(252,211,77,0.04)'
  ctx.fillRect(0, H * 0.65, W, H * 0.35)

  // 基地
  drawBase()

  // 武器
  drawWeapons()

  // 僵尸
  for (const z of zombies) drawZombie(z)

  // 子弹
  for (const b of bullets) {
    ctx.beginPath()
    ctx.arc(b.x, b.y, 3, 0, Math.PI * 2)
    ctx.fillStyle = b.color
    ctx.shadowColor = b.color
    ctx.shadowBlur = 6
    ctx.fill()
    ctx.shadowBlur = 0
  }

  // 回旋斧
  for (const bo of boomerangs) {
    ctx.save()
    ctx.translate(bo.x, bo.y)
    ctx.rotate(bo.angle)
    ctx.fillStyle = bo.color
    ctx.shadowColor = bo.color
    ctx.shadowBlur = 8
    // 十字斧形
    ctx.fillRect(-10, -2, 20, 4)
    ctx.fillRect(-2, -10, 4, 20)
    ctx.restore()
    ctx.shadowBlur = 0
  }

  // 砍击特效
  for (const s of slashes) {
    const alpha = s.life / 0.2
    ctx.strokeStyle = s.color
    ctx.globalAlpha = alpha
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(s.x, s.y, 18, -0.5, 0.8)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

function drawBase() {
  // 基地建筑
  ctx.save()
  ctx.shadowColor = '#fcd34d'
  ctx.shadowBlur = 15
  ctx.fillStyle = '#78350f'
  ctx.fillRect(BASE_X - 30, BASE_Y - 55, 50, 110)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(BASE_X - 35, BASE_Y - 65, 60, 15)
  // 门
  ctx.fillStyle = '#451a03'
  ctx.fillRect(BASE_X - 12, BASE_Y + 15, 24, 40)
  // 窗户
  ctx.fillStyle = '#fcd34d'
  ctx.fillRect(BASE_X - 22, BASE_Y - 40, 12, 12)
  ctx.fillRect(BASE_X + 4, BASE_Y - 40, 12, 12)
  ctx.restore()
  // 基地HP条
  const hpW = 70
  const hpX = BASE_X - 35
  const hpY = BASE_Y - 78
  ctx.fillStyle = '#1a1a2e'
  ctx.fillRect(hpX, hpY, hpW, 5)
  ctx.fillStyle = baseHp.value > 30 ? '#34d399' : '#f87171'
  ctx.fillRect(hpX, hpY, hpW * (baseHp.value / 100), 5)
  ctx.fillStyle = '#fff'
  ctx.font = '600 9px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`基地 ${baseHp.value}`, BASE_X, hpY - 4)
}

function drawWeapons() {
  const positions = {
    machete: { x: BASE_X + 10, y: BASE_Y - 50 },
    boomerang: { x: BASE_X + 10, y: BASE_Y },
    smg: { x: BASE_X + 10, y: BASE_Y + 50 },
  }
  for (const [key, pos] of Object.entries(positions)) {
    const def = WEAPON_DEFS[key]
    const stat = weaponStat(key)
    // 武器底座
    ctx.beginPath()
    ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2)
    ctx.fillStyle = '#1e293b'
    ctx.fill()
    ctx.strokeStyle = def.color
    ctx.lineWidth = 2
    ctx.stroke()
    // emoji
    ctx.font = '16px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(def.icon, pos.x, pos.y + 1)
    // 等级
    ctx.fillStyle = '#facc15'
    ctx.font = '700 9px Inter, system-ui, sans-serif'
    ctx.fillText(`Lv.${weaponLevels.value[key]}`, pos.x, pos.y + 22)
    // 射程圈（淡）
    ctx.beginPath()
    ctx.arc(pos.x, pos.y, stat.range, 0, Math.PI * 2)
    ctx.strokeStyle = def.color + '18'
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

function drawZombie(z) {
  ctx.save()
  if (z.hitFlash > 0) {
    ctx.shadowColor = '#fff'
    ctx.shadowBlur = 12
  } else {
    ctx.shadowColor = z.color
    ctx.shadowBlur = 6
  }
  // 身体（人形简化：头+身体）
  ctx.fillStyle = z.hitFlash > 0 ? '#fff' : z.color
  // 头
  ctx.beginPath()
  ctx.arc(z.x, z.y - z.size * 0.6, z.size * 0.5, 0, Math.PI * 2)
  ctx.fill()
  // 身体
  ctx.fillRect(z.x - z.size * 0.4, z.y - z.size * 0.2, z.size * 0.8, z.size * 1.1)
  ctx.restore()
  // 眼睛
  ctx.fillStyle = '#dc2626'
  ctx.beginPath()
  ctx.arc(z.x - z.size * 0.15, z.y - z.size * 0.65, 1.5, 0, Math.PI * 2)
  ctx.arc(z.x + z.size * 0.15, z.y - z.size * 0.65, 1.5, 0, Math.PI * 2)
  ctx.fill()
  // HP 条
  const hpW = z.size * 2
  const hpX = z.x - hpW / 2
  const hpY = z.y - z.size * 1.6
  ctx.fillStyle = '#1a1a2e'
  ctx.fillRect(hpX, hpY, hpW, 3)
  ctx.fillStyle = z.hp / z.maxHp > 0.4 ? '#34d399' : '#f87171'
  ctx.fillRect(hpX, hpY, hpW * (z.hp / z.maxHp), 3)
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
</script>

<template>
  <GameShell
    title="放置塔防"
    :ratio="1.4"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#fcd34d"
    instructions="武器自动攻击 · 用金币升级 · 撑过20波 · 空格开始"
    @restart="start"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent">金币 <b>{{ gold }}</b></span>
      <span class="gs-chip gs-chip--life">基地 <b>{{ baseHp }}</b></span>
      <span class="gs-chip">波次 <b>{{ waveNum }}/20</b></span>
      <span class="gs-chip">击杀 <b>{{ kills }}</b></span>
      <span class="gs-chip" v-if="!waveActive && status === 'running' && waveNum < 20">
        <button class="wave-btn" type="button" @click="startWave">▶ 下一波</button>
      </span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>基地在左侧，僵尸从右侧一波波进攻。武器自动攻击，你只需专注升级决策。撑过 20 波即通关，基地生命归零失败。</p>

        <h3>武器升级</h3>
        <div v-for="(def, key) in WEAPON_DEFS" :key="key" class="upgrade-row">
          <div class="upgrade-info">
            <span class="upgrade-icon">{{ def.icon }}</span>
            <span class="upgrade-name">{{ def.name }}</span>
            <span class="upgrade-lv">Lv.{{ weaponLevels[key] }}</span>
          </div>
          <div class="upgrade-stats">
            伤害{{ weaponStat(key).damage }} · 射程{{ weaponStat(key).range }}
          </div>
          <button
            class="upgrade-btn"
            type="button"
            :disabled="gold < weaponStat(key).cost"
            @click="upgradeWeapon(key)"
          >升级 {{ weaponStat(key).cost }}金</button>
        </div>

        <h3>肉铺收入</h3>
        <div class="upgrade-row">
          <div class="upgrade-info">
            <span class="upgrade-icon">🥩</span>
            <span class="upgrade-name">肉铺</span>
            <span class="upgrade-lv">Lv.{{ incomeLevel }}</span>
          </div>
          <div class="upgrade-stats">每秒 +{{ incomeRate() }} 金</div>
          <button
            class="upgrade-btn"
            type="button"
            :disabled="gold < incomeCost()"
            @click="upgradeIncome"
          >升级 {{ incomeCost() }}金</button>
        </div>

        <h3>僵尸类型</h3>
        <ul>
          <li>普通：均衡 · 快速：高速低血</li>
          <li>坦克：高血慢速 · Boss：每5波出现</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🧟</div>
          <h2 class="gs-title">放置塔防</h2>
          <p class="gs-sub">自动战斗 · 升级策略 · 20 波僵尸围城</p>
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
          <h2 class="gs-title gs-title--win">守住基地！</h2>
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
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.wave-btn {
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0 12px;
  width: auto;
  background: rgb(252 211 77 / 0.16);
  color: #fcd34d;
  border-color: rgb(252 211 77 / 0.3);
}
.wave-btn:hover {
  background: rgb(252 211 77 / 0.28);
}
.upgrade-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border-radius: 8px;
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.06);
  margin-bottom: 6px;
}
.upgrade-info {
  display: flex;
  align-items: center;
  gap: 6px;
}
.upgrade-icon {
  font-size: 1rem;
}
.upgrade-name {
  font-weight: 600;
  font-size: 0.8125rem;
  color: rgb(var(--color-text-rgb));
}
.upgrade-lv {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: #facc15;
  font-weight: 700;
}
.upgrade-stats {
  font-size: 0.6875rem;
  color: rgba(255,255,255,0.5);
}
.upgrade-btn {
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid rgba(252, 211, 77, 0.3);
  background: rgba(252, 211, 77, 0.1);
  color: #fcd34d;
  cursor: pointer;
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 600;
  transition: background 0.15s;
}
.upgrade-btn:hover:not(:disabled) {
  background: rgba(252, 211, 77, 0.22);
}
.upgrade-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
</style>
