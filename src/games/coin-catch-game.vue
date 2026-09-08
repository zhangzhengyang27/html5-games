<script setup>
/**
 * 接金币 — Coin Catch
 * 底部篮子左右移动，接住金币/钱袋/宝石得分，接到炸弹扣命，时钟加时。
 * 60 秒限时，下落速度递增，3 条命。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:coin-catch-game-best'
const W = 480
const H = 560
const BASKET_W = 90
const BASKET_H = 36
const BASKET_Y = H - 55

// 掉落物类型
const ITEM_TYPES = [
  { emoji: '🪙', name: '金币', score: 10, prob: 50, kind: 'coin' },
  { emoji: '💰', name: '钱袋', score: 50, prob: 15, kind: 'coin' },
  { emoji: '💎', name: '宝石', score: 100, prob: 8, kind: 'coin' },
  { emoji: '💣', name: '炸弹', score: 0, prob: 20, kind: 'bomb' },
  { emoji: '⏰', name: '时钟', score: 0, prob: 7, kind: 'clock' },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const timeLeft = ref(60)
const status = ref('idle') // idle | running | paused | over
const newRecord = ref(false)
const popupText = ref('')

let ctx = null
let raf = 0
let lastTs = 0
let items = [] // { type, x, y, speed, rot }
let basket = { x: W / 2 - BASKET_W / 2 }
let keys = { left: false, right: false }
let spawnTimer = 0
let spawnInterval = 60
let baseSpeed = 2.0
let elapsed = 0
let popupTimer = 0
let popupX = 0
let popupY = 0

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
  lives.value = 3
  timeLeft.value = 60
  newRecord.value = false
  popupText.value = ''
  items = []
  basket.x = W / 2 - BASKET_W / 2
  spawnTimer = 0
  spawnInterval = 60
  baseSpeed = 2.0
  elapsed = 0
  popupTimer = 0
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'idle') fullReset()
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
  fullReset()
  start()
}

function gameOver() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function pickItemType() {
  const total = ITEM_TYPES.reduce((s, t) => s + t.prob, 0)
  let r = Math.random() * total
  for (const t of ITEM_TYPES) {
    r -= t.prob
    if (r <= 0) return t
  }
  return ITEM_TYPES[0]
}

function spawnItem() {
  const type = pickItemType()
  items.push({
    type,
    x: 20 + Math.random() * (W - 60),
    y: -30,
    speed: baseSpeed + Math.random() * 1.0,
    rot: (Math.random() - 0.5) * 0.04,
  })
}

function showPopup(text, x, y) {
  popupText.value = text
  popupX = x
  popupY = y
  popupTimer = 40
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
  elapsed += dt * 16.67
  if (elapsed >= 1000) {
    elapsed -= 1000
    timeLeft.value--
    if (timeLeft.value <= 0) {
      gameOver()
      return
    }
  }

  // 难度递增
  baseSpeed = 2.0 + Math.min((60 - timeLeft.value) / 20, 2.5)
  spawnInterval = Math.max(30, 60 - Math.floor((60 - timeLeft.value) / 10) * 5)

  // 篮子移动
  if (keys.left) basket.x -= 6 * dt
  if (keys.right) basket.x += 6 * dt
  basket.x = Math.max(0, Math.min(W - BASKET_W, basket.x))

  // 生成物品
  spawnTimer += dt
  if (spawnTimer >= spawnInterval) {
    spawnTimer = 0
    spawnItem()
  }

  // 物品移动 + 碰撞
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    it.y += it.speed * dt

    // 篮子碰撞检测
    const basketLeft = basket.x
    const basketRight = basket.x + BASKET_W
    const basketTop = BASKET_Y
    if (
      it.y + 16 >= basketTop &&
      it.y - 16 <= basketTop + BASKET_H &&
      it.x >= basketLeft - 10 &&
      it.x <= basketRight + 10
    ) {
      // 接到了
      if (it.type.kind === 'coin') {
        score.value += it.type.score
        showPopup(`+${it.type.score}`, it.x, it.y)
        play('coin')
      } else if (it.type.kind === 'bomb') {
        lives.value--
        showPopup('💥 -1命', it.x, it.y)
        play('explode')
        if (lives.value <= 0) {
          items.splice(i, 1)
          gameOver()
          return
        }
      } else if (it.type.kind === 'clock') {
        timeLeft.value = Math.min(99, timeLeft.value + 5)
        showPopup('+5s', it.x, it.y)
        play('score')
      }
      items.splice(i, 1)
      continue
    }

    // 掉出屏幕
    if (it.y > H + 30) {
      items.splice(i, 1)
    }
  }

  if (popupTimer > 0) popupTimer -= dt
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)

  // 背景
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1a1400')
  bg.addColorStop(0.5, '#0f0c00')
  bg.addColorStop(1, '#080600')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 装饰星星
  ctx.save()
  ctx.fillStyle = 'rgba(234,179,8,0.15)'
  for (let i = 0; i < 20; i++) {
    const sx = (i * 73 + 17) % W
    const sy = (i * 41 + 9) % (H - 100)
    ctx.beginPath()
    ctx.arc(sx, sy, 1 + (i % 2), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // 掉落物
  for (const it of items) {
    ctx.save()
    ctx.font = '30px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 炸弹闪烁警告
    if (it.type.kind === 'bomb') {
      ctx.shadowColor = '#ef4444'
      ctx.shadowBlur = 10 + Math.sin(Date.now() / 100) * 6
    } else if (it.type.kind === 'coin') {
      ctx.shadowColor = '#eab308'
      ctx.shadowBlur = 8
    } else if (it.type.kind === 'clock') {
      ctx.shadowColor = '#22d3ee'
      ctx.shadowBlur = 8
    }
    ctx.fillText(it.type.emoji, it.x, it.y)
    ctx.restore()
  }

  // 篮子
  ctx.save()
  const bx = basket.x
  const by = BASKET_Y
  // 篮子主体
  ctx.fillStyle = '#92400e'
  roundRect(bx, by + 6, BASKET_W, BASKET_H - 6, 6)
  ctx.fill()
  // 篮子纹理
  ctx.strokeStyle = '#78350f'
  ctx.lineWidth = 1.5
  for (let i = 1; i < 4; i++) {
    ctx.beginPath()
    ctx.moveTo(bx + (BASKET_W / 4) * i, by + 8)
    ctx.lineTo(bx + (BASKET_W / 4) * i, by + BASKET_H - 4)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(bx + 4, by + BASKET_H / 2 + 3)
  ctx.lineTo(bx + BASKET_W - 4, by + BASKET_H / 2 + 3)
  ctx.stroke()
  // 篮子口（金色边）
  ctx.fillStyle = '#eab308'
  roundRect(bx - 3, by, BASKET_W + 6, 10, 4)
  ctx.fill()
  ctx.fillStyle = '#fbbf24'
  roundRect(bx - 1, by + 1, BASKET_W + 2, 4, 2)
  ctx.fill()
  ctx.restore()

  // 地面
  ctx.save()
  ctx.fillStyle = 'rgba(234,179,8,0.1)'
  ctx.fillRect(0, H - 12, W, 12)
  ctx.restore()

  // 弹出分数
  if (popupTimer > 0 && popupText.value) {
    ctx.save()
    ctx.font = 'bold 18px monospace'
    ctx.textAlign = 'center'
    ctx.globalAlpha = Math.min(1, popupTimer / 20)
    const offsetY = (40 - popupTimer) * 0.8
    if (popupText.value.includes('命')) {
      ctx.fillStyle = '#f87171'
    } else if (popupText.value.includes('s')) {
      ctx.fillStyle = '#22d3ee'
    } else {
      ctx.fillStyle = '#fbbf24'
    }
    ctx.fillText(popupText.value, popupX, popupY - offsetY)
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
  basket.x = Math.max(0, Math.min(W - BASKET_W, x - BASKET_W / 2))
}

function onKey(down, e) {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = down
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = down
}
const onKeyDown = (e) => {
  onKey(true, e)
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else togglePause()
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
    title="接金币"
    :ratio="480 / 560"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#eab308"
    instructions="← → 或鼠标/触摸移动篮子 · 接金币得分 · 躲开炸弹 · 时钟加时"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
      <span class="gs-chip" :style="timeLeft <= 10 ? 'color:#f87171' : ''">时间 <b>{{ timeLeft }}s</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointermove="onPointer"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>60 秒内用篮子接住尽可能多的金币。接到炸弹扣一条命，漏掉金币不扣分。时钟道具可增加 5 秒。</p>
        <h3>掉落物</h3>
        <ul>
          <li>🪙 金币 +10 分（常见）</li>
          <li>💰 钱袋 +50 分</li>
          <li>💎 宝石 +100 分（稀有）</li>
          <li>💣 炸弹 -1 命（躲开！）</li>
          <li>⏰ 时钟 +5 秒</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd> / <kbd>A</kbd><kbd>D</kbd> 移动篮子</li>
          <li>鼠标 / 手指拖动 移动篮子</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🪙</div>
          <h2 class="gs-title">接金币</h2>
          <p class="gs-sub">Coin Catch · 60 秒寻宝挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">游戏结束</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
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
}
</style>
