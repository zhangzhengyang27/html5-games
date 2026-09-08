<script setup>
/**
 * 引力弹弓 — 太空引力物理益智
 * 拖拽发射探测器、天体引力弯曲轨迹、预测弹道、5 关递进难度。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:gravity-orbit-game-best'
const W = 520
const H = 400
const G = 500
const MAX_POWER = 7
const SUBSTEPS = 4
const TRAIL_LEN = 80
const PRED_STEPS = 160

const canvasRef = ref(null)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const level = ref(1)
const launches = ref(0)
const totalLaunches = ref(0)

let ctx = null
let raf = 0
let lastTs = 0

let bodies = []
let launchPos = { x: 0, y: 0 }
let target = { x: 0, y: 0, r: 18 }
let probe = null
let trail = []
let dragging = false
let dragPos = { x: 0, y: 0 }
let predPath = []
let time = 0

const LEVELS = [
  { // 1: 单行星
    bodies: [{ x: 260, y: 200, r: 30, mass: 800, color: '#f59e0b', type: 'static' }],
    launch: { x: 60, y: 200 }, target: { x: 460, y: 200, r: 18 },
  },
  { // 2: 双行星
    bodies: [
      { x: 200, y: 130, r: 24, mass: 600, color: '#8b5cf6', type: 'static' },
      { x: 340, y: 270, r: 24, mass: 600, color: '#06b6d4', type: 'static' },
    ],
    launch: { x: 60, y: 300 }, target: { x: 460, y: 100, r: 18 },
  },
  { // 3: 恒星 + 轨道行星
    bodies: [
      { x: 260, y: 200, r: 34, mass: 1400, color: '#ef4444', type: 'static' },
      { x: 260, y: 80, r: 16, mass: 250, color: '#3b82f6', type: 'orbit', cx: 260, cy: 200, orbitR: 120, angle: -Math.PI / 2, speed: 0.018 },
    ],
    launch: { x: 60, y: 200 }, target: { x: 460, y: 200, r: 18 },
  },
  { // 4: 移动天体
    bodies: [
      { x: 260, y: 200, r: 26, mass: 850, color: '#10b981', type: 'linear', vx: 0, vy: 1.4, minY: 90, maxY: 310 },
    ],
    launch: { x: 60, y: 100 }, target: { x: 460, y: 300, r: 18 },
  },
  { // 5: 三体
    bodies: [
      { x: 190, y: 160, r: 20, mass: 450, color: '#f472b6', type: 'static' },
      { x: 350, y: 160, r: 20, mass: 450, color: '#a3e635', type: 'static' },
      { x: 270, y: 270, r: 20, mass: 450, color: '#c4b5fd', type: 'static' },
    ],
    launch: { x: 60, y: 200 }, target: { x: 460, y: 200, r: 18 },
  },
]

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 999 } catch { return 999 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function loadLevel(n) {
  const def = LEVELS[n - 1]
  bodies = def.bodies.map(b => ({ ...b }))
  launchPos = { ...def.launch }
  target = { ...def.target }
  probe = null
  trail = []
  predPath = []
  dragging = false
  time = 0
}

/* ─── 流程 ─── */
function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') {
    level.value = 1
    totalLaunches.value = 0
    newRecord.value = false
    loadLevel(1)
  }
  launches.value = 0
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}
function resume() { if (status.value === 'paused') { status.value = 'running'; lastTs = 0; loop() } }
function pause() { if (status.value === 'running') { status.value = 'paused'; cancelAnimationFrame(raf) } }
function togglePause() { if (status.value === 'running') pause(); else if (status.value === 'paused') resume() }
function restart() { cancelAnimationFrame(raf); start() }

