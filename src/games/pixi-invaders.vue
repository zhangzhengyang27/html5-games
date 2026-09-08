<script setup>
/**
 * 太空侵略者 — PixiJS 版 Space Invaders（丰富版）
 * 掩体(bunkers)、UFO 飞过、3 种外星人分值、击毁掉落道具（散弹/加命/护盾/减速）、
 * 武器升级（单发→散弹）、每 5 波 Boss 战、波浪式进阶。借鉴 GitHub 开源 Space Invaders 克隆。
 * 套用 GameShell 外壳与 useGameAudio 音效。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'
import { Application, Graphics } from 'pixi.js'

const { muted, play, unlock } = useGameAudio()

const W = 640
const H = 480
const COLS = 9
const ROWS = 5
const ALIEN_W = 30
const ALIEN_H = 20
const CELL = 6
const BUNKER_COLS = 9
const BUNKER_ROWS = 6

const hostRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const wave = ref(1)
const status = ref('idle') // idle | running | paused | over
const won = ref(false)
const newRecord = ref(false)
const weapon = ref('single')

let app = null
let bg = null
let g = null
let raf = null
let destroyed = false

let player = { x: W / 2 - 17, y: H - 44, w: 34, h: 16 }
let aliens = []
let playerBullets = []
let alienBullets = []
let bunkerCells = []
let powerups = []
let ufo = null
let boss = null
let dir = 1
let shootCd = 0
let alienShootTimer = 60
let ufoTimer = 200
let weaponTimer = 0
let shieldTimer = 0
let slowTimer = 0
let lastTs = 0
let keys = { left: false, right: false }

function readBest() {
  try {
    return Number(localStorage.getItem('h5g:pixi-invaders-best')) || 0
  } catch {
    return 0
  }
}
function writeBest(v) {
  try {
    localStorage.setItem('h5g:pixi-invaders-best', String(v))
  } catch {
    /* ignore */
  }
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
function typeOf(row) {
  return row === 0 ? 0 : row <= 2 ? 1 : 2
}
function typeScore(t) {
  return t === 0 ? 30 : t === 1 ? 20 : 10
}
function typeColor(t) {
  return t === 0 ? 0xc780ff : t === 1 ? 0x6bcbff : 0x6bcb77
}
function aliveCount() {
  let n = 0
  for (const a of aliens) if (a.alive) n++
  return n
}

function buildAliens() {
  aliens = []
  const gx = 46
  const gy = 38
  const ox = 60
  const oy = 70
  for (let r = 0; r < ROWS; r++) {
    const t = typeOf(r)
    for (let c = 0; c < COLS; c++) {
      aliens.push({
        x: ox + c * gx,
        y: oy + r * gy,
        w: ALIEN_W,
        h: ALIEN_H,
        alive: true,
        row: r,
        type: t,
        color: typeColor(t),
      })
    }
  }
}

function buildBunkers() {
  bunkerCells = []
  const bw = BUNKER_COLS * CELL
  const gap = (W - 4 * bw) / 5
  const by = H - 100
  for (let b = 0; b < 4; b++) {
    const bx = gap + b * (bw + gap)
    for (let r = 0; r < BUNKER_ROWS; r++) {
      for (let c = 0; c < BUNKER_COLS; c++) {
        if (r <= 1 && (c === 0 || c === BUNKER_COLS - 1)) continue
        bunkerCells.push({ x: bx + c * CELL, y: by + r * CELL, alive: true })
      }
    }
  }
}

function spawnBoss() {
  boss = {
    x: W / 2 - 45,
    y: 56,
    w: 90,
    h: 46,
    hp: 16 + wave.value,
    maxhp: 16 + wave.value,
    vx: 1.3,
    shootTimer: 55,
  }
}

function startWave() {
  aliens = []
  boss = null
  playerBullets = []
  alienBullets = []
  powerups = []
  dir = 1
  if (wave.value % 5 === 0) spawnBoss()
  else buildAliens()
}

