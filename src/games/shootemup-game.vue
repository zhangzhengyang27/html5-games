<script setup>
/**
 * 弹幕射击 — 竖版 Shmup
 * 纯 Canvas：玩家飞船、波次敌人、三种弹幕模式、道具系统、Boss 战（每 5 波）、无敌帧。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:shootemup-game-best'
const W = 360
const H = 480

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const lives = ref(3)
const bombs = ref(2)
const power = ref(1)
const wave = ref(1)
const bossHp = ref(0)
const bossMaxHp = ref(0)
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let player = null
let pBullets = []
let eBullets = []
let enemies = []
let drops = []
let particles = []
let boss = null
let keys = { up: false, down: false, left: false, right: false, shoot: false, bomb: false }
let spawnTimer = 0
let waveEnemiesLeft = 0
let waveActive = false
let betweenWave = 0
let shield = false
let stars = []

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function fullReset() {
  score.value = 0
  lives.value = 3
  bombs.value = 2
  power.value = 1
  wave.value = 1
  bossHp.value = 0
  bossMaxHp.value = 0
  newRecord.value = false
  player = { x: W / 2, y: H - 60, w: 20, h: 24, speed: 3.2, fireCd: 0, invuln: 0 }
  pBullets = []
  eBullets = []
  enemies = []
  drops = []
  particles = []
  boss = null
  shield = false
  spawnTimer = 0
  waveEnemiesLeft = 0
  waveActive = false
  betweenWave = 60
  stars = []
  for (let i = 0; i < 60; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, speed: 0.5 + Math.random() * 2, size: Math.random() * 2 + 0.5 })
  }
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

function startWave() {
  waveActive = true
  const isBoss = wave.value % 5 === 0
  if (isBoss) {
    spawnBoss()
    waveEnemiesLeft = 1
  } else {
    waveEnemiesLeft = 8 + wave.value * 2
    spawnTimer = 0
  }
}

function spawnEnemy() {
  const w = wave.value
  const r = Math.random()
  let type = 'scout'
  if (w >= 2 && r < 0.35) type = 'fighter'
  else if (w >= 4 && r < 0.5) type = 'gunner'

  const formations = ['line', 'v', 'random']
  const formation = formations[Math.floor(Math.random() * formations.length)]
  const count = type === 'scout' ? 3 : type === 'fighter' ? 2 : 1

  for (let i = 0; i < count; i++) {
    let x, y
    if (formation === 'line') {
      x = 40 + (W - 80) * (i / (count - 1 || 1))
      y = -20 - i * 10
    } else if (formation === 'v') {
      x = W / 2 + (i - (count - 1) / 2) * 40
      y = -20 - Math.abs(i - (count - 1) / 2) * 20
    } else {
      x = 30 + Math.random() * (W - 60)
      y = -20 - i * 30
    }
    const base = { type, x, y, vx: 0, vy: 1, hp: 1, w: 18, h: 18, shootCd: 60 + Math.random() * 60, t: 0, hitFlash: 0, score: 50 }
    if (type === 'scout') { base.hp = 1; base.vy = 1.5 + w * 0.05; base.score = 50 }
    else if (type === 'fighter') { base.hp = 3; base.vy = 1; base.w = 22; base.h = 20; base.score = 100 }
    else { base.hp = 6; base.vy = 0.6; base.w = 28; base.h = 24; base.score = 200 }
    enemies.push(base)
  }
}

function spawnBoss() {
  const hp = 60 + wave.value * 15
  boss = {
    x: W / 2, y: -60, w: 100, h: 60,
    hp, maxHp: hp,
    vx: 1.2, vy: 0.5,
    phase: 0, t: 0, shootCd: 30,
    entering: true, hitFlash: 0,
  }
  bossMaxHp.value = hp
  bossHp.value = hp
  play('explode')
}

function useBomb() {
  if (bombs.value <= 0) { play('error'); return }
  bombs.value--
  play('explode')
  eBullets = []
  for (const e of enemies) {
    e.hp = 0
    score.value += e.score
    spawnParticles(e.x, e.y, '#22d3ee', 8)
  }
  if (boss) {
    boss.hp -= 15
    boss.hitFlash = 10
    spawnParticles(boss.x, boss.y, '#22d3ee', 20)
  }
}

function spawnParticles(x, y, color, count = 6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2
    const s = 1 + Math.random() * 3
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 15 + Math.random() * 15, color })
  }
}

function playerShoot() {
  const p = power.value
  if (p === 1) {
    pBullets.push({ x: player.x, y: player.y - 12, vx: 0, vy: -8, w: 3, h: 12 })
  } else if (p === 2) {
    pBullets.push({ x: player.x - 6, y: player.y - 10, vx: 0, vy: -8, w: 3, h: 12 })
    pBullets.push({ x: player.x + 6, y: player.y - 10, vx: 0, vy: -8, w: 3, h: 12 })
  } else {
    pBullets.push({ x: player.x, y: player.y - 12, vx: 0, vy: -8, w: 3, h: 12 })
    pBullets.push({ x: player.x - 8, y: player.y - 8, vx: -1.5, vy: -7.5, w: 3, h: 12 })
    pBullets.push({ x: player.x + 8, y: player.y - 8, vx: 1.5, vy: -7.5, w: 3, h: 12 })
  }
  play('shoot')
}

function enemyShoot(e) {
  const dx = player.x - e.x
  const dy = player.y - e.y
  const dist = Math.sqrt(dx * dx + dy * dy) || 1
  if (e.type === 'scout') {
    eBullets.push({ x: e.x, y: e.y + e.h / 2, vx: (dx / dist) * 3, vy: (dy / dist) * 3, r: 4 })
  } else if (e.type === 'fighter') {
    for (let i = -1; i <= 1; i++) {
      const ang = Math.atan2(dy, dx) + i * 0.3
      eBullets.push({ x: e.x, y: e.y + e.h / 2, vx: Math.cos(ang) * 2.8, vy: Math.sin(ang) * 2.8, r: 4 })
    }
  } else { // gunner - ring
    const n = 10
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + e.t * 0.02
      eBullets.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 2.2, vy: Math.sin(ang) * 2.2, r: 4 })
    }
  }
  play('shoot')
}

function bossShoot() {
  const b = boss
  const dx = player.x - b.x
  const dy = player.y - b.y
  const dist = Math.sqrt(dx * dx + dy * dy) || 1
  const hpRatio = b.hp / b.maxHp
  if (hpRatio > 0.66) {
    // Phase 1: aimed fan
    for (let i = -2; i <= 2; i++) {
      const ang = Math.atan2(dy, dx) + i * 0.2
      eBullets.push({ x: b.x, y: b.y + b.h / 2, vx: Math.cos(ang) * 3, vy: Math.sin(ang) * 3, r: 5 })
    }
  } else if (hpRatio > 0.33) {
    // Phase 2: ring + aimed
    const n = 14
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + b.t * 0.03
      eBullets.push({ x: b.x, y: b.y, vx: Math.cos(ang) * 2.5, vy: Math.sin(ang) * 2.5, r: 4 })
    }
    eBullets.push({ x: b.x, y: b.y + b.h / 2, vx: (dx / dist) * 4, vy: (dy / dist) * 4, r: 6 })
  } else {
    // Phase 3: spiral barrage
    for (let k = 0; k < 3; k++) {
      const ang = b.t * 0.1 + k * (Math.PI * 2 / 3)
      eBullets.push({ x: b.x, y: b.y, vx: Math.cos(ang) * 3, vy: Math.sin(ang) * 3, r: 5 })
    }
  }
  play('shoot')
}

function update(dt) {
  // 星空
  for (const s of stars) {
    s.y += s.speed * dt
    if (s.y > H) { s.y = -2; s.x = Math.random() * W }
  }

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

  if (player.invuln > 0) player.invuln -= dt

  // 射击
  player.fireCd -= dt
  if (keys.shoot && player.fireCd <= 0) {
    player.fireCd = 8
    playerShoot()
  }

  // 炸弹
  if (keys.bomb) { keys.bomb = false; useBomb() }

  // 玩家子弹
  for (const b of pBullets) {
    b.x += b.vx * dt
    b.y += b.vy * dt
  }
  pBullets = pBullets.filter(b => b.y > -20 && b.x > -20 && b.x < W + 20)

  // 波次管理
  if (!waveActive) {
    betweenWave -= dt
    if (betweenWave <= 0) startWave()
  } else {
    const isBoss = wave.value % 5 === 0
    if (!isBoss) {
      spawnTimer -= dt
      if (spawnTimer <= 0 && waveEnemiesLeft > 0 && enemies.length < 10) {
        spawnTimer = Math.max(20, 50 - wave.value * 3)
        spawnEnemy()
        waveEnemiesLeft -= 3
      }
      if (waveEnemiesLeft <= 0 && enemies.length === 0) {
        waveActive = false
        wave.value++
        betweenWave = 90
      }
    }
  }

  // 敌人更新
  for (const e of enemies) {
    if (e.hp <= 0) continue
    if (e.hitFlash > 0) e.hitFlash -= dt
    e.t += dt
    if (e.type === 'scout') {
      e.y += e.vy * dt
    } else if (e.type === 'fighter') {
      e.y += e.vy * dt
      e.x += Math.sin(e.t * 0.05) * 1.5 * dt
      e.x = Math.max(20, Math.min(W - 20, e.x))
    } else { // gunner
      if (e.y < 80) e.y += e.vy * dt
      else {
        e.x += Math.sin(e.t * 0.03) * 1 * dt
        e.x = Math.max(30, Math.min(W - 30, e.x))
      }
    }
    // 射击
    if (e.y > 0 && e.y < H - 60) {
      e.shootCd -= dt
      if (e.shootCd <= 0) {
        e.shootCd = e.type === 'scout' ? 90 + Math.random() * 60 : e.type === 'fighter' ? 70 + Math.random() * 40 : 100
        enemyShoot(e)
      }
    }
    // 玩家子弹碰撞
    for (const b of pBullets) {
      if (b.dead) continue
      if (Math.abs(b.x - e.x) < (b.w + e.w) / 2 && Math.abs(b.y - e.y) < (b.h + e.h) / 2) {
        b.dead = true
        e.hp--
        e.hitFlash = 5
        play('hit')
        if (e.hp <= 0) {
          score.value += e.score
          spawnParticles(e.x, e.y, '#22d3ee', 10)
          play('pop')
          maybeDrop(e.x, e.y)
        }
      }
    }
    // 碰撞玩家
    if (player.invuln <= 0 && Math.abs(e.x - player.x) < (e.w + player.w) / 2 && Math.abs(e.y - player.y) < (e.h + player.h) / 2) {
      e.hp = 0
      hurtPlayer()
    }
  }
  pBullets = pBullets.filter(b => !b.dead)
  enemies = enemies.filter(e => e.hp > 0 && e.y < H + 40)

  // Boss
  if (boss) {
    if (boss.hitFlash > 0) boss.hitFlash -= dt
    boss.t += dt
    if (boss.entering) {
      boss.y += 1 * dt
      if (boss.y >= 70) { boss.entering = false; boss.y = 70 }
    } else {
      boss.x += boss.vx * dt
      if (boss.x < 60 || boss.x > W - 60) boss.vx *= -1
      boss.shootCd -= dt
      if (boss.shootCd <= 0) {
        const hpRatio = boss.hp / boss.maxHp
        boss.shootCd = hpRatio > 0.66 ? 45 : hpRatio > 0.33 ? 35 : 20
        bossShoot()
      }
    }
    // 玩家子弹打 Boss
    for (const b of pBullets) {
      if (b.dead) continue
      if (Math.abs(b.x - boss.x) < boss.w / 2 && Math.abs(b.y - boss.y) < boss.h / 2) {
        b.dead = true
        boss.hp--
        boss.hitFlash = 3
        bossHp.value = boss.hp
        if (boss.hp % 10 === 0) play('hit')
        if (boss.hp <= 0) {
          score.value += 1000 + wave.value * 100
          spawnParticles(boss.x, boss.y, '#22d3ee', 40)
          play('explode')
          boss = null
          bossHp.value = 0
          waveActive = false
          wave.value++
          betweenWave = 120
          // Boss 掉落
          drops.push({ type: 'P', x: W / 2 - 20, y: 100, bob: 0 })
          drops.push({ type: 'B', x: W / 2 + 20, y: 100, bob: 0 })
        }
      }
    }
    pBullets = pBullets.filter(b => !b.dead)
    // Boss 撞玩家
    if (boss && !boss.entering && player.invuln <= 0 &&
        Math.abs(boss.x - player.x) < (boss.w + player.w) / 2 &&
        Math.abs(boss.y - player.y) < (boss.h + player.h) / 2) {
      hurtPlayer()
    }
  }

  // 敌弹
  for (const b of eBullets) {
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (player.invuln <= 0 && Math.abs(b.x - player.x) < b.r + player.w / 2 - 2 && Math.abs(b.y - player.y) < b.r + player.h / 2 - 2) {
      b.dead = true
      hurtPlayer()
    }
  }
  eBullets = eBullets.filter(b => !b.dead && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20)

  // 掉落物
  for (const d of drops) {
    d.bob += dt * 0.1
    d.y += 1 * dt
    if (Math.abs(player.x - d.x) < 20 && Math.abs(player.y - d.y) < 20) {
      d.taken = true
      if (d.type === 'P') {
        power.value = Math.min(3, power.value + 1)
        play('coin')
      } else if (d.type === 'S') {
        shield = true
        play('select')
      } else if (d.type === 'B') {
        bombs.value = Math.min(5, bombs.value + 1)
        play('coin')
      }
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
}

function maybeDrop(x, y) {
  const r = Math.random()
  if (r < 0.12) drops.push({ type: 'P', x, y, bob: 0 })
  else if (r < 0.2) drops.push({ type: 'S', x, y, bob: 0 })
  else if (r < 0.28) drops.push({ type: 'B', x, y, bob: 0 })
}

function hurtPlayer() {
  if (shield) {
    shield = false
    player.invuln = 60
    play('block')
    return
  }
  lives.value--
  player.invuln = 120
  power.value = Math.max(1, power.value - 1)
  play('hit')
  spawnParticles(player.x, player.y, '#f87171', 12)
  if (lives.value <= 0) finish(false)
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // 太空背景
  ctx.fillStyle = '#050810'
  ctx.fillRect(0, 0, W, H)
  // 星星
  for (const s of stars) {
    ctx.globalAlpha = 0.3 + s.speed * 0.3
    ctx.fillStyle = '#fff'
    ctx.fillRect(s.x, s.y, s.size, s.size)
  }
  ctx.globalAlpha = 1

  // 掉落物
  for (const d of drops) {
    const by = d.y + Math.sin(d.bob) * 3
    ctx.save()
    const colors = { P: '#fbbf24', S: '#22d3ee', B: '#f87171' }
    ctx.shadowColor = colors[d.type]
    ctx.shadowBlur = 10
    ctx.fillStyle = colors[d.type]
    ctx.beginPath()
    ctx.arc(d.x, by, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#000'
    ctx.font = 'bold 11px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(d.type, d.x, by + 4)
    ctx.restore()
  }

  // 敌人
  for (const e of enemies) drawEnemy(e)

  // Boss
  if (boss) drawBoss()

  // 敌弹
  for (const b of eBullets) {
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
  for (const b of pBullets) {
    ctx.save()
    ctx.shadowColor = '#22d3ee'
    ctx.shadowBlur = 8
    ctx.fillStyle = '#67e8f9'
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

  // 波次提示
  if (!waveActive && betweenWave > 0 && status.value === 'running') {
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(0, H / 2 - 24, W, 48)
    ctx.fillStyle = '#22d3ee'
    ctx.font = 'bold 20px monospace'
    ctx.textAlign = 'center'
    const isBossNext = wave.value % 5 === 0
    ctx.fillText(isBossNext ? `⚠ BOSS 来袭 ⚠` : `第 ${wave.value} 波`, W / 2, H / 2 + 7)
  }
}

function drawPlayer() {
  const p = player
  if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) return
  const x = p.x
  const y = p.y
  ctx.save()
  // 引擎火焰
  ctx.fillStyle = '#fbbf24'
  ctx.globalAlpha = 0.7 + Math.random() * 0.3
  ctx.beginPath()
  ctx.moveTo(x - 4, y + 10)
  ctx.lineTo(x, y + 18 + Math.random() * 4)
  ctx.lineTo(x + 4, y + 10)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 1
  // 机身（三角形）
  ctx.shadowColor = '#22d3ee'
  ctx.shadowBlur = 10
  ctx.fillStyle = '#0891b2'
  ctx.beginPath()
  ctx.moveTo(x, y - 12)
  ctx.lineTo(x - 10, y + 8)
  ctx.lineTo(x - 4, y + 4)
  ctx.lineTo(x + 4, y + 4)
  ctx.lineTo(x + 10, y + 8)
  ctx.closePath()
  ctx.fill()
  // 驾驶舱
  ctx.fillStyle = '#67e8f9'
  ctx.beginPath()
  ctx.arc(x, y - 2, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // 护盾
  if (shield) {
    ctx.save()
    ctx.strokeStyle = '#22d3ee'
    ctx.shadowColor = '#22d3ee'
    ctx.shadowBlur = 12
    ctx.lineWidth = 2
    ctx.globalAlpha = 0.6 + Math.sin(Date.now() * 0.01) * 0.2
    ctx.beginPath()
    ctx.arc(x, y, 18, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

function drawEnemy(e) {
  const flash = e.hitFlash > 0
  const x = e.x
  const y = e.y
  ctx.save()
  if (flash) ctx.globalAlpha = 0.5
  if (e.type === 'scout') {
    ctx.fillStyle = '#f87171'
    ctx.beginPath()
    ctx.moveTo(x, y + 10)
    ctx.lineTo(x - 9, y - 8)
    ctx.lineTo(x + 9, y - 8)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fca5a5'
    ctx.fillRect(x - 3, y - 4, 6, 4)
  } else if (e.type === 'fighter') {
    ctx.fillStyle = '#a78bfa'
    ctx.beginPath()
    ctx.moveTo(x, y + 10)
    ctx.lineTo(x - 12, y - 6)
    ctx.lineTo(x - 6, y - 10)
    ctx.lineTo(x + 6, y - 10)
    ctx.lineTo(x + 12, y - 6)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#c4b5fd'
    ctx.beginPath()
    ctx.arc(x, y - 2, 4, 0, Math.PI * 2)
    ctx.fill()
  } else { // gunner
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(x - 14, y - 10, 28, 20)
    ctx.fillStyle = '#f59e0b'
    ctx.fillRect(x - 10, y - 14, 20, 6)
    ctx.fillStyle = '#7c2d12'
    ctx.fillRect(x - 4, y + 8, 8, 6)
    // 血条
    ctx.fillStyle = '#333'
    ctx.fillRect(x - 14, y - 18, 28, 3)
    ctx.fillStyle = '#4ade80'
    ctx.fillRect(x - 14, y - 18, 28 * (e.hp / 6), 3)
  }
  ctx.restore()
}

function drawBoss() {
  const b = boss
  const flash = b.hitFlash > 0
  ctx.save()
  if (flash) ctx.globalAlpha = 0.5
  // 主体
  ctx.shadowColor = '#f87171'
  ctx.shadowBlur = 16
  ctx.fillStyle = '#991b1b'
  ctx.beginPath()
  ctx.moveTo(b.x, b.y + b.h / 2)
  ctx.lineTo(b.x - b.w / 2, b.y)
  ctx.lineTo(b.x - b.w / 3, b.y - b.h / 2)
  ctx.lineTo(b.x + b.w / 3, b.y - b.h / 2)
  ctx.lineTo(b.x + b.w / 2, b.y)
  ctx.closePath()
  ctx.fill()
  // 装甲
  ctx.fillStyle = '#7f1d1d'
  ctx.fillRect(b.x - b.w / 3, b.y - b.h / 4, b.w * 2 / 3, b.h / 2)
  // 核心
  const hpRatio = b.hp / b.maxHp
  ctx.fillStyle = hpRatio > 0.33 ? '#fbbf24' : '#ef4444'
  ctx.shadowColor = ctx.fillStyle
  ctx.shadowBlur = 12
  ctx.beginPath()
  ctx.arc(b.x, b.y, 10, 0, Math.PI * 2)
  ctx.fill()
  // 炮管
  ctx.fillStyle = '#1f2937'
  ctx.fillRect(b.x - 20, b.y + b.h / 2 - 4, 6, 14)
  ctx.fillRect(b.x + 14, b.y + b.h / 2 - 4, 6, 14)
  ctx.restore()
}

function onKey(down, e) {
  const k = e.key.toLowerCase()
  if (k === 'arrowup' || k === 'w') keys.up = down
  if (k === 'arrowdown' || k === 's') keys.down = down
  if (k === 'arrowleft' || k === 'a') keys.left = down
  if (k === 'arrowright' || k === 'd') keys.right = down
  if (k === ' ' || k === 'z') { keys.shoot = down; if (down) e.preventDefault() }
  if (k === 'x' || k === 'b') { if (down) keys.bomb = true }
}
const onKeyDown = (e) => onKey(true, e)
const onKeyUp = (e) => onKey(false, e)

function onGlobalKey(e) {
  if (e.key === 'Enter') {
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
  }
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
    title="弹幕射击"
    :ratio="0.75"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#22d3ee"
    instructions="WASD / 方向键 移动 · 空格 / Z 射击（可按住）· X / B 炸弹清屏 · Enter 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip gs-chip--life">生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span>
      <span class="gs-chip">火力 <b>{{ power }}/3</b></span>
      <span class="gs-chip">炸弹 <b>{{ bombs }}</b></span>
      <span class="gs-chip">波次 <b>{{ wave }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>竖版弹幕射击，躲避敌弹、击杀敌人。每 5 波出现 Boss，多阶段弹幕。3 条命，被击中扣命并降火力。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>WASD</kbd> / 方向键 移动</li>
          <li><kbd>空格</kbd> / <kbd>Z</kbd> 射击（按住连射）</li>
          <li><kbd>X</kbd> / <kbd>B</kbd> 炸弹（清屏+消弹）</li>
        </ul>
        <h3>道具</h3>
        <ul>
          <li><b style="color:#fbbf24">P</b> 火力提升（最高 3 级散射）</li>
          <li><b style="color:#22d3ee">S</b> 护盾（抵挡一次伤害）</li>
          <li><b style="color:#f87171">B</b> 炸弹 +1</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🚀</div>
          <h2 class="gs-title">弹幕射击</h2>
          <p class="gs-sub">竖版 Shmup · Boss 战</p>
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
