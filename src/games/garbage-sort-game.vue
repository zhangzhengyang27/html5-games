<script setup>
/**
 * 垃圾分类 — Garbage Sort
 * 屏幕中央出现垃圾（emoji），点击对应分类垃圾桶。
 * 分对 +10，分错 -5 并显示正确答案。60 秒限时，单件限时渐短。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:garbage-sort-game-best'
const W = 480
const H = 540

// 4 个分类
const BINS = [
  { id: 'recyclable', name: '可回收', color: '#3b82f6', emoji: '♻️' },
  { id: 'hazardous', name: '有害', color: '#ef4444', emoji: '☣️' },
  { id: 'kitchen', name: '厨余', color: '#22c55e', emoji: '🍂' },
  { id: 'other', name: '其他', color: '#6b7280', emoji: '🗑️' },
]

// 垃圾库：emoji, 名称, 正确分类
const TRASH_ITEMS = [
  { emoji: '🍎', name: '苹果核', cat: 'kitchen' },
  { emoji: '🐟', name: '鱼骨', cat: 'kitchen' },
  { emoji: '🍌', name: '香蕉皮', cat: 'kitchen' },
  { emoji: '🥚', name: '蛋壳', cat: 'kitchen' },
  { emoji: '🍵', name: '茶叶渣', cat: 'kitchen' },
  { emoji: '🥬', name: '菜叶', cat: 'kitchen' },
  { emoji: '☕', name: '咖啡渣', cat: 'kitchen' },
  { emoji: '🍼', name: '塑料瓶', cat: 'recyclable' },
  { emoji: '📰', name: '报纸', cat: 'recyclable' },
  { emoji: '🥫', name: '易拉罐', cat: 'recyclable' },
  { emoji: '👕', name: '旧衣服', cat: 'recyclable' },
  { emoji: '📦', name: '纸箱', cat: 'recyclable' },
  { emoji: '🪟', name: '玻璃瓶', cat: 'recyclable' },
  { emoji: '🔋', name: '电池', cat: 'hazardous' },
  { emoji: '💡', name: '灯管', cat: 'hazardous' },
  { emoji: '💊', name: '过期药品', cat: 'hazardous' },
  { emoji: '🌡️', name: '温度计', cat: 'hazardous' },
  { emoji: '🎨', name: '油漆桶', cat: 'hazardous' },
  { emoji: '🚬', name: '烟头', cat: 'other' },
  { emoji: '🧻', name: '卫生纸', cat: 'other' },
  { emoji: '🍽️', name: '一次性餐具', cat: 'other' },
  { emoji: '🦷', name: '牙刷', cat: 'other' },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const combo = ref(0)
const timeLeft = ref(60)
const status = ref('idle') // idle | running | feedback | over
const newRecord = ref(false)
const feedbackText = ref('')
const feedbackCorrect = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let currentItem = null
let itemTimeLimit = 5000 // ms
let itemTimeLeft = 5000
let elapsed = 0
let feedbackTimer = 0
let sortedCount = 0
let binRects = []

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
  combo.value = 0
  timeLeft.value = 60
  newRecord.value = false
  feedbackText.value = ''
  feedbackCorrect.value = false
  currentItem = null
  itemTimeLimit = 5000
  itemTimeLeft = 5000
  elapsed = 0
  feedbackTimer = 0
  sortedCount = 0
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'idle') fullReset()
  status.value = 'running'
  lastTs = 0
  play('start')
  nextItem()
  loop()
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

function nextItem() {
  // 不连续出同一个
  let item
  do {
    item = TRASH_ITEMS[Math.floor(Math.random() * TRASH_ITEMS.length)]
  } while (currentItem && item.name === currentItem.name && TRASH_ITEMS.length > 1)
  currentItem = item
  // 单件限时随进度缩短：5s → 最低 2s
  itemTimeLimit = Math.max(2000, 5000 - sortedCount * 80)
  itemTimeLeft = itemTimeLimit
  status.value = 'running'
}

function sortTo(binId) {
  if (status.value !== 'running' || !currentItem) return
  unlock()
  const correct = currentItem.cat === binId
  const binName = BINS.find((b) => b.id === currentItem.cat).name

  if (correct) {
    score.value += 10
    combo.value++
    sortedCount++
    feedbackText.value = `✓ 正确！${currentItem.name} → ${binName}`
    feedbackCorrect.value = true
    play('score')
  } else {
    score.value = Math.max(0, score.value - 5)
    combo.value = 0
    sortedCount++
    feedbackText.value = `✗ 错误！${currentItem.name} 应放入「${binName}」`
    feedbackCorrect.value = false
    play('error')
  }
  status.value = 'feedback'
  feedbackTimer = 0
}

function timeoutItem() {
  score.value = Math.max(0, score.value - 5)
  combo.value = 0
  sortedCount++
  const binName = BINS.find((b) => b.id === currentItem.cat).name
  feedbackText.value = `⏱ 超时！${currentItem.name} 应放入「${binName}」`
  feedbackCorrect.value = false
  status.value = 'feedback'
  feedbackTimer = 0
  play('hit')
}

function loop(ts) {
  if (status.value === 'over') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  const deltaMs = dt * 16.67

  // 总计时
  elapsed += deltaMs
  if (elapsed >= 1000) {
    elapsed -= 1000
    timeLeft.value--
    if (timeLeft.value <= 0) {
      gameOver()
      return
    }
  }

  if (status.value === 'running') {
    itemTimeLeft -= deltaMs
    if (itemTimeLeft <= 0) {
      timeoutItem()
    }
  } else if (status.value === 'feedback') {
    feedbackTimer += dt
    if (feedbackTimer > 70) {
      feedbackTimer = 0
      nextItem()
    }
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a1204')
  bg.addColorStop(1, '#050802')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 顶部信息条
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.4)'
  ctx.fillRect(0, 0, W, 32)
  ctx.font = 'bold 13px monospace'
  ctx.fillStyle = '#84cc16'
  ctx.textAlign = 'left'
  ctx.fillText(`得分 ${score.value}`, 10, 21)
  ctx.fillStyle = timeLeft.value <= 10 ? '#f87171' : '#e5e7eb'
  ctx.textAlign = 'center'
  ctx.fillText(`⏱ ${timeLeft.value}s`, W / 2, 21)
  ctx.fillStyle = '#fbbf24'
  ctx.textAlign = 'right'
  ctx.fillText(`连击 x${combo.value}`, W - 10, 21)
  ctx.restore()

  // 中央垃圾展示区
  const centerY = 180
  ctx.save()
  ctx.fillStyle = 'rgba(132,204,22,0.06)'
  roundRect(40, centerY - 80, W - 80, 160, 16)
  ctx.fill()
  ctx.strokeStyle = 'rgba(132,204,22,0.2)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  if (currentItem) {
    // 垃圾 emoji
    ctx.font = '72px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(currentItem.emoji, W / 2, centerY - 15)
    // 名称
    ctx.font = 'bold 20px monospace'
    ctx.fillStyle = '#e5e7eb'
    ctx.fillText(currentItem.name, W / 2, centerY + 45)
  }
  ctx.restore()

  // 单件限时条
  if (status.value === 'running' && currentItem) {
    const pct = itemTimeLeft / itemTimeLimit
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    roundRect(60, centerY + 75, W - 120, 8, 4)
    ctx.fill()
    ctx.fillStyle = pct > 0.3 ? '#84cc16' : '#f87171'
    roundRect(60, centerY + 75, (W - 120) * pct, 8, 4)
    ctx.fill()
    ctx.restore()
  }

  // 反馈文字
  if (status.value === 'feedback' && feedbackText.value) {
    ctx.save()
    ctx.font = 'bold 16px monospace'
    ctx.textAlign = 'center'
    ctx.fillStyle = feedbackCorrect.value ? '#4ade80' : '#f87171'
    ctx.fillText(feedbackText.value, W / 2, centerY + 110)
    ctx.restore()
  }

  // 4 个垃圾桶
  const binY = H - 130
  const binW = (W - 60) / 4
  const binH = 110
  binRects = []
  for (let i = 0; i < 4; i++) {
    const bx = 20 + i * (binW + 6.67)
    binRects.push({ x: bx, y: binY, w: binW, h: binH })
    const bin = BINS[i]
    ctx.save()
    // 桶身
    ctx.fillStyle = bin.color + '30'
    roundRect(bx, binY + 10, binW, binH - 10, 8)
    ctx.fill()
    ctx.strokeStyle = bin.color
    ctx.lineWidth = 2
    ctx.stroke()
    // 桶盖
    ctx.fillStyle = bin.color
    roundRect(bx - 3, binY, binW + 6, 14, 4)
    ctx.fill()
    // emoji
    ctx.font = '26px serif'
    ctx.textAlign = 'center'
    ctx.fillText(bin.emoji, bx + binW / 2, binY + 48)
    // 名称
    ctx.font = 'bold 13px monospace'
    ctx.fillStyle = bin.color
    ctx.fillText(bin.name, bx + binW / 2, binY + 80)
    // 快捷键数字
    ctx.font = '11px monospace'
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.fillText(`${i + 1}`, bx + binW / 2, binY + 98)
    ctx.restore()
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running') return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  for (let i = 0; i < binRects.length; i++) {
    const b = binRects[i]
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      sortTo(BINS[i].id)
      return
    }
  }
}

function onKeyDown(e) {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    return
  }
  if (status.value !== 'running') return
  const num = parseInt(e.key, 10)
  if (num >= 1 && num <= 4) {
    sortTo(BINS[num - 1].id)
  }
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  draw()
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="垃圾分类"
    :ratio="480 / 540"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#84cc16"
    instructions="点击垃圾桶或按 1-4 键分类 · 分对 +10 分错 -5 · 60 秒限时"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip" :style="timeLeft <= 10 ? 'color:#f87171' : ''">时间 <b>{{ timeLeft }}s</b></span>
      <span v-if="combo >= 2" class="gs-chip">连击 <b>x{{ combo }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointerDown"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>60 秒内尽可能多地正确分类垃圾。每件垃圾有独立限时，随进度逐渐缩短。分对 +10 分，分错或超时 -5 分。</p>
        <h3>四分类</h3>
        <ul>
          <li><span style="color:#3b82f6">●</span> 可回收：塑料瓶、报纸、易拉罐、旧衣服、纸箱、玻璃瓶</li>
          <li><span style="color:#ef4444">●</span> 有害：电池、灯管、过期药品、温度计、油漆桶</li>
          <li><span style="color:#22c55e">●</span> 厨余：苹果核、鱼骨、香蕉皮、蛋壳、茶叶渣、菜叶</li>
          <li><span style="color:#6b7280">●</span> 其他：烟头、卫生纸、一次性餐具、牙刷</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>点击对应垃圾桶</li>
          <li>或按 <kbd>1</kbd>-<kbd>4</kbd> 数字键</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">♻️</div>
          <h2 class="gs-title">垃圾分类</h2>
          <p class="gs-sub">Garbage Sort · 22 种垃圾挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">时间到</h2>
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