function start() {
  unlock()
  score.value = 0
  lives.value = 3
  wave.value = 1
  won.value = false
  newRecord.value = false
  weapon.value = 'single'
  weaponTimer = 0
  shieldTimer = 0
  slowTimer = 0
  player.x = W / 2 - player.w / 2
  lastTs = 0
  buildBunkers()
  startWave()
  status.value = 'running'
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
  start()
}

function finish(playerWon) {
  status.value = 'over'
  won.value = playerWon
  cancelAnimationFrame(raf)
  if (score.value > best.value) {
    best.value = score.value
    newRecord.value = true
    writeBest(best.value)
  }
  play(playerWon ? 'win' : 'gameover')
}

function shoot() {
  if (shootCd > 0) return
  const cx = player.x + player.w / 2
  if (weapon.value === 'spread' && weaponTimer > 0) {
    for (const ang of [-0.22, 0, 0.22]) {
      playerBullets.push({ x: cx, y: player.y, vx: Math.sin(ang) * 9, vy: -Math.cos(ang) * 9 })
    }
  } else {
    playerBullets.push({ x: cx, y: player.y, vx: 0, vy: -9 })
  }
  shootCd = 12
  if (!muted.value) play('block')
}

function spawnAlienBullet() {
  const alive = aliens.filter((a) => a.alive)
  if (!alive.length) return
  const a = alive[(Math.random() * alive.length) | 0]
  alienBullets.push({ x: a.x + a.w / 2, y: a.y + a.h, vx: rand(-0.8, 0.8), vy: rand(3.5, 4.5) })
}

function stepAliens(dt) {
  const total = COLS * ROWS
  let speed = (0.6 + (1 - aliveCount() / total) * 2.6) * (slowTimer > 0 ? 0.5 : 1)
  for (const a of aliens) if (a.alive) a.x += speed * dir * dt

  let minX = Infinity
  let maxX = -Infinity
  for (const a of aliens) {
    if (!a.alive) continue
    minX = Math.min(minX, a.x)
    maxX = Math.max(maxX, a.x + a.w)
  }
  if (maxX > W - 16 || minX < 16) {
    dir = -dir
    for (const a of aliens) if (a.alive) a.y += 18
    for (const a of aliens) if (a.alive) a.x += maxX > W - 16 ? -6 : 6
  }
}

function updateBoss(dt) {
  boss.x += boss.vx * dt
  if (boss.x < 16 || boss.x + boss.w > W - 16) boss.vx *= -1
  boss.shootTimer -= dt
  if (boss.shootTimer <= 0) {
    const n = 3 + ((Math.random() * 3) | 0)
    for (let k = 0; k < n; k++) {
      const ox = boss.x + (boss.w * (k + 1)) / (n + 1)
      alienBullets.push({ x: ox, y: boss.y + boss.h, vx: rand(-1, 1), vy: rand(3.5, 5) })
    }
    boss.shootTimer = 50 + ((Math.random() * 40) | 0)
  }
}

