<template>
  <GameShell
    title="飞机大战"
    :ratio="1.571"
    :show-restart="status !== 'idle'"
    accent="#38bdf8"
    instructions="方向键或手指拖动移动 · Z/C 旋转朝向 · 自动开火"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >分数 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip"
        >火力 <b>{{ fireLevel }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown.prevent="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>操作</h3>
        <ul>
          <li><kbd>←↑↓→</kbd> 移动战机（触屏可按住拖动）</li>
          <li><kbd>Z</kbd>/<kbd>C</kbd> 旋转朝向（改变射击方向）</li>
        </ul>
        <h3>道具</h3>
        <ul>
          <li><b class="k k--level">L</b> 火力升级</li>
          <li><b class="k k--speed">S</b> 射速提升</li>
          <li><b class="k k--god">G</b> 短暂无敌</li>
          <li><b class="k k--bomb">B</b> 全屏清弹</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">✈️</div>
          <h2 class="gs-title">飞机大战</h2>
          <p class="gs-sub">纵版射击 · 拾取道具 · 连成火力</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">已坠机</h2>
          <p class="gs-score">
            得分 <b>{{ score }}</b>
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best} 分` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useAnimationLoop } from '@/composables/useAnimationLoop'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:plane-shooter-game-best'
const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const fireLevel = ref(1)
const status = ref('idle') // idle | running | over
const newRecord = ref(false)

let ctx = null
let lastTime = 0
let spawnTimer = 0
let bulletTimer = 0
const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const keys = {
  ArrowLeft: false,
  ArrowRight: false,
  ArrowUp: false,
  ArrowDown: false,
  KeyZ: false,
  KeyC: false,
}
const stars = Array.from({ length: 90 }, () => ({
  x: Math.random() * 880,
  y: Math.random() * 560,
  size: Math.random() * 2.2 + 0.6,
  speed: Math.random() * 1.8 + 0.7,
}))
const player = {
  x: 440,
  y: 470,
  angle: -Math.PI / 2,
  speed: 4.8,
  radius: 16,
  fireInterval: 180,
  godUntil: 0,
}
let bullets = []
let enemies = []
let explosions = []
let powerups = []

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

function resetGame() {
  score.value = 0
  lives.value = 3
  fireLevel.value = 1
  newRecord.value = false
  player.x = 440
  player.y = 470
  player.angle = -Math.PI / 2
  player.speed = 4.8
  player.fireInterval = 180
  player.godUntil = 0
  bullets = []
  enemies = []
  explosions = []
  powerups = []
  spawnTimer = 0
  bulletTimer = 0
}

function start() {
  unlock()
  resetGame()
  status.value = 'running'
  play('start')
}

function endGame() {
  status.value = 'over'
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play('gameover')
}

function spawnEnemy(canvas) {
  enemies.push({
    x: 60 + Math.random() * (canvas.width - 120),
    y: -40,
    angle: Math.PI / 2,
    speed: 1.4 + Math.random() * 1.8,
    health: 1 + Math.random() * 2,
    wave: Math.random() * Math.PI * 2,
    radius: 15,
  })
}
function shoot() {
  const spread = 0.18
  const shots = fireLevel.value
  const center = (shots - 1) / 2
  for (let i = 0; i < shots; i++) {
    const angle = player.angle + (i - center) * spread
    bullets.push({
      x: player.x + Math.cos(angle) * 24,
      y: player.y + Math.sin(angle) * 24,
      vx: Math.cos(angle) * 8,
      vy: Math.sin(angle) * 8,
      radius: 4,
    })
  }
}
function spawnExplosion(x, y, color = '#fb7185') {
  for (let i = 0; i < 22; i++) {
    const angle = Math.random() * Math.PI * 2
    const speed = Math.random() * 2.8 + 1.2
    explosions.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 28 + Math.random() * 22,
      color,
    })
  }
}
function spawnPowerup(x, y) {
  const types = ['level', 'speed', 'god', 'bomb']
  powerups.push({
    x,
    y,
    vy: 1.6,
    type: types[Math.floor(Math.random() * types.length)],
    radius: 12,
  })
}
function usePowerup(type) {
  if (type === 'level') fireLevel.value = Math.min(6, fireLevel.value + 1)
  else if (type === 'speed') player.fireInterval = Math.max(60, player.fireInterval - 18)
  else if (type === 'god') player.godUntil = performance.now() + 7000
  else if (type === 'bomb') {
    enemies.forEach((e) => spawnExplosion(e.x, e.y, '#facc15'))
    score.value += enemies.length * 10
    enemies = []
  }
  play('coin')
}

function updatePlayer(canvas, delta) {
  const factor = delta / 16.67
  if (keys.ArrowLeft) player.x -= player.speed * factor
  if (keys.ArrowRight) player.x += player.speed * factor
  if (keys.ArrowUp) player.y -= player.speed * factor
  if (keys.ArrowDown) player.y += player.speed * factor
  if (keys.KeyZ) player.angle -= 0.05 * factor
  if (keys.KeyC) player.angle += 0.05 * factor
  player.x = Math.max(28, Math.min(canvas.width - 28, player.x))
  player.y = Math.max(36, Math.min(canvas.height - 36, player.y))
  bulletTimer += delta
  if (bulletTimer >= player.fireInterval) {
    bulletTimer = 0
    shoot()
  }
}
function updateEntities(canvas, delta) {
  const factor = delta / 16.67
  spawnTimer += delta
  if (spawnTimer >= 560) {
    spawnTimer = 0
    spawnEnemy(canvas)
  }
  bullets.forEach((b) => {
    b.x += b.vx * factor
    b.y += b.vy * factor
  })
  bullets = bullets.filter(
    (b) => b.x > -30 && b.x < canvas.width + 30 && b.y > -30 && b.y < canvas.height + 30
  )
  enemies.forEach((e) => {
    e.wave += 0.04 * factor
    e.x += Math.sin(e.wave) * 1.6 * factor
    e.y += e.speed * factor
  })
  enemies = enemies.filter((e) => e.y < canvas.height + 60)
  powerups.forEach((p) => (p.y += p.vy * factor))
  powerups = powerups.filter((p) => p.y < canvas.height + 30)
  explosions.forEach((p) => {
    p.x += p.vx * factor
    p.y += p.vy * factor
    p.life -= factor
  })
  explosions = explosions.filter((p) => p.life > 0)
}
function hitCircle(a, b, extra = 0) {
  return Math.hypot(a.x - b.x, a.y - b.y) < (a.radius ?? 0) + (b.radius ?? 0) + extra
}
function handleCollisions(now) {
  bullets = bullets.filter((bullet) => {
    const target = enemies.find((e) => hitCircle(bullet, e))
    if (!target) return true
    target.health -= 1
    if (target.health <= 0) {
      spawnExplosion(target.x, target.y)
      score.value += 10
      play('explode')
      if (Math.random() < 0.2) spawnPowerup(target.x, target.y)
      enemies = enemies.filter((e) => e !== target)
    }
    return false
  })
  powerups = powerups.filter((item) => {
    if (!hitCircle(item, player, 8)) return true
    usePowerup(item.type)
    return false
  })
  if (now < player.godUntil) return
  const crash = enemies.find((e) => hitCircle(e, player, 8))
  if (crash) {
    lives.value -= 1
    spawnExplosion(player.x, player.y, '#60a5fa')
    play('hit')
    enemies = enemies.filter((e) => e !== crash)
    player.godUntil = now + 1800
    if (lives.value <= 0) endGame()
  }
}

function drawShip(ship, color, isPlayer = false) {
  ctx.save()
  ctx.translate(ship.x, ship.y)
  ctx.rotate(ship.angle)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(22, 0)
  ctx.lineTo(-16, 12)
  ctx.lineTo(-8, 0)
  ctx.lineTo(-16, -12)
  ctx.closePath()
  ctx.fill()
  if (isPlayer && performance.now() < player.godUntil) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, 24, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}
function drawScene(canvas, factor) {
  const f = factor || 1
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height)
  bg.addColorStop(0, '#020617')
  bg.addColorStop(1, '#0f172a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  stars.forEach((s) => {
    s.y += s.speed * f
    if (s.y > canvas.height) {
      s.y = -s.size
      s.x = Math.random() * canvas.width
    }
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(s.x, s.y, s.size, s.size * 3)
  })
  bullets.forEach((b) => {
    ctx.fillStyle = '#fde047'
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2)
    ctx.fill()
  })
  enemies.forEach((e) => drawShip(e, '#fb7185'))
  drawShip(player, '#38bdf8', true)
  powerups.forEach((item) => {
    const colorMap = { level: '#f97316', speed: '#22c55e', god: '#a855f7', bomb: '#facc15' }
    ctx.fillStyle = colorMap[item.type]
    ctx.beginPath()
    ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(item.type[0].toUpperCase(), item.x, item.y)
  })
  explosions.forEach((p) => {
    ctx.fillStyle = p.color
    ctx.globalAlpha = p.life / 40
    ctx.beginPath()
    ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  })
}
function render(time) {
  const canvas = canvasRef.value
  if (!canvas || !ctx) return
  let factor = 1
  if (status.value === 'running') {
    if (!lastTime) lastTime = time
    const delta = Math.min(time - lastTime, 100)
    lastTime = time
    factor = delta / 16.67
    updatePlayer(canvas, delta)
    updateEntities(canvas, delta)
    handleCollisions(time)
  } else {
    lastTime = 0
  }
  drawScene(canvas, factor)
}

const onKeyDown = (e) => {
  if (e.code === 'Space') {
    e.preventDefault()
    if (status.value !== 'running') start()
    return
  }
  if (e.code in keys) {
    e.preventDefault()
    keys[e.code] = true
  }
}
const onKeyUp = (e) => {
  if (e.code in keys) keys[e.code] = false
}

// ─── 触屏 / 指针：按住拖动战机（拖动点上移，避免手指遮挡机身） ───
let pointerDragging = false

function movePlayerTo(e) {
  const canvas = canvasRef.value
  if (!canvas || status.value !== 'running') return
  const rect = canvas.getBoundingClientRect()
  const x = ((e.clientX - rect.left) / rect.width) * 880
  const y = ((e.clientY - rect.top) / rect.height) * 520
  player.x = Math.max(28, Math.min(880 - 28, x))
  player.y = Math.max(36, Math.min(520 - 36, y - 48))
}

function onPointerDown(e) {
  unlock()
  pointerDragging = true
  e.target.setPointerCapture?.(e.pointerId)
  movePlayerTo(e)
}

function onPointerMove(e) {
  if (pointerDragging) movePlayerTo(e)
}

function onPointerUp() {
  pointerDragging = false
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = 880 * dpr
  canvas.height = 560 * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  resetGame()
  registerTargetEvent(window, 'keydown', onKeyDown)
  registerTargetEvent(window, 'keyup', onKeyUp)
  startLoop(render)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  /* 触屏拖动战机时阻止页面滚动 */
  touch-action: none;
}
.k {
  display: inline-block;
  width: 18px;
  height: 18px;
  line-height: 18px;
  border-radius: 5px;
  text-align: center;
  font-size: 11px;
  color: #0f172a;
}
.k--level {
  background: #f97316;
}
.k--speed {
  background: #22c55e;
}
.k--god {
  background: #a855f7;
}
.k--bomb {
  background: #facc15;
}
</style>