function nextLevel() {
  if (level.value >= LEVELS.length) {
    // 通关
    if (totalLaunches.value < best.value) {
      best.value = totalLaunches.value
      newRecord.value = true
      writeBest(best.value)
    }
    status.value = 'won'
    cancelAnimationFrame(raf)
    play('win')
    return
  }
  level.value++
  loadLevel(level.value)
  launches.value = 0
  status.value = 'running'
  lastTs = 0
  play('select')
  loop()
}

function retryLevel() {
  loadLevel(level.value)
  launches.value = 0
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}

function finishFail() {
  status.value = 'over'
  cancelAnimationFrame(raf)
  play('gameover')
}

/* ─── 物理 ─── */
function gravityAccel(x, y, bs) {
  let ax = 0, ay = 0
  for (const b of bs) {
    const dx = b.x - x, dy = b.y - y
    const r2 = dx * dx + dy * dy
    const r = Math.sqrt(r2)
    if (r < b.r) continue // 内部不计算（碰撞已处理）
    const f = G * b.mass / r2
    ax += f * dx / r
    ay += f * dy / r
  }
  return { ax, ay }
}

function stepProbe(p, bs, dt) {
  const sub = dt / SUBSTEPS
  for (let i = 0; i < SUBSTEPS; i++) {
    const { ax, ay } = gravityAccel(p.x, p.y, bs)
    p.vx += ax * sub
    p.vy += ay * sub
    p.x += p.vx * sub
    p.y += p.vy * sub
  }
}

function updateBodies(bs, dt) {
  for (const b of bs) {
    if (b.type === 'orbit') {
      b.angle += b.speed * dt
      b.x = b.cx + Math.cos(b.angle) * b.orbitR
      b.y = b.cy + Math.sin(b.angle) * b.orbitR
    } else if (b.type === 'linear') {
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (b.y < b.minY) { b.y = b.minY; b.vy *= -1 }
      if (b.y > b.maxY) { b.y = b.maxY; b.vy *= -1 }
      if (b.x < 40) { b.x = 40; b.vx *= -1 }
      if (b.x > W - 40) { b.x = W - 40; b.vx *= -1 }
    }
  }
}

function predictTrajectory(vx, vy) {
  const sim = { x: launchPos.x, y: launchPos.y, vx, vy }
  const bs = bodies.map(b => ({ ...b }))
  const path = []
  for (let i = 0; i < PRED_STEPS; i++) {
    updateBodies(bs, 1)
    stepProbe(sim, bs, 1)
    path.push({ x: sim.x, y: sim.y })
    // 碰撞检测
    let hit = false
    for (const b of bs) {
      if (Math.hypot(sim.x - b.x, sim.y - b.y) < b.r + 3) { hit = true; break }
    }
    if (hit || sim.x < -20 || sim.x > W + 20 || sim.y < -20 || sim.y > H + 20) break
  }
  return path
}

/* ─── 主循环 ─── */
function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt) {
  time += dt
  updateBodies(bodies, dt)

  if (probe) {
    stepProbe(probe, bodies, dt)
    trail.push({ x: probe.x, y: probe.y })
    if (trail.length > TRAIL_LEN) trail.shift()

    // 撞天体
    for (const b of bodies) {
      if (Math.hypot(probe.x - b.x, probe.y - b.y) < b.r + 3) {
        spawnExplosion(probe.x, probe.y, b.color)
        play('explode')
        finishFail()
        return
      }
    }
    // 飞出屏幕
    if (probe.x < -30 || probe.x > W + 30 || probe.y < -30 || probe.y > H + 30) {
      play('error')
      finishFail()
      return
    }
    // 命中目标
    if (Math.hypot(probe.x - target.x, probe.y - target.y) < target.r) {
      spawnExplosion(target.x, target.y, '#4ade80')
      play('win')
      if (level.value >= LEVELS.length) {
        if (totalLaunches.value < best.value) {
          best.value = totalLaunches.value
          newRecord.value = true
          writeBest(best.value)
        }
        status.value = 'won'
        cancelAnimationFrame(raf)
        play('win')
      } else {
        nextLevel()
      }
      return
    }
  }

  // 粒子
  for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt }
  particles = particles.filter(pt => pt.life > 0)
}

