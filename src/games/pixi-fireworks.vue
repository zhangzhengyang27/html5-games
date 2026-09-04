<script setup>
/**
 * 粒子烟花 — PixiJS 粒子系统演示（丰富版）
 * 6 种烟花形状（球形 / 环形 / 心形 / 星形 / 双爆 / 菊花）、火箭升空拖尾、球形烟花二次爆炸、
 * 可实时调节风力与重力、统计 FPS 与粒子数。借鉴 GitHub 开源 PixiJS particle fireworks 思路。
 * 套用 GameShell 外壳与 useGameAudio 音效。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'
import { Application, Graphics } from 'pixi.js'

const { muted, play, unlock } = useGameAudio()

const W = 640
const H = 440
const hostRef = ref(null)
const launched = ref(0)
const particleCount = ref(0)
const fps = ref(0)
const typeName = ref('随机')

let app = null
let bg = null
let fx = null
let destroyed = false
let rockets = []
let particles = []
let autoTimer = 0
let typeMode = 0
let gravity = 0.05
let wind = 0
let windTarget = 0

// 形状：0 随机 / 1 球形 / 2 环形 / 3 心形 / 4 星形 / 5 双爆 / 6 菊花
const TYPE_NAMES = ['随机', '球形', '环形', '心形', '星形', '双爆', '菊花']
const palette = [0xff6b6b, 0xffd93d, 0x6bcb77, 0x4d96ff, 0xc780ff, 0xff9f45, 0x45e0ff, 0xff7eb9]

function rand(a, b) {
  return a + Math.random() * (b - a)
}
function pick(arr) {
  return arr[(Math.random() * arr.length) | 0]
}

function launch(tx, ty) {
  if (!app) return
  const shape = typeMode === 0 ? 1 + ((Math.random() * 6) | 0) : typeMode
  rockets.push({
    x: tx,
    y: H,
    ty: Math.max(40, ty),
    vy: -rand(5, 6.8),
    color: pick(palette),
    shape,
  })
  launched.value++
}

// 在 (x,y) 生成一次爆炸；shape 决定粒子初始分布
function makeBurst(x, y, color, shape) {
  const out = []
  const base = rand(0.9, 1.15)
  if (shape === 2) {
    const n = 52
    const sp = rand(2.6, 3.2)
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n
      const s = sp + rand(-0.12, 0.12)
      out.push({
        dx: Math.cos(a) * s,
        dy: Math.sin(a) * s,
        life: base,
        decay: rand(0.006, 0.01),
        size: rand(1.6, 2.4),
        color,
        split: 0,
        splitColor: color,
      })
    }
  } else if (shape === 3) {
    const n = 70
    for (let i = 0; i < n; i++) {
      const t = (Math.PI * 2 * i) / n
      const hx = 16 * Math.pow(Math.sin(t), 3)
      const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
      const len = Math.hypot(hx, hy) || 1
      const sp = rand(2.6, 3.4)
      out.push({
        dx: (hx / len) * sp,
        dy: (-hy / len) * sp,
        life: base,
        decay: rand(0.006, 0.01),
        size: rand(1.6, 2.4),
        color,
        split: 0,
        splitColor: color,
      })
    }
  } else if (shape === 4) {
    const pts = 5
    for (let i = 0; i < pts * 2; i++) {
      const a = (Math.PI * i) / pts - Math.PI / 2
      const r = i % 2 === 0 ? 1 : 0.42
      const sp = rand(2.6, 3.4) * r
      out.push({
        dx: Math.cos(a) * sp,
        dy: Math.sin(a) * sp,
        life: base,
        decay: rand(0.007, 0.011),
        size: rand(1.8, 2.6),
        color,
        split: 0,
        splitColor: color,
      })
    }
  } else if (shape === 5) {
    const n = 44
    const c2 = pick(palette)
    for (let pass = 0; pass < 2; pass++) {
      const sp = pass === 0 ? rand(2.2, 2.8) : rand(3.6, 4.4)
      const col = pass === 0 ? color : c2
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + (pass ? 0.12 : 0)
        out.push({
          dx: Math.cos(a) * sp,
          dy: Math.sin(a) * sp,
          life: pass ? base * 1.1 : base,
          decay: rand(0.006, 0.01),
          size: rand(1.6, 2.4),
          color: col,
          split: 0,
          splitColor: col,
        })
      }
    }
  } else if (shape === 6) {
    const n = 80
    const sp = rand(1.5, 2.2)
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n
      out.push({
        dx: Math.cos(a) * sp,
        dy: Math.sin(a) * sp,
        life: rand(1.3, 1.9),
        decay: rand(0.004, 0.007),
        size: rand(1.4, 2.2),
        color,
        split: 0,
        splitColor: color,
      })
    }
  } else {
    const n = 60 + ((Math.random() * 30) | 0)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = rand(1.4, 4.6)
      const willSplit = Math.random() < 0.28
      out.push({
        dx: Math.cos(a) * sp,
        dy: Math.sin(a) * sp,
        life: base,
        decay: rand(0.007, 0.013),
        size: rand(1.5, 3),
        color,
        split: willSplit ? 0.5 : 0,
        splitColor: pick(palette),
      })
    }
  }
  for (const p of out) {
    particles.push({
      x,
      y,
      vx: p.dx,
      vy: p.dy,
      life: p.life,
      decay: p.decay,
      color: p.color,
      size: p.size,
      split: p.split,
      splitColor: p.splitColor,
      splitDone: false,
    })
  }
}

function explode(r) {
  makeBurst(r.x, r.y, r.color, r.shape)
  if (!muted.value) play('pop')
}

function tick(ticker) {
  const dt = ticker.deltaTime
  fps.value = Math.round(ticker.FPS)
  wind += (windTarget - wind) * 0.02 * dt

  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i]
    r.y += r.vy * dt
    r.vy += 0.06 * dt
    if (Math.random() < 0.85) {
      particles.push({
        x: r.x + rand(-1, 1),
        y: r.y,
        vx: rand(-0.3, 0.3),
        vy: rand(0.2, 0.9),
        life: 0.45,
        decay: 0.03,
        color: 0xffe66d,
        size: rand(1, 2),
        split: 0,
        splitColor: 0,
        splitDone: false,
      })
    }
    if (r.vy >= 0 || r.y <= r.ty) {
      explode(r)
      rockets.splice(i, 1)
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += gravity * dt
    p.vx += wind * dt
    p.vx *= 0.992
    p.vy *= 0.992
    p.life -= p.decay * dt
    if (p.split && !p.splitDone && p.life <= p.split) {
      p.splitDone = true
      for (let k = 0; k < 5; k++) {
        const a = Math.random() * Math.PI * 2
        const sp = rand(1, 2.4)
        particles.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: rand(0.4, 0.7),
          decay: 0.022,
          color: p.splitColor,
          size: rand(1, 1.8),
          split: 0,
          splitColor: 0,
          splitDone: false,
        })
      }
    }
    if (p.life <= 0) particles.splice(i, 1)
  }

  particleCount.value = particles.length
  draw()

  autoTimer += dt
  if (autoTimer > 80) {
    autoTimer = 0
    launch(rand(80, W - 80), rand(60, H * 0.55))
  }
}

function draw() {
  if (!fx) return
  fx.clear()
  for (const r of rockets) {
    fx.circle(r.x, r.y, 3.2).fill({ color: 0xffffff, alpha: 1 })
    fx.circle(r.x, r.y, 6).fill({ color: r.color, alpha: 0.3 })
  }
  for (const p of particles) {
    fx.circle(p.x, p.y, p.size).fill({ color: p.color, alpha: Math.max(0, p.life) })
  }
}

function onPointer(e) {
  unlock()
  const rect = hostRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  launch(x, y)
}
function onKey(e) {
  if (e.key >= '1' && e.key <= '6') {
    typeMode = Number(e.key)
    typeName.value = TYPE_NAMES[typeMode]
  } else if (e.key === 'ArrowLeft') {
    windTarget = Math.max(-0.15, windTarget - 0.02)
  } else if (e.key === 'ArrowRight') {
    windTarget = Math.min(0.15, windTarget + 0.02)
  } else if (e.key === 'ArrowUp') {
    gravity = Math.min(0.14, gravity + 0.01)
  } else if (e.key === 'ArrowDown') {
    gravity = Math.max(0, gravity - 0.01)
  }
}
const onKeyDown = (e) => onKey(e)

function restart() {
  if (!destroyed) launch(rand(80, W - 80), rand(60, H * 0.55))
}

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
  for (let i = 0; i < 80; i++) {
    bg.circle(rand(0, W), rand(0, H), rand(0.4, 1.3)).fill({
      color: 0xffffff,
      alpha: rand(0.06, 0.5),
    })
  }
  app.stage.addChild(bg)

  fx = new Graphics()
  app.stage.addChild(fx)
  app.ticker.add(tick)

  for (let i = 0; i < 3; i++) {
    setTimeout(() => {
      if (!destroyed) launch(rand(80, W - 80), rand(60, H * 0.55))
    }, i * 420)
  }
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  destroyed = true
  window.removeEventListener('keydown', onKeyDown)
  if (app) {
    app.destroy(true)
    app = null
  }
})
</script>

<template>
  <GameShell
    title="粒子烟花"
    :ratio="1.45"
    :show-restart="true"
    :show-pause="false"
    accent="#ff6b6b"
    instructions="点击 / 触摸发射 · 1-6 切换烟花形状 · ←→ 风力 · ↑↓ 重力 · 也可「重新开始」随机放一发"
    @restart="restart"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent"
        >已发射 <b>{{ launched }}</b></span
      >
      <span class="gs-chip"
        >粒子 <b>{{ particleCount }}</b></span
      >
      <span class="gs-chip"
        >FPS <b>{{ fps }}</b></span
      >
      <span class="gs-chip"
        >类型 <b>{{ typeName }}</b></span
      >
    </template>

    <div ref="hostRef" class="game-canvas" @pointerdown="onPointer" />

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>
          点击或触摸画布任意位置发射烟花，火箭升空到目标点后炸开。系统也会每隔约 1.3 秒自动放一发。
          按 <kbd>1</kbd>-<kbd>6</kbd> 固定烟花形状，<kbd>←</kbd><kbd>→</kbd> 调风力、<kbd>↑</kbd
          ><kbd>↓</kbd> 调重力。
        </p>
        <h3>形状</h3>
        <ul>
          <li>球形：经典放射 + 部分粒子二次爆炸</li>
          <li>环形 / 心形 / 星形：参数化造型</li>
          <li>双爆：内外双色环 · 菊花：长寿命拖尾</li>
        </ul>
        <h3>技术</h3>
        <ul>
          <li>PixiJS <kbd>Graphics</kbd> 每帧重绘</li>
          <li><kbd>ticker</kbd> 驱动粒子物理</li>
          <li>重力 + 风力 + 速度衰减</li>
        </ul>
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
  /* 触屏点按发射烟花时阻止页面滚动 */
  touch-action: none;
}
</style>