function applyPowerup(type) {
  if (type === 'spread') {
    weapon.value = 'spread'
    weaponTimer = 600
  } else if (type === 'life') {
    lives.value++
  } else if (type === 'shield') {
    shieldTimer = 480
  } else if (type === 'slow') {
    slowTimer = 600
  }
  if (!muted.value) play('coin')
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
  if (keys.left) player.x -= 6 * dt
  if (keys.right) player.x += 6 * dt
  player.x = clamp(player.x, 16, W - 16 - player.w)

  // 触屏：按住舞台期间自动开火
  if (touchFiring) shoot()

  if (shootCd > 0) shootCd -= dt
  if (weaponTimer > 0) weaponTimer -= dt
  if (shieldTimer > 0) shieldTimer -= dt
  if (slowTimer > 0) slowTimer -= dt

  if (boss) updateBoss(dt)
  else stepAliens(dt)

  alienShootTimer -= dt
  if (alienShootTimer <= 0 && aliveCount() > 0) {
    spawnAlienBullet()
    alienShootTimer = 40 + ((Math.random() * 55) | 0)
  }

  // UFO
  ufoTimer -= dt
  if (ufoTimer <= 0 && !ufo) {
    const fromLeft = Math.random() < 0.5
    ufo = { x: fromLeft ? -32 : W + 32, y: 64, w: 32, h: 14, vx: (fromLeft ? 1 : -1) * 2.4 }
    ufoTimer = rand(480, 900)
  }
  if (ufo) {
    ufo.x += ufo.vx * dt
    if (ufo.x < -44 || ufo.x > W + 44) ufo = null
  }

  let bossDefeated = false

  // 玩家子弹
  for (let i = playerBullets.length - 1; i >= 0; i--) {
    const b = playerBullets[i]
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.y < -10 || b.x < -10 || b.x > W + 10) {
      playerBullets.splice(i, 1)
      continue
    }
    let hit = false
    for (const c of bunkerCells) {
      if (c.alive && b.x >= c.x && b.x <= c.x + CELL && b.y >= c.y && b.y <= c.y + CELL) {
        c.alive = false
        hit = true
        break
      }
    }
    if (hit) {
      playerBullets.splice(i, 1)
      continue
    }
    if (ufo && b.x >= ufo.x && b.x <= ufo.x + ufo.w && b.y >= ufo.y && b.y <= ufo.y + ufo.h) {
      score.value += 150
      ufo = null
      if (!muted.value) play('coin')
      playerBullets.splice(i, 1)
      continue
    }
    if (
      boss &&
      b.x >= boss.x &&
      b.x <= boss.x + boss.w &&
      b.y >= boss.y &&
      b.y <= boss.y + boss.h
    ) {
      boss.hp--
      score.value += 20
      if (!muted.value) play('block')
      if (boss.hp <= 0) {
        boss = null
        bossDefeated = true
        score.value += 500
        if (!muted.value) play('coin')
      }
      playerBullets.splice(i, 1)
      continue
    }
    for (const a of aliens) {
      if (!a.alive) continue
      if (b.x >= a.x && b.x <= a.x + a.w && b.y >= a.y && b.y <= a.y + a.h) {
        a.alive = false
        score.value += typeScore(a.type)
        if (!muted.value) play('coin')
        if (Math.random() < 0.12) {
          powerups.push({
            x: a.x + a.w / 2,
            y: a.y,
            vy: 1.4,
            type: pick(['spread', 'life', 'shield', 'slow']),
          })
        }
        playerBullets.splice(i, 1)
        break
      }
    }
  }

  // 外星子弹
  for (let i = alienBullets.length - 1; i >= 0; i--) {
    const b = alienBullets[i]
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.y > H + 10) {
      alienBullets.splice(i, 1)
      continue
    }
    let hit = false
    for (const c of bunkerCells) {
      if (c.alive && b.x >= c.x && b.x <= c.x + CELL && b.y >= c.y && b.y <= c.y + CELL) {
        c.alive = false
        hit = true
        break
      }
    }
    if (hit) {
      alienBullets.splice(i, 1)
      continue
    }
    if (
      b.x >= player.x &&
      b.x <= player.x + player.w &&
      b.y >= player.y &&
      b.y <= player.y + player.h
    ) {
      alienBullets.splice(i, 1)
      if (shieldTimer > 0) continue
      lives.value--
      if (!muted.value) play('hit')
      if (lives.value <= 0) {
        finish(false)
        return
      }
    }
  }

  // 道具
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i]
    p.y += p.vy * dt
    if (p.y > H + 10) {
      powerups.splice(i, 1)
      continue
    }
    if (
      p.x >= player.x - 6 &&
      p.x <= player.x + player.w + 6 &&
      p.y >= player.y - 6 &&
      p.y <= player.y + player.h + 6
    ) {
      applyPowerup(p.type)
      powerups.splice(i, 1)
    }
  }

  if (bossDefeated) {
    wave.value++
    startWave()
    return
  }
  if (!boss && aliveCount() === 0) {
    wave.value++
    startWave()
    return
  }
  if (!boss) {
    for (const a of aliens) {
      if (a.alive && a.y + a.h >= player.y) {
        finish(false)
        return
      }
    }
  }
}

