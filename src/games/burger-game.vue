<script setup>
/**
 * 汉堡叠叠乐 — Burger Stack
 * 食材从左右两侧横移，时机合适时点击/空格放下，按配方顺序堆叠。
 * 放错或漏接扣命，3 关配方递进，速度渐快。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:burger-game-best'
const W = 480
const H = 560
const BURGER_X = W / 2
const BURGER_W = 140
const LAYER_H = 30
const STACK_BOTTOM = H - 60

// 食材定义
const INGREDIENTS = {
  bottom: { name: '面包底', emoji: '', color: '#d97706', draw: 'bottom' },
  lettuce: { name: '生菜', emoji: '🥬', color: '#22c55e', draw: 'emoji' },
  tomato: { name: '番茄', emoji: '🍅', color: '#ef4444', draw: 'emoji' },
  cheese: { name: '芝士', emoji: '🧀', color: '#eab308', draw: 'emoji' },
  patty: { name: '肉饼', emoji: '🥩', color: '#7c2d12', draw: 'emoji' },
  top: { name: '面包顶', emoji: '', color: '#d97706', draw: 'top' },
}

const ING_KEYS = Object.keys(INGREDIENTS)

// 关卡配方
const LEVELS = [
  { recipe: ['bottom', 'patty', 'top'], speed: 2.0 },
  { recipe: ['bottom', 'lettuce', 'cheese', 'patty', 'top'], speed: 2.6 },
  { recipe: ['bottom', 'lettuce', 'tomato', 'cheese', 'patty', 'top'], speed: 3.2 },
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const level = ref(1)
const combo = ref(0)
const status = ref('idle') // idle | moving | dropping | levelup | over | won
const newRecord = ref(false)
const feedback = ref('')

let ctx = null
let raf = 0
let lastTs = 0
let stack = [] // 已堆叠的食材 key 列表
let current = null // { key, x, y, dir, speed, targetY }
let levelupTimer = 0
let feedbackTimer = 0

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
  level.value = 1
  combo.value = 0
  newRecord.value = false
  feedback.value = ''
  stack = []
  current = null
  levelupTimer = 0
  feedbackTimer = 0
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'moving'
  lastTs = 0
  play('start')
  spawnIngredient()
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

function spawnIngredient() {
  const recipe = LEVELS[level.value - 1].recipe
  const nextKey = recipe[stack.length]
  // 70% 概率出正确食材，30% 出干扰食材
  let key
  if (Math.random() < 0.7) {
    key = nextKey
  } else {
    // 从非正确食材中随机选
    const others = ING_KEYS.filter((k) => k !== nextKey)
    key = others[Math.floor(Math.random() * others.length)]
  }
  const dir = Math.random() > 0.5 ? 1 : -1
  const lv = LEVELS[level.value - 1]
  const speed = lv.speed * (1 + stack.length * 0.05)
  const stackTop = STACK_BOTTOM - stack.length * LAYER_H
  current = {
    key,
    x: dir > 0 ? -40 : W + 40,
    y: stackTop - LAYER_H - 20,
    dir,
    speed,
    targetY: stackTop - LAYER_H,
  }
  status.value = 'moving'
}

function dropIngredient() {
  if (status.value !== 'moving' || !current) return
  unlock()
  // 检查是否在汉堡正上方范围内
  const inRange = Math.abs(current.x - BURGER_X) < BURGER_W / 2 + 10
  const recipe = LEVELS[level.value - 1].recipe
  const nextKey = recipe[stack.length]
  const isCorrect = current.key === nextKey

  if (inRange && isCorrect) {
    // 正确放下
    status.value = 'dropping'
    play('pop')
  } else if (!isCorrect) {
    // 放错食材
    failBurger('放错食材！')
  } else {
    // 没在范围内
    failBurger('没接住！')
  }
}

function failBurger(msg) {
  lives.value--
  combo.value = 0
  feedback.value = msg
  feedbackTimer = 60
  play('error')
  // 重置当前汉堡（清空已堆叠）
  stack = []
  current = null
  if (lives.value <= 0) {
    finish(false)
    return
  }
  setTimeout(() => {
    if (status.value !== 'over' && status.value !== 'won') {
      spawnIngredient()
    }
  }, 500)
}

function completeLayer() {
  stack.push(current.key)
  const recipe = LEVELS[level.value - 1].recipe
  combo.value++
  const baseScore = 20
  const comboBonus = Math.min(combo.value, 10) * 2
  score.value += baseScore + comboBonus
  current = null
  play('score')

  if (stack.length >= recipe.length) {
    // 本关完成
    score.value += 50 * level.value
    if (level.value >= 3) {
      finish(true)
    } else {
      level.value++
      stack = []
      status.value = 'levelup'
      levelupTimer = 0
      play('win')
    }
  } else {
    spawnIngredient()
  }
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
  if (feedbackTimer > 0) feedbackTimer -= dt

  if (status.value === 'levelup') {
    levelupTimer += dt
    if (levelupTimer > 90) {
      levelupTimer = 0
      spawnIngredient()
    }
    return
  }

  if (status.value === 'moving' && current) {
    current.x += current.dir * current.speed * dt
    // 漏接检测
    if ((current.dir > 0 && current.x > W + 50) || (current.dir < 0 && current.x < -50)) {
      const recipe = LEVELS[level.value - 1].recipe
      const nextKey = recipe[stack.length]
      if (current.key === nextKey) {
        // 漏掉了正确食材
        failBurger('漏掉食材！')
      } else {
        // 干扰食材安全通过，继续下一个
        current = null
        setTimeout(() => {
          if (status.value !== 'over' && status.value !== 'won') {
            spawnIngredient()
          }
        }, 300)
      }
    }
  } else if (status.value === 'dropping' && current) {
    current.y += 8 * dt
    if (current.y >= current.targetY) {
      current.y = current.targetY
      completeLayer()
    }
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1a0f00')
  bg.addColorStop(1, '#0d0700')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 配方提示（顶部）
  const recipe = LEVELS[level.value - 1].recipe
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.4)'
  ctx.fillRect(0, 0, W, 36)
  ctx.font = 'bold 12px monospace'
  ctx.fillStyle = '#f97316'
  ctx.textAlign = 'left'
  ctx.fillText(`第${level.value}/3关 配方:`, 10, 23)
  let rx = 90
  for (let i = 0; i < recipe.length; i++) {
    const ing = INGREDIENTS[recipe[i]]
    const done = i < stack.length
    ctx.globalAlpha = done ? 0.4 : 1
    if (ing.draw === 'emoji') {
      ctx.font = '18px serif'
      ctx.fillText(ing.emoji, rx, 26)
      rx += 24
    } else {
      ctx.font = 'bold 11px monospace'
      ctx.fillStyle = done ? '#666' : '#d97706'
      ctx.fillText(ing.draw === 'bottom' ? '底' : '顶', rx + 4, 23)
      rx += 22
    }
    ctx.globalAlpha = 1
  }
  ctx.restore()

  // 目标区域指示（虚线框）
  ctx.save()
  ctx.strokeStyle = 'rgba(249,115,22,0.3)'
  ctx.setLineDash([6, 4])
  ctx.lineWidth = 2
  const stackTop = STACK_BOTTOM - stack.length * LAYER_H
  ctx.strokeRect(BURGER_X - BURGER_W / 2, stackTop - LAYER_H - 10, BURGER_W, LAYER_H + 10)
  ctx.restore()

  // 绘制已堆叠的汉堡
  for (let i = 0; i < stack.length; i++) {
    const key = stack[i]
    const y = STACK_BOTTOM - (i + 1) * LAYER_H
    drawIngredient(key, BURGER_X, y, true)
  }

  // 盘子
  ctx.save()
  ctx.fillStyle = '#4b5563'
  roundRect(BURGER_X - BURGER_W / 2 - 10, STACK_BOTTOM - 2, BURGER_W + 20, 10, 5)
  ctx.fill()
  ctx.fillStyle = '#6b7280'
  roundRect(BURGER_X - BURGER_W / 2 - 6, STACK_BOTTOM - 4, BURGER_W + 12, 6, 3)
  ctx.fill()
  ctx.restore()

  // 当前移动/下落的食材
  if (current) {
    drawIngredient(current.key, current.x, current.y, false)
  }

  // 反馈文字
  if (feedbackTimer > 0 && feedback.value) {
    ctx.save()
    ctx.font = 'bold 20px monospace'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f87171'
    ctx.globalAlpha = Math.min(1, feedbackTimer / 30)
    ctx.fillText(feedback.value, W / 2, H / 2 - 40)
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
    ctx.fillText(`${LEVELS[level.value - 1].recipe.length} 层汉堡`, W / 2, H / 2 + 25)
    ctx.restore()
  }
}

function drawIngredient(key, x, y, onStack) {
  const ing = INGREDIENTS[key]
  ctx.save()
  if (ing.draw === 'bottom') {
    // 面包底：扁圆
    ctx.fillStyle = ing.color
    roundRect(x - BURGER_W / 2 + 5, y + 5, BURGER_W - 10, LAYER_H - 8, 8)
    ctx.fill()
    ctx.fillStyle = '#fbbf24'
    ctx.globalAlpha = 0.3
    roundRect(x - BURGER_W / 2 + 10, y + 8, BURGER_W - 20, 6, 3)
    ctx.fill()
  } else if (ing.draw === 'top') {
    // 面包顶：半圆顶
    ctx.fillStyle = ing.color
    ctx.beginPath()
    ctx.moveTo(x - BURGER_W / 2 + 5, y + LAYER_H - 5)
    ctx.quadraticCurveTo(x - BURGER_W / 2 + 5, y - 5, x, y - 5)
    ctx.quadraticCurveTo(x + BURGER_W / 2 - 5, y - 5, x + BURGER_W / 2 - 5, y + LAYER_H - 5)
    ctx.closePath()
    ctx.fill()
    // 芝麻
    ctx.fillStyle = '#fef3c7'
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath()
      ctx.ellipse(x + i * 18, y + 4, 3, 2, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    // emoji 食材
    if (onStack) {
      // 堆叠时画一层底色 + emoji
      ctx.fillStyle = ing.color + '40'
      roundRect(x - BURGER_W / 2 + 8, y + 4, BURGER_W - 16, LAYER_H - 8, 6)
      ctx.fill()
    }
    ctx.font = onStack ? '22px serif' : '28px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(ing.emoji, x, y + LAYER_H / 2)
  }
  ctx.restore()
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function onPointerDown() {
  unlock()
  if (status.value === 'moving') dropIngredient()
}

function onKeyDown(e) {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else if (status.value === 'moving') dropIngredient()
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
    title="汉堡叠叠乐"
    :ratio="480 / 560"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#f97316"
    instructions="食材横移到汉堡上方时，空格/点击放下 · 按配方顺序堆叠 · 放错或漏接扣命"
    @restart="restart"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">关卡 <b>{{ level }}/3</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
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
        <p>食材从左右两侧横移，在经过汉堡正上方时按空格或点击放下。必须按配方顺序堆叠，放错食材或漏掉正确食材扣一条命。</p>
        <h3>配方顺序</h3>
        <ul>
          <li>面包底 → 生菜 → 番茄 → 芝士 → 肉饼 → 面包顶</li>
          <li>第 1 关 3 层，第 2 关 5 层，第 3 关 6 层</li>
          <li>干扰食材会混入，不要放错！</li>
        </ul>
        <h3>计分</h3>
        <ul>
          <li>每层 +20 分，连击每层额外 +2 分（上限 +20）</li>
          <li>完成整关奖励 50 × 关卡数</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li><kbd>空格</kbd> / 点击 放下食材</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🍔</div>
          <h2 class="gs-title">汉堡叠叠乐</h2>
          <p class="gs-sub">Burger Stack · 3 关配方挑战</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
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
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">通关胜利！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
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