let particles = []
function spawnExplosion(x, y, color) {
  for (let i = 0; i < 20; i++) {
    const ang = Math.random() * Math.PI * 2
    const spd = 1 + Math.random() * 3
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 25 + Math.random() * 20, maxLife: 45, color, size: 2 + Math.random() * 3 })
  }
}

/* ─── 发射 ─── */
function getLaunchVec() {
  // 弹弓式：从拖拽点指向发射点
  const dx = launchPos.x - dragPos.x
  const dy = launchPos.y - dragPos.y
  const dist = Math.hypot(dx, dy)
  if (dist < 5) return { vx: 0, vy: 0, power: 0 }
  const power = Math.min(dist / 25, MAX_POWER)
  return { vx: dx / dist * power, vy: dy / dist * power, power }
}

function launch() {
  const { vx, vy, power } = getLaunchVec()
  if (power < 0.5) return
  probe = { x: launchPos.x, y: launchPos.y, vx, vy }
  trail = []
  launches.value++
  totalLaunches.value++
  play('shoot')
}

/* ─── 渲染 ─── */
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // 太空背景
  const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7)
  bg.addColorStop(0, '#0f0a1e')
  bg.addColorStop(1, '#050308')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // 星星
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  for (let i = 0; i < 40; i++) {
    const sx = (i * 73 + 17) % W
    const sy = (i * 47 + 29) % H
    const tw = 0.3 + 0.7 * Math.abs(Math.sin(time * 0.02 + i))
    ctx.globalAlpha = tw * 0.5
    ctx.fillRect(sx, sy, 1.5, 1.5)
  }
  ctx.globalAlpha = 1

  // 目标（旋转光环）
  ctx.save()
  ctx.translate(target.x, target.y)
  ctx.rotate(time * 0.03)
  ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 16
  ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2.5
  ctx.beginPath(); ctx.arc(0, 0, target.r, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = 'rgba(74,222,128,0.5)'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.arc(0, 0, target.r - 5, 0.3, Math.PI * 0.8); ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 0, target.r - 5, Math.PI + 0.3, Math.PI * 1.8); ctx.stroke()
  ctx.restore()
  // 目标中心点
  ctx.fillStyle = 'rgba(74,222,128,0.3)'
  ctx.beginPath(); ctx.arc(target.x, target.y, 4, 0, Math.PI * 2); ctx.fill()

  // 天体
  for (const b of bodies) {
    ctx.save()
    // 光晕
    const glow = ctx.createRadialGradient(b.x, b.y, b.r * 0.5, b.x, b.y, b.r * 2.5)
    glow.addColorStop(0, b.color + '40')
    glow.addColorStop(1, 'transparent')
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 2.5, 0, Math.PI * 2); ctx.fill()
    // 本体
    const bodyGrad = ctx.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.3, 0, b.x, b.y, b.r)
    bodyGrad.addColorStop(0, lighten(b.color, 40))
    bodyGrad.addColorStop(0.7, b.color)
    bodyGrad.addColorStop(1, darken(b.color, 40))
    ctx.fillStyle = bodyGrad
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill()
    // 轨道线
    if (b.type === 'orbit') {
      ctx.strokeStyle = b.color + '30'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath(); ctx.arc(b.cx, b.cy, b.orbitR, 0, Math.PI * 2); ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.restore()
  }

  // 预测轨迹
  if (dragging && !probe) {
    const { vx, vy, power } = getLaunchVec()
    if (power > 0.5) {
      predPath = predictTrajectory(vx, vy)
      ctx.save()
      ctx.strokeStyle = 'rgba(196,181,253,0.5)'
      ctx.lineWidth = 1.5
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      for (let i = 0; i < predPath.length; i++) {
        if (i === 0) ctx.moveTo(predPath[i].x, predPath[i].y)
        else ctx.lineTo(predPath[i].x, predPath[i].y)
      }
      ctx.stroke()
      ctx.setLineDash([])
      ctx.restore()
    }
  }

  // 尾迹
  if (trail.length > 1) {
    ctx.save()
    for (let i = 1; i < trail.length; i++) {
      const alpha = i / trail.length
      ctx.strokeStyle = `rgba(196,181,253,${alpha * 0.8})`
      ctx.lineWidth = alpha * 3
      ctx.beginPath()
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y)
      ctx.lineTo(trail[i].x, trail[i].y)
      ctx.stroke()
    }
    ctx.restore()
  }

  // 探测器
  if (probe) {
    ctx.save()
    ctx.translate(probe.x, probe.y)
    ctx.rotate(Math.atan2(probe.vy, probe.vx))
    ctx.shadowColor = '#c4b5fd'; ctx.shadowBlur = 10
    ctx.fillStyle = '#c4b5fd'
    ctx.beginPath()
    ctx.moveTo(8, 0); ctx.lineTo(-5, -4); ctx.lineTo(-3, 0); ctx.lineTo(-5, 4)
    ctx.closePath(); ctx.fill()
    ctx.restore()
  }

  // 发射点
  if (!probe) {
    ctx.save()
    ctx.shadowColor = '#c4b5fd'; ctx.shadowBlur = 8
    ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(launchPos.x, launchPos.y, 10, 0, Math.PI * 2); ctx.stroke()
    ctx.fillStyle = 'rgba(196,181,253,0.3)'
    ctx.beginPath(); ctx.arc(launchPos.x, launchPos.y, 6, 0, Math.PI * 2); ctx.fill()
    ctx.restore()

    // 拖拽箭头
    if (dragging) {
      const { vx, vy, power } = getLaunchVec()
      if (power > 0.1) {
        const ang = Math.atan2(vy, vx)
        const len = power / MAX_POWER * 50
        ctx.save()
        ctx.strokeStyle = '#c4b5fd'
        ctx.lineWidth = 3
        ctx.shadowColor = '#c4b5fd'; ctx.shadowBlur = 8
        ctx.beginPath()
        ctx.moveTo(launchPos.x, launchPos.y)
        ctx.lineTo(launchPos.x + Math.cos(ang) * len, launchPos.y + Math.sin(ang) * len)
        ctx.stroke()
        // 箭头
        ctx.fillStyle = '#c4b5fd'
        ctx.beginPath()
        ctx.moveTo(launchPos.x + Math.cos(ang) * len, launchPos.y + Math.sin(ang) * len)
        ctx.lineTo(launchPos.x + Math.cos(ang - 0.4) * (len - 8), launchPos.y + Math.sin(ang - 0.4) * (len - 8))
        ctx.lineTo(launchPos.x + Math.cos(ang + 0.4) * (len - 8), launchPos.y + Math.sin(ang + 0.4) * (len - 8))
        ctx.closePath(); ctx.fill()
        // 力度文字
        ctx.fillStyle = '#c4b5fd'
        ctx.font = 'bold 11px monospace'
        ctx.textAlign = 'center'
        ctx.fillText(`力度 ${Math.round(power / MAX_POWER * 100)}%`, launchPos.x, launchPos.y - 18)
        ctx.restore()
      }
      // 拖拽点
      ctx.save()
      ctx.fillStyle = 'rgba(196,181,253,0.5)'
      ctx.beginPath(); ctx.arc(dragPos.x, dragPos.y, 5, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }
  }

  // 粒子
  for (const pt of particles) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife)
    ctx.fillStyle = pt.color
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }
}