function drawAlien(a) {
  const col = a.color
  g.roundRect(a.x, a.y, a.w, a.h, 5).fill({ color: col })
  g.rect(a.x + 5, a.y + 6, 4, 4).fill({ color: 0x0b1020 })
  g.rect(a.x + a.w - 9, a.y + 6, 4, 4).fill({ color: 0x0b1020 })
  if (a.type === 0) {
    g.rect(a.x + 6, a.y - 5, 3, 5).fill({ color: col })
    g.rect(a.x + a.w - 9, a.y - 5, 3, 5).fill({ color: col })
  } else if (a.type === 1) {
    g.rect(a.x + 2, a.y + a.h, 3, 4).fill({ color: col })
    g.rect(a.x + a.w - 5, a.y + a.h, 3, 4).fill({ color: col })
  } else {
    g.rect(a.x + 4, a.y + a.h, 3, 3).fill({ color: col })
    g.rect(a.x + a.w / 2 - 1, a.y + a.h, 3, 3).fill({ color: col })
    g.rect(a.x + a.w - 7, a.y + a.h, 3, 3).fill({ color: col })
  }
}

function drawBoss(b) {
  g.roundRect(b.x, b.y, b.w, b.h, 8).fill({ color: 0xff5e7a })
  g.rect(b.x + 14, b.y + 14, b.w - 28, 6).fill({ color: 0x0b1020 })
  g.rect(b.x + 14, b.y + 14, (b.w - 28) * (b.hp / b.maxhp), 6).fill({ color: 0x45e0ff })
  g.circle(b.x + b.w / 2, b.y - 12, 6).fill({ color: 0xffd93d, alpha: 0.9 })
}

function drawUfo(u) {
  g.roundRect(u.x, u.y, u.w, u.h, 7).fill({ color: 0xffd93d })
  g.circle(u.x + u.w / 2, u.y, u.h * 0.7).fill({ color: 0xffe9a8 })
}

function drawPowerup(p) {
  const col =
    p.type === 'spread'
      ? 0x4d96ff
      : p.type === 'life'
        ? 0xff6b6b
        : p.type === 'shield'
          ? 0x45e0ff
          : 0xffd93d
  g.circle(p.x, p.y, 9).fill({ color: col, alpha: 0.92 })
  g.circle(p.x, p.y, 9).stroke({ width: 2, color: 0xffffff, alpha: 0.6 })
  if (p.type === 'spread') {
    for (const dx of [-3, 0, 3]) g.circle(p.x + dx, p.y, 1.6).fill({ color: 0xffffff })
  } else if (p.type === 'life') {
    g.rect(p.x - 4, p.y - 1, 8, 2).fill({ color: 0xffffff })
    g.rect(p.x - 1, p.y - 4, 2, 8).fill({ color: 0xffffff })
  } else if (p.type === 'shield') {
    g.circle(p.x, p.y, 4).stroke({ width: 1.6, color: 0xffffff })
  } else {
    g.circle(p.x, p.y, 3.5).fill({ color: 0xffffff })
  }
}

function drawPlayer() {
  g.moveTo(player.x, player.y + player.h)
  g.lineTo(player.x + player.w / 2, player.y - 6)
  g.lineTo(player.x + player.w, player.y + player.h)
  g.lineTo(player.x + player.w - 6, player.y + player.h)
  g.lineTo(player.x + player.w / 2, player.y + 2)
  g.lineTo(player.x + 6, player.y + player.h)
  g.closePath()
  g.fill({ color: 0x45e0ff })
  if (shieldTimer > 0) {
    g.arc(
      player.x + player.w / 2,
      player.y + player.h / 2,
      player.w * 0.95,
      Math.PI * 1.1,
      Math.PI * 1.9
    ).stroke({ width: 2, color: 0x45e0ff, alpha: 0.85 })
  }
}

