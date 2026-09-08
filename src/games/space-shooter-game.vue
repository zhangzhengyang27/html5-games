<script setup>
/**
 * 太空射击 — 太空射击 + 资源管理
 * 纯 Canvas：惯性飞行、氧气/燃料/星币资源系统、波次间升级商店、小行星/敌机/Boss、护盾系统。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:space-shooter-game-best'
const W = 480
const H = 360

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const coins = ref(0)
const wave = ref(1)
const oxygen = ref(100)
const fuel = ref(100)
const shield = ref(3)
const status = ref('idle')
const newRecord = ref(false)
const shopOpen = ref(false)

let ctx = null
let raf = 0
let lastTs = 0
let player = null
let pBullets = []
let eBullets = []
let asteroids = []
let fighters = []
let boss = null
let drops = []
let particles = []
let stars = []
let keys = { up: false, down: false, left: false, right: false, shoot: false }
let spawnTimer = 0
let waveEnemiesLeft = 0
let waveActive = false
let betweenWave = 0
let upgrades = { damage: 1, fireRate: 1, shieldCap: 3, oxygenCap: 100 }
let _shopSelection = 0
let oxygenAccum = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function fullReset() {
  score.value = 0
  coins.value = 0
  wave.value = 1
  newRecord.value = false
  upgrades = { damage: 1, fireRate: 1, shieldCap: 3, oxygenCap: 100 }
  oxygen.value = 100
  fuel.value = 100
  shield.value = 3
  shopOpen.value = false
  player = {
    x: W / 2, y: H / 2, vx: 0, vy: 0,
    angle: -Math.PI / 2, w: 20, h: 20,
    fireCd: 0, invuln: 0, thrusting: false,
  }
  pBullets = []
  eBullets = []
  asteroids = []
  fighters = []
  boss = null
  drops = []
  particles = []
  stars = []
  for (let i = 0; i < 80; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, speed: 0.2 + Math.random() * 1.5, size: Math.random() * 1.5 + 0.5 })
  }
  spawnTimer = 0
  waveEnemiesLeft = 0
  waveActive = false
  betweenWave = 60
  oxygenAccum = 0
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
  const isBoss = wave.value % 3 === 0
  if (isBoss) {
    spawnBoss()
    waveEnemiesLeft = 1
  } else {
    waveEnemiesLeft = 6 + wave.value * 2
    spawnTimer = 0
  }
}

function spawnAsteroid() {
  const side = Math.floor(Math.random() * 4)
  let x, y, vx, vy
  const speed = 0.5 + Math.random() * 1 + wave.value * 0.05
  if (side === 0) { x = -30; y = Math.random() * H; vx = speed; vy = (Math.random() - 0.5) * speed }
  else if (side === 1) { x = W + 30; y = Math.random() * H; vx = -speed; vy = (Math.random() - 0.5) * speed }
  else if (side === 2) { x = Math.random() * W; y = -30; vx = (Math.random() - 0.5) * speed; vy = speed }
  else { x = Math.random() * W; y = H + 30; vx = (Math.random() - 0.5) * speed; vy = -speed }
  const size = 1 + Math.floor(Math.random() * 2) // 1=small, 2=medium, 3=large
  const r = size === 1 ? 12 : size === 2 ? 20 : 30
  const verts = []
  const n = 7 + Math.floor(Math.random() * 4)
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2
    const rr = r * (0.7 + Math.random() * 0.5)
    verts.push({ x: Math.cos(ang) * rr, y: Math.sin(ang) * rr })
  }
  asteroids.push({ x, y, vx, vy, r, size, verts, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 0.03, hp: size, hitFlash: 0 })
}

function spawnFighter() {
  const side = Math.random() < 0.5 ? -30 : W + 30
  const x = side
  const y = 40 + Math.random() * (H - 80)
  fighters.push({
    x, y, vx: 0, vy: 0, w: 18, h: 18,
    hp: 3 + Math.floor(wave.value / 2), shootCd: 60 + Math.random() * 40,
    hitFlash: 0, t: 0, score: 150,
  })
}

function spawnBoss() {
  const hp = 40 + wave.value * 12
  boss = {
    x: W / 2, y: -80, w: 90, h: 50,
    hp, maxHp: hp, vx: 1, vy: 0.3,
    t: 0, shootCd: 40, entering: true, hitFlash: 0, phase: 0,
  }
  play('explode')
}

function spawnParticles(x, y, color, count = 6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2
    const s = 1 + Math.random() * 3
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 15 + Math.random() * 20, color })
  }
}

function maybeDrop(x, y, forceType) {
  const r = Math.random()
  let type = forceType
  if (!type) {
    if (r < 0.25) type = 'oxygen'
    else if (r < 0.45) type = 'fuel'
    else if (r < 0.6) type = 'coin'
    else return
  }
  drops.push({ type, x, y, vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5, bob: Math.random() * 6, life: 600 })
}

function update(dt) {
  if (shopOpen.value) return

  // 星空
  for (const s of stars) {
    s.x -= s.speed * dt * 0.3
    if (s.x < 0) { s.x = W; s.y = Math.random() * H }
  }

  // 玩家惯性移动
  player.thrusting = false
  const accel = 0.12
  if (fuel.value > 0) {
    if (keys.up) { player.vy -= accel * dt; player.thrusting = true }
    if (keys.down) { player.vy += accel * dt; player.thrusting = true }
    if (keys.left) { player.vx -= accel * dt; player.thrusting = true }
    if (keys.right) { player.vx += accel * dt; player.thrusting = true }
  }
  // 燃料消耗
  if (player.thrusting) {
    fuel.value = Math.max(0, fuel.value - 0.08 * dt)
  }
  // 摩擦力
  player.vx *= Math.pow(0.98, dt)
  player.vy *= Math.pow(0.98, dt)
  const maxSpeed = 4
  const sp = Math.sqrt(player.vx * player.vx + player.vy * player.vy)
  if (sp > maxSpeed) { player.vx = (player.vx / sp) * maxSpeed; player.vy = (player.vy / sp) * maxSpeed }
  player.x += player.vx * dt
  player.y += player.vy * dt
  // 边界环绕
  if (player.x < -10) player.x = W + 10
  if (player.x > W + 10) player.x = -10
  if (player.y < -10) player.y = H + 10
  if (player.y > H + 10) player.y = -10
  // 朝向
  if (sp > 0.3) player.angle = Math.atan2(player.vy, player.vx)

  if (player.invuln > 0) player.invuln -= dt

  // 氧气消耗
  oxygenAccum += dt
  if (oxygenAccum >= 30) {
    oxygenAccum = 0
    oxygen.value = Math.max(0, oxygen.value - 1)
    if (oxygen.value <= 0) {
      hurtPlayer(2)
      oxygen.value = 10 // 给一点缓冲
    }
  }

  // 射击
  player.fireCd -= dt
  if (keys.shoot && player.fireCd <= 0) {
    player.fireCd = Math.max(4, 14 - upgrades.fireRate * 2)
    const dmg = upgrades.damage
    const bx = player.x + Math.cos(player.angle) * 14
    const by = player.y + Math.sin(player.angle) * 14
    pBullets.push({ x: bx, y: by, vx: Math.cos(player.angle) * 7, vy: Math.sin(player.angle) * 7, w: 4, h: 4, dmg })
    play('shoot')
  }

  // 玩家子弹
  for (const b of pBullets) {
    b.x += b.vx * dt
    b.y += b.vy * dt
  }
  pBullets = pBullets.filter(b => b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20)

  // 波次管理
  if (!waveActive) {
    betweenWave -= dt
    if (betweenWave <= 0) {
      startWave()
    }
  } else {
    const isBoss = wave.value % 3 === 0
    if (!isBoss) {
      spawnTimer -= dt
      if (spawnTimer <= 0 && waveEnemiesLeft > 0) {
        spawnTimer = Math.max(25, 55 - wave.value * 3)
        if (Math.random() < 0.6) spawnAsteroid()
        else if (wave.value >= 2) spawnFighter()
        else spawnAsteroid()
        waveEnemiesLeft--
      }
      if (waveEnemiesLeft <= 0 && asteroids.length === 0 && fighters.length === 0) {
        waveActive = false
        wave.value++
        coins.value += 10 + wave.value * 2
        shopOpen.value = true
        _shopSelection = 0
        play('score')
      }
    }
  }

  // 小行星
  for (const a of asteroids) {
    if (a.hp <= 0) continue
    if (a.hitFlash > 0) a.hitFlash -= dt
    a.x += a.vx * dt
    a.y += a.vy * dt
    a.rot += a.rotSpeed * dt
    // 环绕
    if (a.x < -50) a.x = W + 50
    if (a.x > W + 50) a.x = -50
    if (a.y < -50) a.y = H + 50
    if (a.y > H + 50) a.y = -50
    // 子弹碰撞
    for (const b of pBullets) {
      if (b.dead) continue
      const dx = b.x - a.x, dy = b.y - a.y
      if (dx * dx + dy * dy < a.r * a.r) {
        b.dead = true
        a.hp -= b.dmg
        a.hitFlash = 5
        play('hit')
        if (a.hp <= 0) {
          score.value += a.size * 50
          spawnParticles(a.x, a.y, '#94a3b8', 12)
          play('pop')
          // 分裂
          if (a.size > 1) {
            for (let i = 0; i < 2; i++) {
              const na = { ...a, size: a.size - 1, r: a.r * 0.65, hp: a.size - 1, x: a.x + (Math.random() - 0.5) * 10, y: a.y + (Math.random() - 0.5) * 10, vx: a.vx + (Math.random() - 0.5) * 1.5, vy: a.vy + (Math.random() - 0.5) * 1.5 }
              na.verts = a.verts.map(v => ({ ...v }))
              asteroids.push(na)
            }
          }
          maybeDrop(a.x, a.y)
        }
      }
    }
    // 撞玩家
    if (player.invuln <= 0) {
      const dx = player.x - a.x, dy = player.y - a.y
      if (dx * dx + dy * dy < (a.r + 8) * (a.r + 8)) {
        a.hp = 0
        spawnParticles(a.x, a.y, '#94a3b8', 10)
        hurtPlayer(1)
      }
    }
  }
  pBullets = pBullets.filter(b => !b.dead)
  asteroids = asteroids.filter(a => a.hp > 0)

  // 敌机
  for (const f of fighters) {
    if (f.hp <= 0) continue
    if (f.hitFlash > 0) f.hitFlash -= dt
    f.t += dt
    const dx = player.x - f.x
    const dy = player.y - f.y
    const dist = Math.sqrt(dx * dx + dy * dy) || 1
    // 追击但保持距离
    if (dist > 120) { f.vx = (dx / dist) * 1.5; f.vy = (dy / dist) * 1.5 }
    else if (dist < 80) { f.vx = -(dx / dist) * 1; f.vy = -(dy / dist) * 1 }
    else { f.vx *= 0.95; f.vy *= 0.95 }
    f.x += f.vx * dt
    f.y += f.vy * dt
    f.x = Math.max(10, Math.min(W - 10, f.x))
    f.y = Math.max(10, Math.min(H - 10, f.y))
    // 射击
    f.shootCd -= dt
    if (f.shootCd <= 0 && dist < 300) {
      f.shootCd = 70 + Math.random() * 30
      eBullets.push({ x: f.x, y: f.y, vx: (dx / dist) * 3, vy: (dy / dist) * 3, r: 4 })
      play('shoot')
    }
    // 子弹碰撞
    for (const b of pBullets) {
      if (b.dead) continue
      if (Math.abs(b.x - f.x) < (b.w + f.w) / 2 && Math.abs(b.y - f.y) < (b.h + f.h) / 2) {
        b.dead = true
        f.hp -= b.dmg
        f.hitFlash = 5
        play('hit')
        if (f.hp <= 0) {
          score.value += f.score
          coins.value += 3
          spawnParticles(f.x, f.y, '#f87171', 12)
          play('pop')
          maybeDrop(f.x, f.y)
        }
      }
    }
    // 撞玩家
    if (player.invuln <= 0 && Math.abs(f.x - player.x) < (f.w + player.w) / 2 && Math.abs(f.y - player.y) < (f.h + player.h) / 2) {
      f.hp = 0
      spawnParticles(f.x, f.y, '#f87171', 10)
      hurtPlayer(1)
    }
  }
  pBullets = pBullets.filter(b => !b.dead)
  fighters = fighters.filter(f => f.hp > 0)

  // Boss
  if (boss) {
    if (boss.hitFlash > 0) boss.hitFlash -= dt
    boss.t += dt
    if (boss.entering) {
      boss.y += 0.8 * dt
      if (boss.y >= 80) { boss.entering = false; boss.y = 80 }
    } else {
      boss.x += boss.vx * dt
      if (boss.x < 70 || boss.x > W - 70) boss.vx *= -1
      boss.y = 80 + Math.sin(boss.t * 0.03) * 20
      boss.shootCd -= dt
      if (boss.shootCd <= 0) {
        const hpRatio = boss.hp / boss.maxHp
        boss.shootCd = hpRatio > 0.5 ? 35 : 20
        // 多方向弹幕
        const n = hpRatio > 0.5 ? 5 : 8
        const dx = player.x - boss.x
        const dy = player.y - boss.y
        const baseAng = Math.atan2(dy, dx)
        for (let i = 0; i < n; i++) {
          const ang = baseAng + (i - (n - 1) / 2) * 0.25
          eBullets.push({ x: boss.x, y: boss.y + boss.h / 2, vx: Math.cos(ang) * 2.8, vy: Math.sin(ang) * 2.8, r: 5 })
        }
        play('shoot')
      }
    }
    // 子弹打 Boss
    for (const b of pBullets) {
      if (b.dead) continue
      if (Math.abs(b.x - boss.x) < boss.w / 2 && Math.abs(b.y - boss.y) < boss.h / 2) {
        b.dead = true
        boss.hp -= b.dmg
        boss.hitFlash = 3
        if (boss.hp % 8 === 0) play('hit')
        if (boss.hp <= 0) {
          score.value += 800 + wave.value * 100
          coins.value += 20
          spawnParticles(boss.x, boss.y, '#818cf8', 40)
          play('explode')
          // Boss 掉落
          maybeDrop(boss.x - 20, boss.y, 'oxygen')
          maybeDrop(boss.x + 20, boss.y, 'fuel')
          drops.push({ type: 'coin', x: boss.x, y: boss.y, vx: 0, vy: 0, bob: 0, life: 600, big: true })
          boss = null
          waveActive = false
          wave.value++
          shopOpen.value = true
          _shopSelection = 0
        }
      }
    }
    pBullets = pBullets.filter(b => !b.dead)
    // Boss 撞玩家
    if (boss && !boss.entering && player.invuln <= 0 &&
        Math.abs(boss.x - player.x) < (boss.w + player.w) / 2 &&
        Math.abs(boss.y - player.y) < (boss.h + player.h) / 2) {
      hurtPlayer(2)
    }
  }

  // 敌弹
  for (const b of eBullets) {
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (player.invuln <= 0 && Math.abs(b.x - player.x) < b.r + 8 && Math.abs(b.y - player.y) < b.r + 8) {
      b.dead = true
      hurtPlayer(1)
    }
  }
  eBullets = eBullets.filter(b => !b.dead && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20)

  // 掉落物
  for (const d of drops) {
    d.bob += dt * 0.08
    d.x += d.vx * dt
    d.y += d.vy * dt
    d.life -= dt
    if (Math.abs(player.x - d.x) < 20 && Math.abs(player.y - d.y) < 20) {
      d.taken = true
      if (d.type === 'oxygen') { oxygen.value = Math.min(upgrades.oxygenCap, oxygen.value + 25); play('eat') }
      else if (d.type === 'fuel') { fuel.value = Math.min(100, fuel.value + 30); play('eat') }
      else if (d.type === 'coin') { coins.value += d.big ? 10 : 3; score.value += d.big ? 100 : 20; play('coin') }
    }
  }
  drops = drops.filter(d => !d.taken && d.life > 0)

  // 粒子
  for (const p of particles) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt
  }
  particles = particles.filter(p => p.life > 0)
}

function hurtPlayer(amount) {
  if (player.invuln > 0) return
  if (shield.value > 0) {
    shield.value = Math.max(0, shield.value - amount)
    play('block')
  } else {
    // 没有护盾直接游戏结束（太空环境）
    finish(false)
    return
  }
  player.invuln = 90
  spawnParticles(player.x, player.y, '#818cf8', 10)
  play('hit')
}

// ─── 商店 ───
const SHOP_ITEMS = [
  { key: 'damage', name: '伤害提升', desc: '子弹伤害 +1', cost: 15, max: 5 },
  { key: 'fireRate', name: '射速提升', desc: '射击间隔缩短', cost: 15, max: 5 },
  { key: 'shieldCap', name: '护盾容量', desc: '最大护盾 +1 并回满', cost: 20, max: 8 },
  { key: 'oxygenCap', name: '氧气容量', desc: '最大氧气 +25 并回满', cost: 15, max: 200 },
]
const SHOP_REPAIR = { key: 'repair', name: '全面补给', desc: '氧气/燃料/护盾回满', cost: 10 }

function buyShop(index) {
  let item
  if (index < SHOP_ITEMS.length) item = SHOP_ITEMS[index]
  else item = SHOP_REPAIR
  const cost = item.cost + (upgrades[item.key] || 0) * 5
  if (coins.value < cost) { play('error'); return }
  if (item.key !== 'repair' && upgrades[item.key] >= item.max) { play('error'); return }
  coins.value -= cost
  play('select')
  if (item.key === 'repair') {
    oxygen.value = upgrades.oxygenCap
    fuel.value = 100
    shield.value = upgrades.shieldCap
  } else if (item.key === 'shieldCap') {
    upgrades.shieldCap++
    shield.value = upgrades.shieldCap
  } else if (item.key === 'oxygenCap') {
    upgrades.oxygenCap += 25
    oxygen.value = upgrades.oxygenCap
  } else {
    upgrades[item.key]++
  }
}

function closeShop() {
  shopOpen.value = false
  betweenWave = 60
  play('click')
}

function onShopKey(e) {
  if (!shopOpen.value) return
  const k = e.key
  if (k >= '1' && k <= '4') {
    buyShop(parseInt(k) - 1)
  } else if (k === '5') {
    buyShop(4)
  } else if (k === 'Enter' || k === ' ') {
    e.preventDefault()
    closeShop()
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  // 太空背景
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a0a1a')
  bg.addColorStop(1, '#050510')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // 星星
  for (const s of stars) {
    ctx.globalAlpha = 0.3 + s.speed * 0.4
    ctx.fillStyle = '#fff'
    ctx.fillRect(s.x, s.y, s.size, s.size)
  }
  ctx.globalAlpha = 1

  // 掉落物
  for (const d of drops) drawDrop(d)

  // 小行星
  for (const a of asteroids) drawAsteroid(a)

  // 敌机
  for (const f of fighters) drawFighter(f)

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
    ctx.shadowColor = '#818cf8'
    ctx.shadowBlur = 8
    ctx.fillStyle = '#a5b4fc'
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.w / 2, 0, Math.PI * 2)
    ctx.fill()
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

  // 资源条（画布内底部）
  drawResourceBars()

  // 波次提示
  if (!waveActive && !shopOpen.value && betweenWave > 0 && status.value === 'running') {
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(0, H / 2 - 20, W, 40)
    ctx.fillStyle = '#818cf8'
    ctx.font = 'bold 18px monospace'
    ctx.textAlign = 'center'
    const isBossNext = wave.value % 3 === 0
    ctx.fillText(isBossNext ? `⚠ BOSS 波次 ⚠` : `第 ${wave.value} 波`, W / 2, H / 2 + 6)
  }

  // 商店
  if (shopOpen.value) drawShop()
}

function drawResourceBars() {
  const barW = 100
  const barH = 6
  const x = 8
  let y = H - 8
  // 氧气
  y -= barH + 2
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fillRect(x, y, barW, barH)
  ctx.fillStyle = '#22d3ee'
  ctx.fillRect(x, y, barW * (oxygen.value / upgrades.oxygenCap), barH)
  ctx.fillStyle = '#fff'
  ctx.font = '8px monospace'
  ctx.textAlign = 'left'
  ctx.fillText(`O2 ${Math.floor(oxygen.value)}`, x + barW + 4, y + barH - 1)
  // 燃料
  y -= barH + 2
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fillRect(x, y, barW, barH)
  ctx.fillStyle = '#fbbf24'
  ctx.fillRect(x, y, barW * (fuel.value / 100), barH)
  ctx.fillStyle = '#fff'
  ctx.fillText(`燃料 ${Math.floor(fuel.value)}`, x + barW + 4, y + barH - 1)
}

function drawShop() {
  ctx.fillStyle = 'rgba(5,5,16,0.92)'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#818cf8'
  ctx.font = 'bold 20px monospace'
  ctx.textAlign = 'center'
  ctx.fillText('⚙ 升级商店 ⚙', W / 2, 36)
  ctx.fillStyle = '#fbbf24'
  ctx.font = '12px monospace'
  ctx.fillText(`星币: ${coins.value}`, W / 2, 56)

  const items = [...SHOP_ITEMS, SHOP_REPAIR]
  const boxW = W - 40
  const boxH = 36
  const startY = 72
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const y = startY + i * (boxH + 6)
    const cost = item.key === 'repair' ? item.cost : item.cost + (upgrades[item.key] || 0) * 5
    const maxed = item.key !== 'repair' && upgrades[item.key] >= item.max
    const canAfford = coins.value >= cost && !maxed
    ctx.fillStyle = canAfford ? 'rgba(129,140,248,0.15)' : 'rgba(255,255,255,0.03)'
    ctx.strokeStyle = canAfford ? '#818cf8' : 'rgba(255,255,255,0.1)'
    ctx.lineWidth = 1
    ctx.fillRect(20, y, boxW, boxH)
    ctx.strokeRect(20, y, boxW, boxH)
    ctx.fillStyle = canAfford ? '#fff' : '#666'
    ctx.font = 'bold 11px monospace'
    ctx.textAlign = 'left'
    const lvl = item.key === 'repair' ? '' : ` [${upgrades[item.key] || 0}/${item.max}]`
    ctx.fillText(`${i + 1}. ${item.name}${lvl}`, 28, y + 14)
    ctx.font = '9px monospace'
    ctx.fillStyle = canAfford ? '#aaa' : '#555'
    ctx.fillText(item.desc, 28, y + 28)
    ctx.textAlign = 'right'
    ctx.font = 'bold 12px monospace'
    ctx.fillStyle = maxed ? '#4ade80' : canAfford ? '#fbbf24' : '#666'
    ctx.fillText(maxed ? 'MAX' : `${cost} ★`, W - 28, y + 22)
  }
  ctx.fillStyle = '#818cf8'
  ctx.font = '11px monospace'
  ctx.textAlign = 'center'
  ctx.fillText('按 1-5 购买 · Enter/空格 开始下一波', W / 2, H - 16)
}

function drawPlayer() {
  const p = player
  if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) return
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(p.angle + Math.PI / 2)
  // 引擎火焰
  if (p.thrusting && fuel.value > 0) {
    ctx.fillStyle = '#fbbf24'
    ctx.globalAlpha = 0.7 + Math.random() * 0.3
    ctx.beginPath()
    ctx.moveTo(-4, 8)
    ctx.lineTo(0, 16 + Math.random() * 6)
    ctx.lineTo(4, 8)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1
  }
  // 机身
  ctx.shadowColor = '#818cf8'
  ctx.shadowBlur = 10
  ctx.fillStyle = '#4f46e5'
  ctx.beginPath()
  ctx.moveTo(0, -12)
  ctx.lineTo(-9, 8)
  ctx.lineTo(-4, 5)
  ctx.lineTo(0, 7)
  ctx.lineTo(4, 5)
  ctx.lineTo(9, 8)
  ctx.closePath()
  ctx.fill()
  // 驾驶舱
  ctx.fillStyle = '#a5b4fc'
  ctx.beginPath()
  ctx.arc(0, -2, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // 护盾环
  if (shield.value > 0) {
    ctx.save()
    ctx.strokeStyle = '#818cf8'
    ctx.shadowColor = '#818cf8'
    ctx.shadowBlur = 8
    ctx.lineWidth = 1.5
    ctx.globalAlpha = 0.4 + (shield.value / upgrades.shieldCap) * 0.3
    ctx.beginPath()
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

function drawAsteroid(a) {
  ctx.save()
  ctx.translate(a.x, a.y)
  ctx.rotate(a.rot)
  ctx.fillStyle = a.hitFlash > 0 ? '#fff' : '#475569'
  ctx.strokeStyle = '#64748b'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(a.verts[0].x, a.verts[0].y)
  for (let i = 1; i < a.verts.length; i++) ctx.lineTo(a.verts[i].x, a.verts[i].y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  // 陨石坑
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  ctx.beginPath()
  ctx.arc(-a.r * 0.2, -a.r * 0.1, a.r * 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawFighter(f) {
  const flash = f.hitFlash > 0
  ctx.save()
  ctx.translate(f.x, f.y)
  const ang = Math.atan2(player.y - f.y, player.x - f.x)
  ctx.rotate(ang + Math.PI / 2)
  ctx.fillStyle = flash ? '#fff' : '#dc2626'
  ctx.shadowColor = '#dc2626'
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.moveTo(0, -10)
  ctx.lineTo(-8, 8)
  ctx.lineTo(0, 4)
  ctx.lineTo(8, 8)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = flash ? '#fff' : '#fca5a5'
  ctx.beginPath()
  ctx.arc(0, -2, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawBoss() {
  const b = boss
  const flash = b.hitFlash > 0
  ctx.save()
  if (flash) ctx.globalAlpha = 0.5
  ctx.shadowColor = '#818cf8'
  ctx.shadowBlur = 16
  ctx.fillStyle = '#3730a3'
  ctx.beginPath()
  ctx.moveTo(b.x, b.y + b.h / 2)
  ctx.lineTo(b.x - b.w / 2, b.y + b.h / 4)
  ctx.lineTo(b.x - b.w / 3, b.y - b.h / 2)
  ctx.lineTo(b.x + b.w / 3, b.y - b.h / 2)
  ctx.lineTo(b.x + b.w / 2, b.y + b.h / 4)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#312e81'
  ctx.fillRect(b.x - b.w / 3, b.y - b.h / 4, b.w * 2 / 3, b.h / 2)
  // 核心
  const hpRatio = b.hp / b.maxHp
  ctx.fillStyle = hpRatio > 0.33 ? '#a5b4fc' : '#ef4444'
  ctx.shadowColor = ctx.fillStyle
  ctx.shadowBlur = 14
  ctx.beginPath()
  ctx.arc(b.x, b.y, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // Boss 血条
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(W / 2 - 100, 8, 200, 8)
  ctx.fillStyle = '#818cf8'
  ctx.fillRect(W / 2 - 100, 8, 200 * (b.hp / b.maxHp), 8)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1
  ctx.strokeRect(W / 2 - 100, 8, 200, 8)
}

function drawDrop(d) {
  const by = d.y + Math.sin(d.bob) * 3
  ctx.save()
  const colors = { oxygen: '#22d3ee', fuel: '#fbbf24', coin: '#fbbf24' }
  ctx.shadowColor = colors[d.type]
  ctx.shadowBlur = 8
  if (d.type === 'oxygen') {
    ctx.fillStyle = '#0e7490'
    ctx.fillRect(d.x - 6, by - 8, 12, 16)
    ctx.fillStyle = '#22d3ee'
    ctx.fillRect(d.x - 4, by - 6, 8, 12)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 7px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('O2', d.x, by + 2)
  } else if (d.type === 'fuel') {
    ctx.fillStyle = '#92400e'
    ctx.fillRect(d.x - 6, by - 7, 12, 14)
    ctx.fillStyle = '#fbbf24'
    ctx.fillRect(d.x - 4, by - 5, 8, 10)
    ctx.fillStyle = '#000'
    ctx.font = 'bold 8px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('F', d.x, by + 2)
  } else {
    ctx.fillStyle = d.big ? '#fde68a' : '#fbbf24'
    ctx.beginPath()
    ctx.arc(d.x, by, d.big ? 10 : 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#92400e'
    ctx.font = `bold ${d.big ? 10 : 8}px monospace`
    ctx.textAlign = 'center'
    ctx.fillText('★', d.x, by + 3)
  }
  ctx.restore()
}

function onKey(down, e) {
  const k = e.key.toLowerCase()
  if (k === 'arrowup' || k === 'w') keys.up = down
  if (k === 'arrowdown' || k === 's') keys.down = down
  if (k === 'arrowleft' || k === 'a') keys.left = down
  if (k === 'arrowright' || k === 'd') keys.right = down
  if (k === ' ') { keys.shoot = down; if (down) e.preventDefault() }
}
const onKeyDown = (e) => { onKey(true, e); onShopKey(e) }
const onKeyUp = (e) => onKey(false, e)

function onGlobalKey(e) {
  if (e.key === 'Enter') {
    if (shopOpen.value) { closeShop(); return }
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
    title="太空射击"
    :ratio="1.33"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#818cf8"
    instructions="WASD / 方向键 惯性飞行 · 空格 射击 · 波次间 1-5 升级 · Enter 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">得分 <b>{{ score }}</b></span>
      <span class="gs-chip gs-chip--accent">最高 <b>{{ best }}</b></span>
      <span class="gs-chip">护盾 <b>{{ shield }}/{{ upgrades.shieldCap }}</b></span>
      <span class="gs-chip">星币 <b>{{ coins }}</b></span>
      <span class="gs-chip">波次 <b>{{ wave }}</b></span>
    </template>

    <canvas ref="canvasRef" class="game-canvas" />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>太空射击+资源管理。管理氧气、燃料和护盾，击杀小行星与敌机，每 3 波挑战 Boss。波次间用星币升级。</p>
        <h3>操作</h3>
        <ul>
          <li><kbd>WASD</kbd> / 方向键 惯性飞行（消耗燃料）</li>
          <li><kbd>空格</kbd> 射击</li>
          <li>商店中按 <kbd>1</kbd>-<kbd>5</kbd> 购买升级</li>
        </ul>
        <h3>资源</h3>
        <ul>
          <li><b style="color:#22d3ee">氧气</b>：随时间消耗，归零扣护盾</li>
          <li><b style="color:#fbbf24">燃料</b>：移动消耗，拾取补充</li>
          <li><b style="color:#818cf8">护盾</b>：被击中先扣护盾，归零即死</li>
          <li><b style="color:#fbbf24">星币</b>：击杀获得，用于升级</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🌌</div>
          <h2 class="gs-title">太空射击</h2>
          <p class="gs-sub">资源管理 · 升级商店 · Boss 战</p>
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
          <h2 class="gs-title gs-title--lose">飞船损毁</h2>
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
