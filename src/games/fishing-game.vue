<script setup>
/**
 * 钓鱼 — Fishing Game
 * 抛钩下沉，左右移动鱼钩碰鱼钓起，鱼有分值和重量（重量影响收线速度）。
 * 60 秒/关，达标过关，3 关递进。Canvas 自绘 + emoji 鱼。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:fishing-game-best'
const W = 480
const H = 560
const WATER_TOP = 70
const HOOK_SINK_SPEED = 2.2
const HOOK_REEL_BASE = 3.5

// 鱼种：emoji, 名称, 分值, 重量(影响收线), 基础概率
const FISH_TYPES = [
  { emoji: '🐟', name: '小鱼', score: 10, weight: 1, prob: 30 },
  { emoji: '🐠', name: '中鱼', score: 25, weight: 2, prob: 25 },
  { emoji: '🐡', name: '大鱼', score: 50, weight: 3, prob: 18 },
  { emoji: '🦈', name: '金鱼', score: 100, weight: 2, prob: 7 },
  { emoji: '👢', name: '靴子', score: 0, weight: 5, prob: 12 },
  { emoji: '📦', name: '宝箱', score: 200, weight: 6, prob: 8 },
]

const LEVELS = [
  { target: 150, fishSpeed: 1.0, rareBoost: 0, spawnRate: 120 },
  { target: 350, fishSpeed: 1.4, rareBoost: 5, spawnRate: 100 },
  { target: 600, fishSpeed: 1.8, rareBoost: 10, spawnRate: 85 },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const level = ref(1)
const levelScore = ref(0)
const timeLeft = ref(60)
const status = ref('idle') // idle | casting | sinking | reeling | levelup | over | won
const newRecord = ref(false)
const caughtInfo = ref('')
const gameStarted = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let fishes = [] // { type, x, y, dir, speed }
let hook = { x: W / 2, y: WATER_TOP, active: false }
let caughtFish = null
let keys = { left: false, right: false }
let spawnTimer = 0
let elapsed = 0
let levelupTimer = 0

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

function fullReset() {
  score.value = 0
  level.value = 1
  levelScore.value = 0
  timeLeft.value = 60
  newRecord.value = false
  caughtInfo.value = ''
  fishes = []
  hook = { x: W / 2, y: WATER_TOP, active: false }
  caughtFish = null
  spawnTimer = 0
  elapsed = 0
  levelupTimer = 0
  gameStarted.value = false
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'idle'
  gameStarted.value = true
  lastTs = 0
  play('start')
  loop()
}
function restart() {
  cancelAnimationFrame(raf)
  fullReset()
  start()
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
}

function castHook() {
  if (status.value !== 'idle') return
  unlock()
  hook.x = W / 2
  hook.y = WATER_TOP
  hook.active = true
  caughtFish = null
  status.value = 'casting'
  play('shoot')
  // 短暂抛竿动画后进入下沉
  setTimeout(() => {
    if (status.value === 'casting') status.value = 'sinking'
  }, 300)
}

function pickFishType() {
  const lv = LEVELS[level.value - 1]
  const adjusted = FISH_TYPES.map((f, i) => {
    // 稀有鱼（index >= 3）概率提升
    const boost = i >= 3 ? lv.rareBoost : 0
    return { ...f, prob: f.prob + boost }
  })
  const total = adjusted.reduce((s, f) => s + f.prob, 0)
  let r = Math.random() * total
  for (const f of adjusted) {
    r -= f.prob
    if (r <= 0) return f
  }
  return adjusted[0]
}

function spawnFish() {
  const type = pickFishType()
  const dir = Math.random() > 0.5 ? 1 : -1
  const lv = LEVELS[level.value - 1]
  fishes.push({
    type,
    x: dir > 0 ? -40 : W + 40,
    y: WATER_TOP + 40 + Math.random() * (H - WATER_TOP - 80),
    dir,
    speed: (0.6 + Math.random() * 0.8) * lv.fishSpeed,
  })
}

function loop(ts) {
  if (status.value === 'over' || status.value === 'won') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  // 计时
  elapsed += dt * 16.67
  if (elapsed >= 1000) {
    elapsed -= 1000
    timeLeft.value--
    if (timeLeft.value <= 0) {
      // 时间到，检查是否达标
      if (levelScore.value >= LEVELS[level.value - 1].target) {
        advanceLevel()
      } else {
        finish(false)
        return
      }
    }
  }

  // 过关动画
  if (status.value === 'levelup') {
    levelupTimer += dt
    if (levelupTimer > 90) {
      levelupTimer = 0
      status.value = 'idle'
      hook.active = false
      caughtFish = null
    }
    return
  }

  // 生成鱼
  const lv = LEVELS[level.value - 1]
  spawnTimer += dt
  if (spawnTimer >= lv.spawnRate && fishes.length < 12) {
    spawnTimer = 0
    spawnFish()
  }

  // 鱼移动
  for (let i = fishes.length - 1; i >= 0; i--) {
    const f = fishes[i]
    f.x += f.dir * f.speed * dt
    if (f.x < -60 || f.x > W + 60) {
      fishes.splice(i, 1)
    }
  }

  // 鱼钩逻辑
  if (status.value === 'casting') {
    // 抛竿中，鱼钩快速下降到水面
    hook.y += 6 * dt
    if (hook.y >= WATER_TOP + 10) {
      hook.y = WATER_TOP + 10
    }
  } else if (status.value === 'sinking') {
    // 下沉 + 左右控制
    hook.y += HOOK_SINK_SPEED * dt
    if (keys.left) hook.x -= 3 * dt
    if (keys.right) hook.x += 3 * dt
    hook.x = Math.max(15, Math.min(W - 15, hook.x))

    // 碰鱼检测
    for (let i = 0; i < fishes.length; i++) {
      const f = fishes[i]
      const dx = hook.x - f.x
      const dy = hook.y - f.y
      if (Math.abs(dx) < 22 && Math.abs(dy) < 22) {
        caughtFish = f
        fishes.splice(i, 1)
        status.value = 'reeling'
        play('pop')
        break
      }
    }

    // 钩到底部，自动收线（空钩）
    if (hook.y >= H - 20) {
      status.value = 'reeling'
      caughtFish = null
    }
  } else if (status.value === 'reeling') {
    // 收线，速度受重量影响
    const weight = caughtFish ? caughtFish.type.weight : 1
    const reelSpeed = HOOK_REEL_BASE / Math.max(1, weight * 0.6)
    hook.y -= reelSpeed * dt
    if (caughtFish) {
      caughtFish.x = hook.x
      caughtFish.y = hook.y + 18
    }
    if (hook.y <= WATER_TOP + 10) {
      // 钓起成功
      hook.y = WATER_TOP + 10
      if (caughtFish) {
        const gained = caughtFish.type.score
        score.value += gained
        levelScore.value += gained
        caughtInfo.value = `${caughtFish.type.emoji} ${caughtFish.type.name} +${gained}`
        if (gained > 0) play('coin')
        else play('hit')
      } else {
        caughtInfo.value = '空钩…'
        play('move')
      }
      caughtFish = null
      hook.active = false
      status.value = 'idle'

      // 检查是否达标过关
      if (levelScore.value >= LEVELS[level.value - 1].target) {
        advanceLevel()
      }
    }
  }
}

function advanceLevel() {
  if (level.value >= 3) {
    finish(true)
    return
  }
  level.value++
  levelScore.value = 0
  timeLeft.value = 60
  fishes = []
  status.value = 'levelup'
  levelupTimer = 0
  play('win')
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  // 天空
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_TOP)
  sky.addColorStop(0, '#1e3a5f')
  sky.addColorStop(1, '#2d5a87')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, WATER_TOP)

  // 水面
  ctx.fillStyle = '#0ea5e9'
  ctx.fillRect(0, WATER_TOP - 4, W, 8)
  ctx.save()
  ctx.globalAlpha = 0.4
  ctx.fillStyle = '#7dd3fc'
  for (let i = 0; i < 5; i++) {
    const wx = (i * 100 + (Date.now() / 50) % 100) % W
    ctx.fillRect(wx, WATER_TOP - 2, 30, 2)
  }
  ctx.restore()

  // 水下
  const water = ctx.createLinearGradient(0, WATER_TOP, 0, H)
  water.addColorStop(0, '#0c4a6e')
  water.addColorStop(1, '#082f49')
  ctx.fillStyle = water
  ctx.fillRect(0, WATER_TOP, W, H - WATER_TOP)

  // 水下气泡
  ctx.save()
  ctx.globalAlpha = 0.15
  ctx.fillStyle = '#7dd3fc'
  for (let i = 0; i < 8; i++) {
    const bx = (i * 67 + 30) % W
    const by = WATER_TOP + ((Date.now() / 30 + i * 80) % (H - WATER_TOP))
    ctx.beginPath()
    ctx.arc(bx, by, 2 + (i % 3), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // 小船 + 渔夫
  ctx.save()
  ctx.fillStyle = '#78350f'
  roundRect(W / 2 - 50, WATER_TOP - 22, 100, 18, 6)
  ctx.fill()
  ctx.fillStyle = '#92400e'
  roundRect(W / 2 - 45, WATER_TOP - 26, 90, 8, 3)
  ctx.fill()
  // 渔夫
  ctx.font = '22px serif'
  ctx.textAlign = 'center'
  ctx.fillText('🧑‍🦱', W / 2 - 15, WATER_TOP - 30)
  ctx.restore()

  // 鱼竿
  ctx.save()
  ctx.strokeStyle = '#a16207'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(W / 2 - 10, WATER_TOP - 32)
  ctx.lineTo(W / 2 + 30, WATER_TOP - 50)
  ctx.stroke()
  ctx.restore()

  // 鱼线
  if (hook.active) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(W / 2 + 30, WATER_TOP - 50)
    ctx.lineTo(hook.x, hook.y)
    ctx.stroke()
    ctx.restore()

    // 鱼钩
    ctx.save()
    ctx.strokeStyle = '#e5e7eb'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(hook.x, hook.y + 4, 6, Math.PI * 0.2, Math.PI * 1.3)
    ctx.stroke()
    ctx.restore()
  }

  // 鱼
  for (const f of fishes) {
    ctx.save()
    ctx.font = '26px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (f.dir < 0) {
      ctx.translate(f.x, f.y)
      ctx.scale(-1, 1)
      ctx.fillText(f.type.emoji, 0, 0)
    } else {
      ctx.fillText(f.type.emoji, f.x, f.y)
    }
    ctx.restore()
  }

  // 钓中的鱼（跟随鱼钩）
  if (caughtFish && status.value === 'reeling') {
    ctx.save()
    ctx.font = '26px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(caughtFish.type.emoji, caughtFish.x, caughtFish.y)
    ctx.restore()
  }

  // 顶部信息条
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.4)'
  ctx.fillRect(0, 0, W, 28)
  ctx.font = 'bold 13px monospace'
  ctx.fillStyle = '#22d3ee'
  ctx.textAlign = 'left'
  ctx.fillText(`第${level.value}/3关 目标${LEVELS[level.value - 1].target}`, 10, 19)
  ctx.fillStyle = timeLeft.value <= 10 ? '#f87171' : '#e5e7eb'
  ctx.textAlign = 'center'
  ctx.fillText(`⏱ ${timeLeft.value}s`, W / 2, 19)
  ctx.fillStyle = '#fbbf24'
  ctx.textAlign = 'right'
  ctx.fillText(`本关 ${levelScore.value}`, W - 10, 19)
  ctx.restore()

  // 钓起提示
  if (caughtInfo.value && status.value === 'idle') {
    ctx.save()
    ctx.font = 'bold 16px monospace'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fbbf24'
    ctx.fillText(caughtInfo.value, W / 2, WATER_TOP + 30)
    ctx.restore()
  }

  // 过关提示
  if (status.value === 'levelup') {
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.fillRect(0, H / 2 - 50, W, 100)
    ctx.font = 'bold 28px monospace'
    ctx.fillStyle = '#4ade80'
    ctx.textAlign = 'center'
    ctx.fillText(`第 ${level.value} 关！`, W / 2, H / 2 - 5)
    ctx.font = '14px monospace'
    ctx.fillStyle = '#e5e7eb'
    ctx.fillText(`目标 ${LEVELS[level.value - 1].target} 分`, W / 2, H / 2 + 25)
    ctx.restore()
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onPointer(e) {
  unlock()
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  if (status.value === 'sinking') {
    hook.x = Math.max(15, Math.min(W - 15, x))
  }
}

function onPointerDown(e) {
  unlock()
  if (status.value === 'idle') {
    castHook()
  } else {
    onPointer(e)
  }
}

function onKey(down, e) {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = down
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = down
}
const onKeyDown = (e) => {
  onKey(true, e)
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (status.value === 'idle') castHook()
    else if (status.value === 'over' || status.value === 'won' || status.value === 'idle') start()
  }
}
const onKeyUp = (e) => onKey(false, e)

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  draw()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="钓鱼"
    :ratio="480 / 560"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#0ea5e9"
    instructions="空格/点击抛钩 · 下沉中 ← → 或鼠标移动鱼钩 · 碰鱼自动收线"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">总分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip" :style="timeLeft <= 10 ? 'color:#f87171' : ''">时间 <b>{{ timeLeft }}s</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointermove="onPointer"
      @pointerdown="onPointerDown"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>60 秒内钓到目标分数过关，共 3 关。鱼越重收线越慢，稀有鱼分值高但出现概率低。</p>
        <h3>鱼种</h3>
        <ul>
          <li>🐟 小鱼 +10 · 🐠 中鱼 +25 · 🐡 大鱼 +50</li>
          <li>🦈 金鱼 +100（稀有）· 📦 宝箱 +200（稀有）</li>
          <li>👢 靴子 +0（垃圾，很重）</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>空格</kbd> / 点击 抛钩</li>
          <li><kbd>←</kbd><kbd>→</kbd> 或鼠标移动 控制鱼钩左右</li>
          <li>碰到鱼自动收线，收线速度受鱼重量影响</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle' && score === 0 && !gameStarted" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎣</div>
          <h2 class="gs-title">钓鱼</h2>
          <p class="gs-sub">Fishing · 3 关限时挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">时间到</h2>
          <p class="gs-score">总分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关胜利！</h2>
          <p class="gs-score">总分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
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
}
</style>