function draw() {
  if (!g) return
  g.clear()
  for (const c of bunkerCells) {
    if (c.alive) g.rect(c.x, c.y, CELL, CELL).fill({ color: 0x6bcb77, alpha: 0.85 })
  }
  for (const a of aliens) {
    if (a.alive) drawAlien(a)
  }
  if (boss) drawBoss(boss)
  if (ufo) drawUfo(ufo)
  for (const b of playerBullets) {
    g.rect(b.x - 1.5, b.y - 7, 3, 9).fill({ color: 0xffe66d })
  }
  for (const b of alienBullets) {
    g.circle(b.x, b.y, 3).fill({ color: 0xff6b6b })
  }
  for (const p of powerups) {
    drawPowerup(p)
  }
  drawPlayer()
}

function onPointer(e) {
  const rect = hostRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  player.x = clamp(x - player.w / 2, 16, W - 16 - player.w)
}

// ─── 触屏：按住即拖动炮台并自动开火 ───
let touchFiring = false

function onPointerDown(e) {
  unlock()
  touchFiring = true
  e.target.setPointerCapture?.(e.pointerId)
  onPointer(e)
}

function onPointerUp() {
  touchFiring = false
}
function onKey(down, e) {
  if (e.key === 'ArrowLeft') keys.left = down
  if (e.key === 'ArrowRight') keys.right = down
  if (e.key === ' ' && down) {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over') start()
    else if (status.value === 'running') shoot()
    else togglePause()
  }
  if ((e.key === 'p' || e.key === 'P') && down) {
    if (status.value === 'running' || status.value === 'paused') togglePause()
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
  for (let i = 0; i < 70; i++) {
    bg.circle(rand(0, W), rand(0, H), rand(0.4, 1.2)).fill({
      color: 0xffffff,
      alpha: rand(0.05, 0.4),
    })
  }
  app.stage.addChild(bg)

  g = new Graphics()
  app.stage.addChild(g)
  buildBunkers()
  buildAliens()
  draw()

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
})

onBeforeUnmount(() => {
  destroyed = true
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  if (app) {
    app.destroy(true)
    app = null
  }
})
</script>

<template>
  <GameShell
    title="太空侵略者"
    :ratio="1.333"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#45e0ff"
    instructions="← → / 鼠标或手指拖动移动 · 空格 发射（触屏按住自动开火） · P 暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip gs-chip--accent"
        >得分 <b>{{ score }}</b></span
      >
      <span class="gs-chip"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip"
        >波次 <b>{{ wave }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span
      >
      <span class="gs-chip" :class="weapon === 'spread' ? 'is-on gs-chip--combo' : ''"
        >武器 <b>{{ weapon === 'spread' ? '散弹' : '单发' }}</b></span
      >
    </template>

    <div
      ref="hostRef"
      class="game-canvas"
      @pointerdown.prevent="onPointerDown"
      @pointermove="onPointer"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>
          消灭所有外星人进入下一波（速度更快）。外星人触底或耗尽 3 条命即失败。每 5 波会出现 Boss。
        </p>
        <h3>操作</h3>
        <ul>
          <li><kbd>←</kbd><kbd>→</kbd>、移动鼠标或手指拖动飞船</li>
          <li><kbd>空格</kbd> 发射 · <kbd>P</kbd> 暂停</li>
        </ul>
        <h3>敌人</h3>
        <ul>
          <li>3 种外星人分值 10/20/30，UFO 飞过可得高分</li>
          <li>掩体可被双方子弹侵蚀，注意走位</li>
        </ul>
        <h3>道具</h3>
        <ul>
          <li>🔵 散弹：限时三连发</li>
          <li>🔴 加命 / 🟦 护盾 / 🟡 减速</li>
        </ul>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">👾</div>
          <h2 class="gs-title">太空侵略者</h2>
          <p class="gs-sub">PixiJS 版 Space Invaders · 含 Boss 战</p>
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
            {{ won ? '胜利！' : '游戏结束' }}
          </h2>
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

<style scoped>
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  /* 触屏拖动炮台时阻止页面滚动 */
  touch-action: none;
}
</style>
