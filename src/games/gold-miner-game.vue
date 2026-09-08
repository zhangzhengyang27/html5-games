<script setup>
/**
 * 黄金矿工 — 摆动钩子抓取地下金块，限时达标过关。
 * 5 关，物体重量影响收回速度，关卡间商店购买道具。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:gold-miner-game-best'
const W = 480
const H = 640
const MINER = { x: W / 2, y: 38 }
const HOOK_MIN = 32
const HOOK_MAX = 560
const SWING_SPEED = 1.6
const EXTEND_SPEED = 7
const RETRACT_BASE = 6
const LEVEL_TIME = 60

// 物体类型定义
const OBJ_TYPES = {
  gold_large: { r: 22, value: 500, weight: 4, color: '#fbbf24', label: '金' },
  gold_medium: { r: 16, value: 200, weight: 2.5, color: '#f59e0b', label: '金' },
  gold_small: { r: 11, value: 50, weight: 1.2, color: '#d97706', label: '金' },
  gem: { r: 8, value: 600, weight: 0.8, color: '#22d3ee', label: '💎' },
  stone: { r: 18, value: 20, weight: 5, color: '#6b7280', label: '石' },
  bone: { r: 14, value: 50, weight: 2, color: '#e5e7eb', label: '骨' },
  moneybag: { r: 13, value: 0, weight: 1.5, color: '#84cc16', label: '袋' },
}

// 关卡配置
const LEVELS = [
  { target: 500, counts: { gold_large: 2, gold_medium: 3, gold_small: 4, gem: 1, stone: 3, bone: 2, moneybag: 1 } },
  { target: 1000, counts: { gold_large: 2, gold_medium: 4, gold_small: 4, gem: 2, stone: 4, bone: 2, moneybag: 2 } },
  { target: 1600, counts: { gold_large: 3, gold_medium: 4, gold_small: 3, gem: 2, stone: 5, bone: 3, moneybag: 2 } },
  { target: 2300, counts: { gold_large: 3, gold_medium: 5, gold_small: 4, gem: 3, stone: 5, bone: 3, moneybag: 3 } },
  { target: 3200, counts: { gold_large: 4, gold_medium: 5, gold_small: 4, gem: 3, stone: 6, bone: 4, moneybag: 3 } },
]

// 商店道具
const SHOP_ITEMS = [
  { id: 'dynamite', name: '炸药', icon: '🧨', cost: 100, desc: '收回时按 D 炸掉抓住的石头' },
  { id: 'strength', name: '力量药水', icon: '💪', cost: 150, desc: '下一关收回速度 +60%' },
  { id: 'clover', name: '幸运草', icon: '🍀', cost: 100, desc: '下一关钱袋价值翻倍' },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle') // idle | running | paused | over | won | shop
const newRecord = ref(false)
const level = ref(1)
const timeLeft = ref(LEVEL_TIME)
const levelScore = ref(0)

// 道具库存
const dynamites = ref(0)
const strengthActive = ref(false)
const cloverActive = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let hookAngle = 0
let hookDir = 1
let hookLen = HOOK_MIN
let hookState = 'idle' // idle | extending | retracting
let objects = []
let caughtObj = null
let timerAccum = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function generateObjects(lvIdx) {
  objects = []
  const counts = LEVELS[lvIdx].counts
  const placed = []
  for (const [type, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i++) {
      const def = OBJ_TYPES[type]
      let attempts = 0
      while (attempts < 60) {
        const x = 30 + Math.random() * (W - 60)
        const y = 130 + Math.random() * (H - 180)
        let ok = true
        for (const p of placed) {
          if (Math.hypot(p.x - x, p.y - y) < p.r + def.r + 6) { ok = false; break }
        }
        if (ok) {
          let value = def.value
          if (type === 'moneybag') {
            value = 100 + Math.floor(Math.random() * 400)
            if (cloverActive.value) value *= 2
          }
          objects.push({ type, x, y, r: def.r, value, weight: def.weight, color: def.color, caught: false })
          placed.push({ x, y, r: def.r })
          break
        }
        attempts++
      }
    }
  }
}

function initLevel(lvIdx) {
  hookAngle = 0
  hookDir = 1
  hookLen = HOOK_MIN
  hookState = 'idle'
  caughtObj = null
  timerAccum = 0
  timeLeft.value = LEVEL_TIME
  levelScore.value = 0
  generateObjects(lvIdx)
}

function fullReset() {
  score.value = 0
  level.value = 1
  newRecord.value = false
  dynamites.value = 0
  strengthActive.value = false
  cloverActive.value = false
  initLevel(0)
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}
function resume() {
  if (status.value === 'paused') { status.value = 'running'; lastTs = 0; loop() }
}
function pause() {
  if (status.value === 'running') { status.value = 'paused'; cancelAnimationFrame(raf) }
}
function togglePause() {
  if (status.value === 'running') pause()
  else if (status.value === 'paused') resume()
}
function restart() { cancelAnimationFrame(raf); start() }

function nextLevel() {
  level.value++
  strengthActive.value = false
  cloverActive.value = false
  initLevel(level.value - 1)
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(win ? 'win' : 'gameover')
  draw()
}

function endLevel() {
  cancelAnimationFrame(raf)
  if (score.value >= LEVELS[level.value - 1].target) {
    if (level.value >= 5) {
      finish(true)
    } else {
      status.value = 'shop'
      play('coin')
      draw()
    }
  } else {
    finish(false)
  }
}

function buyItem(itemId) {
  const item = SHOP_ITEMS.find(i => i.id === itemId)
  if (!item || score.value < item.cost) { play('error'); return }
  score.value -= item.cost
  if (itemId === 'dynamite') dynamites.value++
  else if (itemId === 'strength') strengthActive.value = true
  else if (itemId === 'clover') cloverActive.value = true
  play('select')
  draw()
}

function useDynamite() {
  if (hookState !== 'retracting' || !caughtObj || dynamites.value <= 0) return
  dynamites.value--
  // 炸掉抓住的物体
  caughtObj = null
  play('explode')
  // 空钩快速收回
}

function launchHook() {
  if (hookState !== 'idle' || status.value !== 'running') return
  hookState = 'extending'
  play('shoot')
}

function hookTip() {
  return {
    x: MINER.x + Math.sin(hookAngle) * hookLen,
    y: MINER.y + Math.cos(hookAngle) * hookLen,
  }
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
  // 计时
  timerAccum += dt / 60
  if (timerAccum >= 1) {
    timerAccum -= 1
    timeLeft.value--
    if (timeLeft.value <= 0) {
      timeLeft.value = 0
      endLevel()
      return
    }
  }

  if (hookState === 'idle') {
    hookAngle += hookDir * SWING_SPEED * Math.PI / 180 * dt
    if (hookAngle > 70 * Math.PI / 180) { hookAngle = 70 * Math.PI / 180; hookDir = -1 }
    if (hookAngle < -70 * Math.PI / 180) { hookAngle = -70 * Math.PI / 180; hookDir = 1 }
  } else if (hookState === 'extending') {
    hookLen += EXTEND_SPEED * dt
    const tip = hookTip()
    // 边界检测
    if (tip.x < 10 || tip.x > W - 10 || tip.y > H - 10 || hookLen >= HOOK_MAX) {
      hookState = 'retracting'
      play('block')
    }
    // 碰撞物体
    for (const obj of objects) {
      if (obj.caught) continue
      if (Math.hypot(tip.x - obj.x, tip.y - obj.y) < obj.r + 5) {
        obj.caught = true
        caughtObj = obj
        hookState = 'retracting'
        play('coin')
        break
      }
    }
  } else if (hookState === 'retracting') {
    let speed = RETRACT_BASE
    if (caughtObj) {
      speed = RETRACT_BASE / caughtObj.weight
      if (strengthActive.value) speed *= 1.6
    }
    hookLen -= speed * dt
    // 被抓物体跟随钩子
    if (caughtObj) {
      const tip = hookTip()
      caughtObj.x = tip.x
      caughtObj.y = tip.y
    }
    if (hookLen <= HOOK_MIN) {
      hookLen = HOOK_MIN
      if (caughtObj) {
        score.value += caughtObj.value
        levelScore.value += caughtObj.value
        objects = objects.filter(o => o !== caughtObj)
        play('score')
        caughtObj = null
      }
      hookState = 'idle'
    }
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  // 天空
  const sky = ctx.createLinearGradient(0, 0, 0, 100)
  sky.addColorStop(0, '#1a1003')
  sky.addColorStop(1, '#2d1b06')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, 100)

  // 地下
  const ground = ctx.createLinearGradient(0, 100, 0, H)
  ground.addColorStop(0, '#3d2817')
  ground.addColorStop(0.3, '#2a1a0e')
  ground.addColorStop(1, '#1a0f08')
  ctx.fillStyle = ground
  ctx.fillRect(0, 100, W, H - 100)

  // 地表线
  ctx.strokeStyle = '#ca8a04'
  ctx.lineWidth = 3
  ctx.shadowColor = '#ca8a04'
  ctx.shadowBlur = 6
  ctx.beginPath()
  ctx.moveTo(0, 100)
  ctx.lineTo(W, 100)
  ctx.stroke()
  ctx.shadowBlur = 0

  // 地下纹理点
  ctx.fillStyle = 'rgba(202,138,4,0.08)'
  for (let i = 0; i < 30; i++) {
    const sx = (i * 73) % W
    const sy = 120 + (i * 47) % (H - 140)
    ctx.beginPath()
    ctx.arc(sx, sy, 2, 0, Math.PI * 2)
    ctx.fill()
  }

  // 物体
  for (const obj of objects) {
    drawObject(obj)
  }

  // 钩子绳
  const tip = hookTip()
  ctx.strokeStyle = '#a8a29e'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(MINER.x, MINER.y)
  ctx.lineTo(tip.x, tip.y)
  ctx.stroke()

  // 钩子
  ctx.save()
  ctx.translate(tip.x, tip.y)
  ctx.rotate(hookAngle)
  ctx.strokeStyle = '#d4d4d8'
  ctx.lineWidth = 3
  ctx.shadowColor = '#ca8a04'
  ctx.shadowBlur = 4
  // V 形钩
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-7, 14)
  ctx.moveTo(0, 0)
  ctx.lineTo(7, 14)
  ctx.stroke()
  ctx.restore()

  // 矿工
  drawMiner()

  // 目标/时间 HUD 文字（画布内辅助）
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = '11px Inter, system-ui'
  ctx.textAlign = 'left'
  ctx.fillText(`目标 ${LEVELS[level.value - 1].target}`, 10, 20)
  ctx.textAlign = 'right'
  ctx.fillText(`本关 +${levelScore.value}`, W - 10, 20)

  // 道具提示
  if (dynamites.value > 0) {
    ctx.fillStyle = 'rgba(248,113,113,0.8)'
    ctx.font = '600 11px Inter, system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(`🧨 x${dynamites.value} (按 D)`, W / 2, 20)
  }
}

function drawObject(obj) {
  ctx.save()
  ctx.shadowColor = obj.color
  ctx.shadowBlur = 8
  if (obj.type === 'gem') {
    // 钻石形
    ctx.fillStyle = obj.color
    ctx.beginPath()
    ctx.moveTo(obj.x, obj.y - obj.r)
    ctx.lineTo(obj.x + obj.r, obj.y)
    ctx.lineTo(obj.x, obj.y + obj.r)
    ctx.lineTo(obj.x - obj.r, obj.y)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1
    ctx.stroke()
  } else if (obj.type === 'moneybag') {
    // 钱袋
    ctx.fillStyle = obj.color
    ctx.beginPath()
    ctx.arc(obj.x, obj.y + 2, obj.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#65a30d'
    ctx.fillRect(obj.x - 5, obj.y - obj.r, 10, 5)
    ctx.fillStyle = '#fff'
    ctx.font = '700 9px Inter, system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('$', obj.x, obj.y + 2)
  } else if (obj.type === 'bone') {
    ctx.fillStyle = obj.color
    ctx.beginPath()
    ctx.arc(obj.x - obj.r * 0.6, obj.y - obj.r * 0.3, obj.r * 0.4, 0, Math.PI * 2)
    ctx.arc(obj.x - obj.r * 0.6, obj.y + obj.r * 0.3, obj.r * 0.4, 0, Math.PI * 2)
    ctx.arc(obj.x + obj.r * 0.6, obj.y - obj.r * 0.3, obj.r * 0.4, 0, Math.PI * 2)
    ctx.arc(obj.x + obj.r * 0.6, obj.y + obj.r * 0.3, obj.r * 0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(obj.x - obj.r * 0.7, obj.y - obj.r * 0.25, obj.r * 1.4, obj.r * 0.5)
  } else {
    // 金块/石头：不规则圆形
    const grad = ctx.createRadialGradient(obj.x - obj.r * 0.3, obj.y - obj.r * 0.3, 2, obj.x, obj.y, obj.r)
    grad.addColorStop(0, lightenColor(obj.color, 30))
    grad.addColorStop(1, obj.color)
    ctx.fillStyle = grad
    ctx.beginPath()
    const sides = 7
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2
      const rr = obj.r * (0.85 + 0.15 * Math.sin(i * 2.7))
      const px = obj.x + Math.cos(a) * rr
      const py = obj.y + Math.sin(a) * rr
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

function drawMiner() {
  const { x, y } = MINER
  ctx.save()
  // 身体
  ctx.fillStyle = '#1e3a5f'
  ctx.beginPath()
  ctx.arc(x, y + 8, 14, 0, Math.PI * 2)
  ctx.fill()
  // 头
  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.arc(x, y - 6, 10, 0, Math.PI * 2)
  ctx.fill()
  // 安全帽
  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.arc(x, y - 8, 11, Math.PI, 0)
  ctx.fill()
  ctx.fillRect(x - 13, y - 9, 26, 3)
  // 帽灯
  ctx.fillStyle = '#fef08a'
  ctx.shadowColor = '#fef08a'
  ctx.shadowBlur = 6
  ctx.beginPath()
  ctx.arc(x, y - 14, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function lightenColor(color, percent) {
  const num = parseInt(color.replace('#', ''), 16)
  const amt = Math.round(2.55 * percent)
  const R = Math.min(255, (num >> 16) + amt)
  const G = Math.min(255, ((num >> 8) & 0x00ff) + amt)
  const B = Math.min(255, (num & 0x0000ff) + amt)
  return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`
}

function onPointer(e) {
  unlock()
  if (status.value === 'running' && e.type === 'pointerdown') launchHook()
}

function onKeyDown(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else if (status.value === 'shop') nextLevel()
    else togglePause()
    return
  }
  if (status.value !== 'running') return
  if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    e.preventDefault()
    launchHook()
  }
  if (e.key === 'd' || e.key === 'D') {
    e.preventDefault()
    useDynamite()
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
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="黄金矿工"
    :ratio="480 / 640"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#ca8a04"
    instructions="空格/点击 放钩 · D 炸药 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">金币 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/5</b></span>
      <span class="gs-chip" :class="{ 'gs-chip--life': timeLeft <= 10 }">时间 <b>{{ timeLeft }}s</b></span>
      <span class="gs-chip" v-if="dynamites > 0">🧨 <b>{{ dynamites }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>摆动钩子抓取地下金块和宝石，在 60 秒内达到目标分数即可过关，共 5 关。物体越重收回越慢。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>空格</kbd> / 点击画面：放出钩子</li>
          <li><kbd>D</kbd>：收回时用炸药炸掉抓住的物体</li>
          <li><kbd>空格</kbd>：开始 / 暂停</li>
        </ul>
        <h3>物体价值</h3>
        <ul>
          <li>大金块 500 · 中金块 200 · 小金块 50</li>
          <li>💎 宝石 600（轻且快）· 骨头 50</li>
          <li>钱袋 100-500 随机 · 石头仅 20 且重</li>
        </ul>
        <h3>商店道具</h3>
        <ul>
          <li>🧨 炸药 100：炸掉当前抓住的石头</li>
          <li>💪 力量药水 150：下关收回 +60%</li>
          <li>🍀 幸运草 100：下关钱袋翻倍</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⛏️</div>
          <h2 class="gs-title">黄金矿工</h2>
          <p class="gs-sub">抓金块 · 5 关挑战 · 限时达标</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'shop'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title" style="color:#ca8a04">第 {{ level }} 关通过！</h2>
          <p class="gs-sub">金币 <b style="color:#ca8a04">{{ score }}</b> · 购买道具或直接进入下一关</p>
          <div class="shop-items">
            <button
              v-for="item in SHOP_ITEMS"
              :key="item.id"
              class="shop-btn"
              type="button"
              :disabled="score < item.cost"
              @click="buyItem(item.id)"
            >
              <span class="shop-icon">{{ item.icon }}</span>
              <span class="shop-name">{{ item.name }}</span>
              <span class="shop-desc">{{ item.desc }}</span>
              <span class="shop-cost">{{ item.cost }} 金</span>
            </button>
          </div>
          <p class="gs-sub" v-if="dynamites > 0">已有炸药 x{{ dynamites }}</p>
          <button class="gs-btn" type="button" @click="nextLevel">进入第 {{ level + 1 }} 关 →</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">未达标！</h2>
          <p class="gs-score">金币 <b>{{ score }}</b> · 目标 {{ LEVELS[level - 1].target }}</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best}` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">淘金大师！</h2>
          <p class="gs-score">总金币 <b>{{ score }}</b></p>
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
.shop-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  max-width: 280px;
}
.shop-btn {
  display: grid;
  grid-template-columns: 28px 1fr auto;
  grid-template-rows: auto auto;
  align-items: center;
  gap: 2px 8px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(202, 138, 4, 0.3);
  background: rgba(202, 138, 4, 0.08);
  color: rgb(var(--color-text-rgb));
  cursor: pointer;
  font-family: var(--font-body);
  text-align: left;
}
.shop-btn:hover:not(:disabled) {
  background: rgba(202, 138, 4, 0.18);
}
.shop-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.shop-icon {
  grid-row: 1 / 3;
  font-size: 1.25rem;
}
.shop-name {
  font-weight: 700;
  font-size: 0.8125rem;
}
.shop-desc {
  grid-column: 2;
  font-size: 0.6875rem;
  color: rgba(255, 255, 255, 0.5);
}
.shop-cost {
  grid-row: 1 / 3;
  font-family: var(--font-mono);
  font-weight: 700;
  color: #ca8a04;
  font-size: 0.8125rem;
}
</style>
