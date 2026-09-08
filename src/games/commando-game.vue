<script setup>
/**
 * 战场之狼 — 俯视角纵向卷轴奔跑射击
 * 纯 Canvas：全向移动、自动射击、敌人波次、手雷清屏、道具掉落、无尽模式。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:commando-game-best'
const W = 360
const H = 480

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const grenades = ref(3)
const wave = ref(1)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let player = null
let bullets = []
let enemyBullets = []
let enemies = []
let drops = []
let particles = []
let explosions = []
let keys = { up: false, down: false, left: false, right: false, grenade: false }
let scrollY = 0
let spawnTimer = 0
let _waveTimer = 0
let enemiesThisWave = 0
let enemiesKilledThisWave = 0
let fireRateBoost = 0
let shake = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function fullReset() {
  score.value = 0
  lives.value = 3
  grenades.value = 3
  wave.value = 1
  newRecord.value = false
  player = { x: W / 2, y: H - 80, w: 18, h: 22, speed: 2.8, fireCd: 0, invuln: 0, dir: -1 }
  bullets = []
  enemyBullets = []
  enemies = []
  drops = []
  particles = []
  explosions = []
  scrollY = 0
  spawnTimer = 0
  _waveTimer = 0
  enemiesThisWave = 8
  enemiesKilledThisWave = 0
  fireRateBoost = 0
  shake = 0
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

function finish(win) {
  status.value = win ? 'won' : 'over'
  cancelAnimationFrame(raf)
  if (score.value > best.value) { best.value = score.value; newRecord.value = true; writeBest(best.value) }
  play(win ? 'win' : 'gameover')
}

function spawnEnemy() {
  const w = wave.value
  const r = Math.random()
  let type = 'grunt'
  if (w >= 3 && r < 0.25) type = 'shooter'
  else if (w >= 5 && r < 0.4) type = 'heavy'
  else if (r < 0.15) type = 'runner'

  const side = Math.random()
  let x, y
  if (side < 0.6) { x = 30 + Math.random() * (W - 60); y = -20 }
  else if (side < 0.8) { x = -20; y = 40 + Math.random() * 120 }
  else { x = W + 20; y = 40 + Math.random() * 120 }

  const base = { type, x, y, vx: 0, vy: 0, hitFlash: 0, shootCd: 60 + Math.random() * 60 }
  if (type === 'grunt') { base.w = 16; base.h = 18; base.hp = 2; base.speed = 0.8 + w * 0.05; base.score = 50 }
  else if (type === 'runner') { base.w = 14; base.h = 16; base.hp = 1; base.speed = 1.8 + w * 0.08; base.score = 75 }
  else if (type === 'shooter') { base.w = 18; base.h = 20; base.hp = 3; base.speed = 0.5; base.score = 100 }
  else { base.w = 22; base.h = 24; base.hp = 6 + w; base.speed = 0.4; base.score = 200 }
  enemies.push(base)
}

function useGrenade() {
  if (grenades.value <= 0) { play('error'); return }
  grenades.value--
  play('explode')
  shake = 15
  explosions.push({ x: W / 2, y: H / 2, r: 0, maxR: 200, life: 30 })
  // 清屏敌人和敌弹
  for (const e of enemies) {
    e.hp = 0
    score.value += e.score
    enemiesKilledThisWave++
    spawnParticles(e.x, e.y, '#fb923c', 10)
  }
  enemyBullets = []
}

function spawnParticles(x, y, color, count = 6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2
    const s = 1 + Math.random() * 3
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 15 + Math.random() * 15, color })
  }
}

function update(dt) {
  scrollY += 1.2 * dt
  if (shake > 0) shake -= dt

  // 玩家移动
  let mx = 0, my = 0
  if (keys.left) mx -= 1
  if (keys.right) mx += 1
  if (keys.up) my -= 1
  if (keys.down) my += 1
  if (mx !== 0 && my !== 0) { mx *= 0.707; my *= 0.707 }
  player.x += mx * player.speed * dt
  player.y += my * player.speed * dt
  player.x = Math.max(12, Math.min(W - 12, player.x))
  player.y = Math.max(12, Math.min(H - 12, player.y))
  if (my < 0) player.dir = -1
  else if (my > 0) player.dir = 1

  // 无敌帧
  if (player.invuln > 0) player.invuln -= dt

  // 射击（自动向上）
  if (fireRateBoost > 0) fireRateBoost -= dt
  const fireInterval = fireRateBoost > 0 ? 6 : 12
  player.fireCd -= dt
  if (player.fireCd <= 0) {
    player.fireCd = fireInterval
    bullets.push({ x: player.x - 5, y: player.y - 10, vy: -7, w: 3, h: 10 })
    bullets.push({ x: player.x + 5, y: player.y - 10, vy: -7, w: 3, h: 10 })
    play('shoot')
  }

  // 手雷
  if (keys.grenade) {
    keys.grenade = false
    useGrenade()
  }

  // 玩家子弹
  for (const b of bullets) {
    b.y += b.vy * dt
  }
  bullets = bullets.filter(b => b.y > -20)

  // 敌人生成
  spawnTimer -= dt
  const spawnRate = Math.max(20, 60 - wave.value * 4)
  if (spawnTimer <= 0 && enemies.length < 12 && enemiesKilledThisWave + enemies.length < enemiesThisWave) {
    spawnTimer = spawnRate
    spawnEnemy()
  }

  // 波次推进
  if (enemiesKilledThisWave >= enemiesThisWave && enemies.length === 0) {
    wave.value++
    enemiesThisWave = 8 + wave.value * 3
    enemiesKilledThisWave = 0
    play('score')
    // 波次奖励
    if (wave.value % 3 === 0) grenades.value = Math.min(5, grenades.value + 1)
  }

  // 敌人更新
  for (const e of enemies) {
    if (e.hp <= 0) continue
    if (e.hitFlash > 0) e.hitFlash -= dt
    const dx = player.x - e.x
    const dy = player.y - e.y
    const dist = Math.sqrt(dx * dx + dy * dy) || 1

    if (e.type === 'shooter') {
      // 保持距离并射击
      if (dist > 140) { e.vx = (dx / dist) * e.speed; e.vy = (dy / dist) * e.speed }
      else if (dist < 100) { e.vx = -(dx / dist) * e.speed; e.vy = -(dy / dist) * e.speed }
      else { e.vx *= 0.9; e.vy *= 0.9 }
      e.shootCd -= dt
      if (e.shootCd <= 0 && e.y > 0 && e.y < H) {
        e.shootCd = 80 + Math.random() * 40
        const sp = 3
        enemyBullets.push({ x: e.x, y: e.y, vx: (dx / dist) * sp, vy: (dy / dist) * sp, r: 4 })
        play('shoot')
      }
    } else {
      e.vx = (dx / dist) * e.speed
      e.vy = (dy / dist) * e.speed
    }
    e.x += e.vx * dt
    e.y += e.vy * dt

    // 玩家子弹碰撞
    for (const b of bullets) {
      if (b.dead) continue
      if (Math.abs(b.x - e.x) < (b.w + e.w) / 2 && Math.abs(b.y - e.y) < (b.h + e.h) / 2) {
        b.dead = true
        e.hp--
        e.hitFlash = 5
        play('hit')
        if (e.hp <= 0) {
          score.value += e.score
          enemiesKilledThisWave++
          spawnParticles(e.x, e.y, '#fb923c', 8)
          play('pop')
          // 掉落
          const dr = Math.random()
          if (dr < 0.12) drops.push({ type: 'H', x: e.x, y: e.y, bob: 0 })
          else if (dr < 0.2) drops.push({ type: 'G', x: e.x, y: e.y, bob: 0 })
          else if (dr < 0.3) drops.push({ type: 'S', x: e.x, y: e.y, bob: 0 })
        }
      }
    }

    // 碰撞玩家
    if (player.invuln <= 0 && Math.abs(e.x - player.x) < (e.w + player.w) / 2 && Math.abs(e.y - player.y) < (e.h + player.h) / 2) {
      hurtPlayer()
      e.hp = 0
      spawnParticles(e.x, e.y, '#f87171', 8)
    }
  }
  bullets = bullets.filter(b => !b.dead)
  enemies = enemies.filter(e => e.hp > 0)

  // 敌弹
  for (const b of enemyBullets) {
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (player.invuln <= 0 && Math.abs(b.x - player.x) < b.r + player.w / 2 && Math.abs(b.y - player.y) < b.r + player.h / 2) {
      b.dead = true
      hurtPlayer()
    }
  }
  enemyBullets = enemyBullets.filter(b => !b.dead && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20)

  // 掉落物
  for (const d of drops) {
    d.bob += dt * 0.1
    d.y += 0.5 * dt
    if (Math.abs(player.x - d.x) < 18 && Math.abs(player.y - d.y) < 18) {
      d.taken = true
      if (d.type === 'H') { lives.value = Math.min(5, lives.value + 1); play('eat') }
      else if (d.type === 'G') { grenades.value = Math.min(5, grenades.value + 1); play('coin') }
      else if (d.type === 'S') { fireRateBoost = 300; play('select') }
    }
  }
  drops = drops.filter(d => !d.taken && d.y < H + 20)

  // 粒子
  for (const p of particles) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
  }
  particles = particles.filter(p => p.life > 0)

  // 爆炸
  for (const ex of explosions) {
    ex.r += (ex.maxR - ex.r) * 0.15 * dt
    ex.life -= dt
  }
  explosions = explosions.filter(ex => ex.life > 0)
}

function hurtPlayer() {
  lives.value--
  player.invuln = 90
  shake = 8
  play('hit')
  if (lives.value <= 0) finish(false)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  ctx.save()
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake)
  }

  // 地面（滚动）
  ctx.fillStyle = '#1a1208'
  ctx.fillRect(0, 0, W, H)
  // 地面纹理
  ctx.fillStyle = 'rgba(251,146,60,0.06)'
  const off = scrollY % 40
  for (let y = -40 + off; y < H; y += 40) {
    for (let x = 0; x < W; x += 40) {
      if ((Math.floor(x / 40) + Math.floor(y / 40)) % 2 === 0) ctx.fillRect(x, y, 40, 40)
    }
  }
  // 草丛/碎石装饰
  ctx.fillStyle = 'rgba(74,222,128,0.1)'
  for (let i = 0; i < 15; i++) {
    const gx = (i * 73 + 20) % W
    const gy = ((i * 137 + scrollY * 0.8) % (H + 40)) - 20
    ctx.fillRect(gx, gy, 6, 3)
  }

  // 掉落物
  for (const d of drops) {
    const by = d.y + Math.sin(d.bob) * 3
    ctx.save()
    const colors = { H: '#4ade80', G: '#f87171', S: '#fbbf24' }
    ctx.shadowColor = colors[d.type]
    ctx.shadowBlur = 10
    ctx.fillStyle = colors[d.type]
    ctx.beginPath()
    ctx.arc(d.x, by, 8, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#000'
    ctx.font = 'bold 10px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(d.type, d.x, by + 4)
    ctx.restore()
  }

  // 敌人
  for (const e of enemies) drawEnemy(e)

  // 敌弹
  for (const b of enemyBullets) {
    ctx.save()
    ctx.shadowColor = '#f87171'
    ctx.shadowBlur = 6
    ctx.fillStyle = '#ef4444'
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 玩家子弹
  ctx.fillStyle = '#fde68a'
  for (const b of bullets) {
    ctx.save()
    ctx.shadowColor = '#fbbf24'
    ctx.shadowBlur = 6
    ctx.fillRect(b.x - b.w / 2, b.y, b.w, b.h)
    ctx.restore()
  }

  // 玩家
  drawPlayer()

  // 粒子
  for (const p of particles) {
    ctx.globalAlpha = Math.min(1, p.life / 15)
    ctx.fillStyle = p.color
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4)
  }
  ctx.globalAlpha = 1

  // 爆炸
  for (const ex of explosions) {
    ctx.globalAlpha = Math.min(1, ex.life / 15)
    const grad = ctx.createRadialGradient(ex.x, ex.y, 0, ex.x, ex.y, ex.r)
    grad.addColorStop(0, 'rgba(255,200,50,0.8)')
    grad.addColorStop(0.5, 'rgba(251,146,60,0.5)')
    grad.addColorStop(1, 'rgba(251,146,60,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  ctx.restore()

  // 波次提示
  if (enemiesKilledThisWave === 0 && enemies.length === 0 && wave.value > 1) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(0, H / 2 - 24, W, 48)
    ctx.fillStyle = '#fb923c'
    ctx.font = 'bold 20px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`第 ${wave.value} 波`, W / 2, H / 2 + 7)
  }
}

function drawPlayer() {
  const p = player
  if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) return
  const x = p.x - p.w / 2
  const y = p.y - p.h / 2
  // 身体（军绿）
  ctx.fillStyle = '#4d7c0f'
  ctx.fillRect(x + 2, y + 8, p.w - 4, p.h - 10)
  // 头盔
  ctx.fillStyle = '#365314'
  ctx.fillRect(x + 1, y, p.w - 2, 8)
  ctx.fillRect(x - 1, y + 3, p.w + 2, 4)
  // 脸
  ctx.fillStyle = '#fcd9b6'
  ctx.fillRect(x + 4, y + 6, p.w - 8, 4)
  // 枪
  ctx.fillStyle = '#1f2937'
  if (p.dir < 0) {
    ctx.fillRect(p.x - 2, y - 6, 4, 10)
  } else {
    ctx.fillRect(p.x - 2, y + p.h - 4, 4, 10)
  }
  // 腿
  ctx.fillStyle = '#365314'
  ctx.fillRect(x + 2, y + p.h - 4, 5, 4)
  ctx.fillRect(x + p.w - 7, y + p.h - 4, 5, 4)
}

function drawEnemy(e) {
  const flash = e.hitFlash > 0
  const x = e.x - e.w / 2
  const y = e.y - e.h / 2
  if (e.type === 'grunt') {
    ctx.fillStyle = flash ? '#fff' : '#991b1b'
    ctx.fillRect(x + 1, y + 6, e.w - 2, e.h - 8)
    ctx.fillStyle = flash ? '#fff' : '#7f1d1d'
    ctx.fillRect(x, y, e.w, 7)
    ctx.fillStyle = '#fcd9b6'
    ctx.fillRect(x + 3, y + 5, e.w - 6, 3)
  } else if (e.type === 'runner') {
    ctx.fillStyle = flash ? '#fff' : '#7c2d12'
    ctx.fillRect(x + 1, y + 5, e.w - 2, e.h - 6)
    ctx.fillStyle = flash ? '#fff' : '#9a3412'
    ctx.fillRect(x, y, e.w, 6)
  } else if (e.type === 'shooter') {
    ctx.fillStyle = flash ? '#fff' : '#1e3a8a'
    ctx.fillRect(x + 1, y + 7, e.w - 2, e.h - 9)
    ctx.fillStyle = flash ? '#fff' : '#1e40af'
    ctx.fillRect(x, y, e.w, 8)
    ctx.fillStyle = '#fcd9b6'
    ctx.fillRect(x + 4, y + 6, e.w - 8, 3)
    // 枪
    ctx.fillStyle = '#1f2937'
    ctx.fillRect(e.x - 2, e.y + 4, 4, 12)
  } else { // heavy
    ctx.fillStyle = flash ? '#fff' : '#581c87'
    ctx.fillRect(x, y + 8, e.w, e.h - 10)
    ctx.fillStyle = flash ? '#fff' : '#6b21a8'
    ctx.fillRect(x - 1, y, e.w + 2, 10)
    ctx.fillStyle = '#fcd9b6'
    ctx.fillRect(x + 4, y + 7, e.w - 8, 4)
    // 血条
    ctx.fillStyle = '#333'
    ctx.fillRect(x, y - 6, e.w, 3)
    ctx.fillStyle = '#4ade80'
    ctx.fillRect(x, y - 6, e.w * (e.hp / (6 + wave.value)), 3)
  }
}

function onKey(down, e) {
  const k = e.key.toLowerCase()
  if (k === 'arrowup' || k === 'w') keys.up = down
  if (k === 'arrowdown' || k === 's') keys.down = down
  if (k === 'arrowleft' || k === 'a') keys.left = down
  if (k === 'arrowright' || k === 'd') keys.right = down
  if (k === 'e') { if (down) keys.grenade = true }
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

function onGlobalKey(e) {
  if (e.key === 'Enter') {
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
  }
  if (e.key === ' ') e.preventDefault()
}

function loop(ts) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts - lastTs, 50) / 16.67 : 1
  lastTs = ts
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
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
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('keydown', onGlobalKey)
})

watch(muted, (m) => { if (!m) unlock() })
</script>

<template>
  <GameShell
    title="战场之狼"
    :ratio="0.75"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#fb923c"
    instructions="WASD / 方向键 移动 · 自动射击 · E 手雷清屏 · Enter 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
      <span class="gs-chip">手雷 <b>{{ grenades }}</b></span>
      <span class="gs-chip">波次 <b>{{ wave }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>俯视角纵向卷轴射击，无尽波次。击杀敌人得分，撑过更多波次。3 条命，被击中或撞到敌人扣命。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>WASD</kbd> / 方向键 全向移动</li>
          <li>自动向上射击</li>
          <li><kbd>E</kbd> 投掷手雷（范围清屏，限 3 颗）</li>
        </ul>
        <h3>道具</h3>
        <ul>
          <li><b style="color:#4ade80">H</b> 回血 +1</li>
          <li><b style="color:#f87171">G</b> 手雷 +1</li>
          <li><b style="color:#fbbf24">S</b> 射速提升（限时）</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎖️</div>
          <h2 class="gs-title">战场之狼</h2>
          <p class="gs-sub">纵向卷轴射击 · 无尽波次</p>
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
          <h2 class="gs-title gs-title--lose">阵亡</h2>
          <p class="gs-score">得分 <b>{{ score }}</b> · 第 {{ wave }} 波</p>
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
  touch-action: none;
}
</style>