function lighten(hex, amt) {
  const c = parseInt(hex.slice(1), 16)
  const r = Math.min(255, (c >> 16) + amt)
  const g = Math.min(255, ((c >> 8) & 0xff) + amt)
  const b = Math.min(255, (c & 0xff) + amt)
  return `rgb(${r},${g},${b})`
}
function darken(hex, amt) {
  const c = parseInt(hex.slice(1), 16)
  const r = Math.max(0, (c >> 16) - amt)
  const g = Math.max(0, ((c >> 8) & 0xff) - amt)
  const b = Math.max(0, (c & 0xff) - amt)
  return `rgb(${r},${g},${b})`
}

/* ─── 输入 ─── */
function getCanvasPos(e) {
  const rect = canvasRef.value.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  }
}

function onPointerDown(e) {
  unlock()
  if (status.value !== 'running' || probe) return
  const pos = getCanvasPos(e)
  if (Math.hypot(pos.x - launchPos.x, pos.y - launchPos.y) < 40) {
    dragging = true
    dragPos = pos
    e.preventDefault()
  }
}
function onPointerMove(e) {
  if (!dragging) return
  dragPos = getCanvasPos(e)
  e.preventDefault()
}
function onPointerUp() {
  if (!dragging) return
  dragging = false
  launch()
}

