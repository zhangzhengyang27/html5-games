<script setup>
/**
 * 弹球对战 — PixiJS 版 Pong（丰富版）
 * 单人（对战 AI）/ 双人本地对战切换、4 种随机道具（变大 / 多球 / 加速 / 减速）、
 * 球体拖尾、难度选择、得分闪光与音效。借鉴 GitHub 开源 Pong 实现经典玩法。
 * 套用 GameShell 外壳与 useGameAudio 音效。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'
import { Application, Graphics } from 'pixi.js'

const { muted, play, unlock } = useGameAudio()

const W = 600
const H = 400
const WIN_SCORE = 11
const PADDLE_W = 12
const PADDLE_H = 72
const AI_SPEEDS = { 简单: 3, 普通: 4.6, 困难: 6 }

const hostRef = ref(null)
const playerScore = ref(0)
const aiScore = ref(0)
const status = ref('idle') // idle | running | paused | over
const won = ref(false)
const mode = ref('ai') // ai | pvp
const difficulty = ref('普通')

let app = null
let bg = null
let g = null
let raf = null
let destroyed = false
let netOffset = 0
let scoreFlash = 0
let powerTimer = 0

let player = { x: 24, y: H / 2 - PADDLE_H / 2, enlarge: 0 }
let ai = { x: W - 24 - PADDLE_W, y: H / 2 - PADDLE_H / 2, enlarge: 0 }
let balls = []
let powerups = []
let keys = { p1up: false, p1down: false, p2up: false, p2down: false }

function ph(p) {
  return PADDLE_H * (p.enlarge > 0 ? 1.7 : 1)
}
function rand(a, b) {
  return a + Math.random() * (b - a)
}
function pick(arr) {
  return arr[(Math.random() * arr.length) | 0]
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}
function ballSpeed(b) {
  return Math.hypot(b.vx, b.vy)
}
function scaleBalls(factor) {
  for (const b of balls) {
    const sp = ballSpeed(b)
    if (sp === 0) continue
    const ns = clamp(sp * factor, 4, 13)
    const r = ns / sp
    b.vx *= r
    b.vy *= r
  }
}

function serve(towardLeft) {
  const sp = 5.5
  const ang = rand(-0.35, 0.35)
  balls.push({
    x: W / 2,
    y: H / 2,
    r: 8,
    vx: (towardLeft ? -1 : 1) * sp * Math.cos(ang),
    vy: sp * Math.sin(ang),
  })
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'idle') {
    playerScore.value = 0
    aiScore.value = 0
    won.value = false
    player = { x: 24, y: H / 2 - PADDLE_H / 2, enlarge: 0 }
    ai = { x: W - 24 - PADDLE_W, y: H / 2 - PADDLE_H / 2, enlarge: 0 }
    balls = []
    powerups = []
    scoreFlash = 0
    powerTimer = rand(240, 420)
    serve(Math.random() < 0.5)
  }
  status.value = 'running'
  play('start')
  loop()
}
function resume() {
  if (status.value === 'paused') {
    status.value = 'running'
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
  start()
}
function toggleMode() {
  cancelAnimationFrame(raf)
  mode.value = mode.value === 'ai' ? 'pvp' : 'ai'
  start()
}
function cycleDifficulty() {
  const order = ['简单', '普通', '困难']
  difficulty.value = order[(order.indexOf(difficulty.value) + 1) % order.length]
}

function finish(playerWon) {
  status.value = 'over'
  won.value = playerWon
  cancelAnimationFrame(raf)
  play(playerWon ? 'win' : 'gameover')
}

function loop() {
  if (status.value !== 'running') return
  update()
  draw()
  raf = requestAnimationFrame(loop)
}

function aiTargetBall() {
  let best = null
  for (const b of balls) {
    if (b.vx > 0 && (!best || b.x > best.x)) best = b
  }
  return best || balls[0] || null
}

function applyPowerup(type, side) {
  const p = side === 'left' ? player : ai
  if (type === 'enlarge') p.enlarge = 360
  else if (type === 'multiball') spawnMultiball()
  else if (type === 'fast') scaleBalls(1.35)
  else if (type === 'slow') scaleBalls(0.72)
  if (!muted.value) play('coin')
}
function spawnMultiball() {
  const src = balls[0] || { x: W / 2, y: H / 2 }
  for (const ang of [-0.4, 0.4, 0.8, -0.8]) {
    if (balls.length >= 6) break
    balls.push({ x: src.x, y: src.y, r: 8, vx: Math.sin(ang) * 6, vy: -Math.cos(ang) * 6 })
  }
}

function update() {
  const ph1 = ph(player)
  const ph2 = ph(ai)

  if (keys.p1up) player.y -= 7
  if (keys.p1down) player.y += 7
  if (mode.value === 'pvp') {
    if (keys.p2up) ai.y -= 7
    if (keys.p2down) ai.y += 7
  } else {
    const tgt = aiTargetBall()
    const t = tgt ? tgt.y - ph2 / 2 : H / 2 - ph2 / 2
    const d = t - ai.y
    const sp = AI_SPEEDS[difficulty.value]
    ai.y += clamp(d, -sp, sp)
  }
  player.y = clamp(player.y, 0, H - ph1)
  ai.y = clamp(ai.y, 0, H - ph2)
  if (player.enlarge > 0) player.enlarge--
  if (ai.enlarge > 0) ai.enlarge--

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]
    b.x += b.vx
    b.y += b.vy
    if (b.y - b.r < 0) {
      b.y = b.r
      b.vy = Math.abs(b.vy)
    } else if (b.y + b.r > H) {
      b.y = H - b.r
      b.vy = -Math.abs(b.vy)
    }

    if (
      b.vx < 0 &&
      b.x - b.r <= player.x + PADDLE_W &&
      b.x - b.r >= player.x - 2 &&
      b.y >= player.y &&
      b.y <= player.y + ph1
    ) {
      b.x = player.x + PADDLE_W + b.r
      const off = (b.y - (player.y + ph1 / 2)) / (ph1 / 2)
      const sp = Math.min(ballSpeed(b) + 0.35, 12)
      const ang = off * 0.9
      b.vx = sp * Math.cos(ang)
      b.vy = sp * Math.sin(ang)
      if (!muted.value) play('block')
    } else if (
      b.vx > 0 &&
      b.x + b.r >= ai.x &&
      b.x + b.r <= ai.x + PADDLE_W + 2 &&
      b.y >= ai.y &&
      b.y <= ai.y + ph2
    ) {
      b.x = ai.x - b.r
      const off = (b.y - (ai.y + ph2 / 2)) / (ph2 / 2)
      const sp = Math.min(ballSpeed(b) + 0.35, 12)
      const ang = off * 0.9
      b.vx = -sp * Math.cos(ang)
      b.vy = sp * Math.sin(ang)
      if (!muted.value) play('block')
    }

    if (b.x < -b.r) {
      aiScore.value++
      balls.splice(i, 1)
      if (aiScore.value >= WIN_SCORE) return finish(false)
      scoreFlash = 10
      if (balls.length === 0) serve(Math.random() < 0.5)
    } else if (b.x > W + b.r) {
      playerScore.value++
      balls.splice(i, 1)
      if (playerScore.value >= WIN_SCORE) return finish(true)
      scoreFlash = 10
      if (balls.length === 0) serve(Math.random() < 0.5)
    }
  }

  // 道具
  powerTimer--
  if (powerTimer <= 0 && powerups.length < 2) {
    powerups.push({
      x: W / 2 + rand(-60, 60),
      y: rand(90, H - 110),
      vy: 1.1,
      type: pick(['enlarge', 'multiball', 'fast', 'slow']),
    })
    powerTimer = rand(360, 720)
  }
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i]
    p.y += p.vy
    if (p.y > H + 12) {
      powerups.splice(i, 1)
      continue
    }
    let taken = false
    for (const b of balls) {
      if (b.x >= p.x - 11 && b.x <= p.x + 11 && b.y >= p.y - 11 && b.y <= p.y + 11) {
        applyPowerup(p.type, b.vx < 0 ? 'left' : 'right')
        powerups.splice(i, 1)
        taken = true
        break
      }
    }
    if (taken) continue
  }

  if (scoreFlash > 0) scoreFlash--
  netOffset = (netOffset + 0.4) % 22
}

function draw() {
  if (!g) return
  g.clear()

  for (let y = netOffset; y < H; y += 22) {
    g.rect(W / 2 - 1, y, 2, 12).fill({ color: 0xffffff, alpha: 0.18 })
  }

  const ph1 = ph(player)
  const ph2 = ph(ai)
  if (player.enlarge > 0)
    g.roundRect(player.x - 2, player.y - 2, PADDLE_W + 4, ph1 + 4, 7).stroke({
      width: 2,
      color: 0x6bcb77,
      alpha: 0.7,
    })
  g.roundRect(player.x, player.y, PADDLE_W, ph1, 6).fill({ color: 0x4d96ff })
  if (ai.enlarge > 0)
    g.roundRect(ai.x - 2, ai.y - 2, PADDLE_W + 4, ph2 + 4, 7).stroke({
      width: 2,
      color: 0x6bcb77,
      alpha: 0.7,
    })
  g.roundRect(ai.x, ai.y, PADDLE_W, ph2, 6).fill({ color: 0xff6b6b })

  for (const b of balls) {
    for (let k = 1; k <= 4; k++) {
      const tx = b.x - b.vx * k * 0.8
      const ty = b.y - b.vy * k * 0.8
      g.circle(tx, ty, b.r * (1 - k * 0.16)).fill({ color: 0xffffff, alpha: 0.12 * (5 - k) })
    }
    g.circle(b.x, b.y, b.r + 4).fill({ color: 0xffffff, alpha: 0.15 })
    g.circle(b.x, b.y, b.r).fill({ color: 0xffffff })
  }

  for (const p of powerups) {
    const col =
      p.type === 'enlarge'
        ? 0x6bcb77
        : p.type === 'multiball'
          ? 0x4d96ff
          : p.type === 'fast'
            ? 0xffd93d
            : 0xff6b6b
    g.circle(p.x, p.y, 9).fill({ color: col, alpha: 0.92 })
    g.circle(p.x, p.y, 9).stroke({ width: 2, color: 0xffffff, alpha: 0.6 })
    g.circle(p.x, p.y, 3).fill({ color: 0xffffff })
  }

  if (scoreFlash > 0) {
    g.rect(0, 0, W, H).fill({ color: 0xffffff, alpha: scoreFlash * 0.03 })
  }
}

function onPointer(e) {
  const rect = hostRef.value?.getBoundingClientRect()
  if (!rect) return
  const y = ((e.clientY - rect.top) / rect.height) * H
  player.y = clamp(y - PADDLE_H / 2, 0, H - ph(player))
}
function onKey(down, e) {
  if (e.key === 'ArrowUp') {
    if (mode.value === 'ai') keys.p1up = down
    else keys.p2up = down
  }
  if (e.key === 'ArrowDown') {
    if (mode.value === 'ai') keys.p1down = down
    else keys.p2down = down
  }
  if (!down) return
  if (mode.value === 'pvp') {
    if (e.key === 'w' || e.key === 'W') keys.p1up = true
    if (e.key === 's' || e.key === 'S') keys.p1down = true
  }
  if (e.key === 'm' || e.key === 'M') toggleMode()
  if (e.key === 'd' || e.key === 'D') cycleDifficulty()
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else togglePause()
  }
}
function onGlobalKey(e) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else togglePause()
  }
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

onMounted(async () => {
  if (!hostRef.value) return
  app = new Application()
  await app.init({ width: W, height: H, background: '#0b1020', antialias: true })
  if (destroyed) {
    app.destroy(true)
    app = null
    return
  }
  const canvas = app.canvas
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.display = 'block'
  hostRef.value.appendChild(canvas)

  bg = new Graphics()
  app.stage.addChild(bg)

  g = new Graphics()
  app.stage.addChild(g)
  draw()

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  destroyed = true
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('keydown', onGlobalKey)
  if (app) {
    app.destroy(true)
    app = null
  }
})
</script>

<template>
  <GameShell
    title="弹球对战"
    :ratio="1.5"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#4d96ff"
    instructions="鼠标 / ↑↓ 控左挡板 · W/S 控右挡板(双人) · M 切模式 · D 难度 · 空格 开始/暂停 · 球碰道具得增益"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent"
        >玩家 <b>{{ playerScore }}</b></span
      >
      <span class="gs-chip"
        >{{ mode === 'ai' ? 'AI' : '玩家2' }} <b>{{ aiScore }}</b></span
      >
      <span class="gs-chip"
        >模式 <b>{{ mode === 'ai' ? '单人' : '双人' }}</b></span
      >
      <span class="gs-chip"
        >难度 <b>{{ difficulty }}</b></span
      >
    </template>

    <div ref="hostRef" class="game-canvas" @pointermove="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>用挡板把球弹回，先得 11 分者胜。每次击球都会加速并带上旋角。</p>
        <h3>操作</h3>
        <ul>
          <li>单人：鼠标 / <kbd>↑</kbd><kbd>↓</kbd> 控制左挡板，右为 AI</li>
          <li>双人：<kbd>W</kbd><kbd>S</kbd> 控左，<kbd>↑</kbd><kbd>↓</kbd> 控右</li>
          <li><kbd>M</kbd> 切换模式 · <kbd>D</kbd> 切换难度 · <kbd>空格</kbd> 开始/暂停</li>
        </ul>
        <h3>道具</h3>
        <ul>
          <li>🟢 变大：接球方挡板变长</li>
          <li>🔵 多球：分裂出多个球</li>
          <li>🟡 加速 / 🔴 减速：全场球速变化</li>
        </ul>
        <h3>对手</h3>
        <p>AI 会追踪来球，球远离时回防中线；难度越高移动越快。</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏓</div>
          <h2 class="gs-title">弹球对战</h2>
          <p class="gs-sub">PixiJS 版 Pong · 先得 11 分</p>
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
          <h2 class="gs-title" :class="won ? 'gs-title--win' : 'gs-title--lose'">
            {{
              won
                ? mode === 'ai'
                  ? '你赢了！'
                  : '玩家1 获胜'
                : mode === 'ai'
                  ? 'AI 获胜'
                  : '玩家2 获胜'
            }}
          </h2>
          <p class="gs-score">{{ playerScore }} : {{ aiScore }}</p>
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
  cursor: none;
  /* 触屏拖动挡板时阻止页面滚动 */
  touch-action: none;
}
</style>