function onKeyDown(e) {
  const k = e.key.toLowerCase()
  if (k === 'escape') togglePause()
  if (k === 'r' && status.value === 'running') retryLevel()
}
function onGlobalKey(e) {
  if (e.key === 'Enter' && (status.value === 'idle' || status.value === 'over' || status.value === 'won')) start()
}

onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  loadLevel(1)
  status.value = 'idle'
  draw()
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keydown', onGlobalKey)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="引力弹弓"
    :ratio="1.3"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#c4b5fd"
    instructions="从发射点拖拽设置方向和力度 · 松开发射 · 利用天体引力到达绿色光环 · R 重试本关"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent">关卡 <b>{{ level }}/{{ LEVELS.length }}</b></span>
      <span class="gs-chip">本关发射 <b>{{ launches }}</b></span>
      <span class="gs-chip">总发射 <b>{{ totalLaunches }}</b></span>
      <span class="gs-chip">最佳 <b>{{ best === 999 ? '—' : best }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>发射探测器，利用天体引力弯曲轨迹，命中 <span style="color:#4ade80">绿色光环</span> 通关。共 5 关，难度递增。</p>
        <h3>操作</h3>
        <ul>
          <li>在发射点附近 <b>按住拖拽</b>（弹弓式，向后拉）</li>
          <li>拖拽距离决定力度，方向决定发射角度</li>
          <li>虚线显示预测轨迹</li>
          <li>松开鼠标 / 手指发射</li>
          <li><kbd>R</kbd> 重试本关 · <kbd>ESC</kbd> 暂停</li>
        </ul>
        <h3>关卡</h3>
        <ul>
          <li>1 — 单行星</li>
          <li>2 — 双行星</li>
          <li>3 — 恒星 + 轨道行星</li>
          <li>4 — 移动天体</li>
          <li>5 — 三体系统</li>
        </ul>
        <h3>最少发射次数</h3>
        <p class="gs-best">{{ best === 999 ? '—' : best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🚀</div>
          <h2 class="gs-title">引力弹弓</h2>
          <p class="gs-sub">太空引力物理 · 5 关挑战</p>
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
          <h2 class="gs-title gs-title--lose">探测器失联</h2>
          <p class="gs-sub">第 {{ level }} 关 · 本关已发射 {{ launches }} 次</p>
          <div class="gs-btns">
            <button class="gs-btn" type="button" @click="retryLevel">重试本关</button>
            <button class="gs-btn gs-btn--ghost" type="button" @click="restart">重新开始</button>
          </div>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">全部通关！</h2>
          <p class="gs-score">总发射 <b>{{ totalLaunches }}</b> 次</p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳纪录 ${best} 次` }}</p>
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
  cursor: crosshair;
  touch-action: none;
}
</style>
