<template>
  <GameShell
    title="坦克大战"
    :ratio="1"
    :show-restart="status !== 'idle'"
    accent="#f59e0b"
    instructions="方向键移动 · 空格开火 · 触屏用左下方向键 + 右下开火键"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >分数 <b>{{ score }}</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >波次 <b>{{ wave }}</b></span
      >
      <span class="gs-chip"
        >最高 <b>{{ best }}</b></span
      >
      <span class="gs-chip gs-chip--life"
        >生命 <b>{{ '♥'.repeat(lives) || '—' }}</b></span
      >
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" />
      <!-- 触屏虚拟按键：左下方向键 + 右下开火（仅触屏设备显示） -->
      <div class="touch-controls" aria-label="触屏操作按键">
        <div class="dpad" aria-label="移动方向">
          <button
            type="button"
            class="tc-btn dpad-up"
            aria-label="向上"
            @pointerdown.prevent="pressKey('up', true)"
            @pointerup="pressKey('up', false)"
            @pointercancel="pressKey('up', false)"
            @pointerleave="pressKey('up', false)"
          >
            ↑
          </button>
          <button
            type="button"
            class="tc-btn dpad-left"
            aria-label="向左"
            @pointerdown.prevent="pressKey('left', true)"
            @pointerup="pressKey('left', false)"
            @pointercancel="pressKey('left', false)"
            @pointerleave="pressKey('left', false)"
          >
            ←
          </button>
          <button
            type="button"
            class="tc-btn dpad-down"
            aria-label="向下"
            @pointerdown.prevent="pressKey('down', true)"
            @pointerup="pressKey('down', false)"
            @pointercancel="pressKey('down', false)"
            @pointerleave="pressKey('down', false)"
          >
            ↓
          </button>
          <button
            type="button"
            class="tc-btn dpad-right"
            aria-label="向右"
            @pointerdown.prevent="pressKey('right', true)"
            @pointerup="pressKey('right', false)"
            @pointercancel="pressKey('right', false)"
            @pointerleave="pressKey('right', false)"
          >
            →
          </button>
        </div>
        <button
          type="button"
          class="fire-btn"
          aria-label="开火"
          @pointerdown.prevent="pressKey('shoot', true)"
          @pointerup="pressKey('shoot', false)"
          @pointercancel="pressKey('shoot', false)"
          @pointerleave="pressKey('shoot', false)"
        >
          <span class="fire-btn-label">FIRE</span>
        </button>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>操作</h3>
        <ul>
          <li><kbd>←↑↓→</kbd> 移动并转向</li>
          <li><kbd>空格</kbd> 开火</li>
          <li>触屏：左下方向键 + 右下 FIRE 键</li>
        </ul>
        <h3>规则</h3>
        <p>
          红砖墙可击破，灰钢墙不可破。消灭本波全部敌坦进入下一波，敌方更多更快。被击中扣一条命。
        </p>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🛡️</div>
          <h2 class="gs-title">坦克大战</h2>
          <p class="gs-sub">经典 Battle City · 波次生存</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">基地失守</h2>
          <p class="gs-score">
            得分 <b>{{ score }}</b> · 第 {{ wave }} 波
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

const BEST_KEY = 'h5g:special-tank-battle-best'
const canvasRef = ref(null)
const lives = ref(3)
const score = ref(0)
const wave = ref(1)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)

let ctx = null
let lastTime = 0
let player = null
let enemies = []
let bullets = []
let walls = []
let keys = { left: false, right: false, up: false, down: false, shoot: false }
let shootCooldown = 0
const { startLoop, registerTargetEvent } = useAnimationLoop({ pauseWhenHidden: true })

const size = 560
const cell = 40
const directions = {
  up: { x: 0, y: -1, angle: -Math.PI / 2 },
  down: { x: 0, y: 1, angle: Math.PI / 2 },
  left: { x: -1, y: 0, angle: Math.PI },
  right: { x: 1, y: 0, angle: 0 },
}
const mapRows = [
  '##############',
  '#....B....B..#',
  '#.##....##...#',
  '#....SS......#',
  '#..B.....B...#',
  '#....####....#',
  '#............#',
  '#..B......B..#',
  '#......SS....#',
  '#...##....##.#',
  '#..B....B....#',
  '#............#',
  '##############',
  '##############',
]
const SPAWNS = [
  [10.5, 2.5, '#fb7185'],
  [7.5, 6.5, '#f59e0b'],
  [11.5, 9.5, '#a78bfa'],
  [2.5, 2.5, '#f472b6'],
  [12.5, 12.5, '#ef4444'],
]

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
function buildWalls() {
  walls = []
  mapRows.forEach((row, r) => {
    row.split('').forEach((char, c) => {
      if (char === '.') return
      walls.push({
        x: c * cell,
        y: r * cell,
        type: char === 'B' ? 'brick' : char === 'S' ? 'steel' : 'border',
        alive: true,
      })
    })
  })
}
function createTank(x, y, color, type = 'enemy') {
  return {
    x,
    y,
    size: 26,
    dir: 'up',
    color,
    speed: type === 'player' ? 2.3 : 1.35 + (wave.value - 1) * 0.12,
    type,
    moveTick: 0,
    shootTick: 0,
  }
}
function spawnWave() {
  const count = Math.min(3 + (wave.value - 1), SPAWNS.length)
  enemies = []
  for (let i = 0; i < count; i++) {
    const s = SPAWNS[i]
    enemies.push(createTank(s[0] * cell, s[1] * cell, s[2]))
  }
}
function resetGame() {
  lives.value = 3
  score.value = 0
  wave.value = 1
  newRecord.value = false
  player = createTank(2.5 * cell, 11.5 * cell, '#38bdf8', 'player')
  player.dir = 'up'
  bullets = []
  buildWalls()
  spawnWave()
  shootCooldown = 0
  lastTime = 0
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

function rectHit(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}
function tankRect(t) {
  return { x: t.x - t.size / 2, y: t.y - t.size / 2, w: t.size, h: t.size }
}
function canMoveTo(tank, nx, ny) {
  const r = { x: nx - tank.size / 2, y: ny - tank.size / 2, w: tank.size, h: tank.size }
  if (r.x < 0 || r.y < 0 || r.x + r.w > size || r.y + r.h > size) return false
  if (walls.some((w) => w.alive && rectHit(r, { x: w.x, y: w.y, w: cell, h: cell }))) return false
  const others = tank.type === 'player' ? enemies : [player, ...enemies.filter((i) => i !== tank)]
  return !others.some((o) => rectHit(r, tankRect(o)))
}
function shootFrom(tank) {
  const v = directions[tank.dir]
  bullets.push({
    x: tank.x + v.x * (tank.size / 2 + 6),
    y: tank.y + v.y * (tank.size / 2 + 6),
    vx: v.x * 5.2,
    vy: v.y * 5.2,
    owner: tank.type,
    radius: 4,
  })
  if (tank.type === 'player') play('shoot')
}
function updatePlayer(factor) {
  if (!player) return
  let dir = null
  if (keys.left) dir = 'left'
  else if (keys.right) dir = 'right'
  else if (keys.up) dir = 'up'
  else if (keys.down) dir = 'down'
  if (dir) {
    player.dir = dir
    const v = directions[dir]
    const nx = player.x + v.x * player.speed * factor
    const ny = player.y + v.y * player.speed * factor
    if (canMoveTo(player, nx, ny)) {
      player.x = nx
      player.y = ny
    }
  }
  if (keys.shoot && shootCooldown <= 0) {
    shootFrom(player)
    shootCooldown = 22
  }
}
function updateEnemies(factor) {
  enemies.forEach((e) => {
    e.moveTick -= factor
    e.shootTick -= factor
    if (e.moveTick <= 0) {
      e.dir = ['left', 'right', 'up', 'down'][Math.floor(Math.random() * 4)]
      e.moveTick = 40 + Math.floor(Math.random() * 50)
    }
    const v = directions[e.dir]
    const nx = e.x + v.x * e.speed * factor
    const ny = e.y + v.y * e.speed * factor
    if (canMoveTo(e, nx, ny)) {
      e.x = nx
      e.y = ny
    } else e.moveTick = 0
    if (e.shootTick <= 0) {
      shootFrom(e)
      e.shootTick = 70 + Math.floor(Math.random() * 50)
    }
  })
}
function hitBullet(b, t) {
  return Math.abs(b.x - t.x) < t.size / 2 && Math.abs(b.y - t.y) < t.size / 2
}
function updateBullets(factor) {
  bullets = bullets.filter((b) => {
    b.x += b.vx * factor
    b.y += b.vy * factor
    if (b.x < 0 || b.y < 0 || b.x > size || b.y > size) return false
    const wall = walls.find(
      (w) => w.alive && b.x >= w.x && b.x <= w.x + cell && b.y >= w.y && b.y <= w.y + cell
    )
    if (wall) {
      if (wall.type === 'brick') wall.alive = false
      return false
    }
    if (b.owner !== 'player' && player && hitBullet(b, player)) {
      lives.value -= 1
      play('hit')
      if (lives.value <= 0) endGame()
      else {
        player = createTank(2.5 * cell, 11.5 * cell, '#38bdf8', 'player')
        player.dir = 'up'
      }
      return false
    }
    if (b.owner === 'player') {
      const enemy = enemies.find((e) => hitBullet(b, e))
      if (enemy) {
        enemies = enemies.filter((e) => e !== enemy)
        score.value += 100
        play('explode')
        if (enemies.length === 0) {
          wave.value += 1
          spawnWave()
          play('win')
        }
        return false
      }
    }
    return true
  })
}
function drawTank(t) {
  ctx.save()
  ctx.translate(t.x, t.y)
  ctx.rotate(directions[t.dir].angle)
  ctx.fillStyle = t.color
  ctx.fillRect(-t.size / 2, -t.size / 2, t.size, t.size)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(-6, -18, 12, 12)
  ctx.fillStyle = '#e2e8f0'
  ctx.fillRect(0, -4, 20, 8)
  ctx.restore()
}
function draw() {
  ctx.fillStyle = '#111827'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'
  for (let i = 0; i <= size; i += cell) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, i)
    ctx.lineTo(size, i)
    ctx.stroke()
  }
  walls.forEach((w) => {
    if (!w.alive) return
    ctx.fillStyle = w.type === 'brick' ? '#b45309' : w.type === 'steel' ? '#94a3b8' : '#334155'
    ctx.fillRect(w.x + 2, w.y + 2, cell - 4, cell - 4)
  })
  if (player) drawTank(player)
  enemies.forEach(drawTank)
  bullets.forEach((b) => {
    ctx.fillStyle = b.owner === 'player' ? '#fde047' : '#fb7185'
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2)
    ctx.fill()
  })
}
function frame(time) {
  if (!lastTime) lastTime = time
  const delta = time - lastTime
  lastTime = time
  if (status.value === 'running' && delta < 80) {
    const factor = delta / 16.67
    shootCooldown -= factor
    updatePlayer(factor)
    updateEnemies(factor)
    updateBullets(factor)
  }
  draw()
}
const onKeyDown = (e) => {
  if (e.key === 'ArrowLeft') keys.left = true
  if (e.key === 'ArrowRight') keys.right = true
  if (e.key === 'ArrowUp') keys.up = true
  if (e.key === 'ArrowDown') keys.down = true
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value !== 'running') start()
    else keys.shoot = true
  }
}
const onKeyUp = (e) => {
  if (e.key === 'ArrowLeft') keys.left = false
  if (e.key === 'ArrowRight') keys.right = false
  if (e.key === 'ArrowUp') keys.up = false
  if (e.key === 'ArrowDown') keys.down = false
  if (e.key === ' ') keys.shoot = false
}

// ─── 触屏：虚拟按键按下 / 抬起，与键盘 keys 状态共用 ───
function pressKey(k, down) {
  unlock()
  keys[k] = down
}
onMounted(() => {
  const canvas = canvasRef.value
  const dpr = window.devicePixelRatio || 1
  canvas.width = size * dpr
  canvas.height = size * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  resetGame()
  registerTargetEvent(window, 'keydown', onKeyDown)
  registerTargetEvent(window, 'keyup', onKeyUp)
  startLoop(frame)
})
watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<style scoped>
.stage-wrap {
  position: relative;
  width: 100%;
  height: 100%;
}
.game-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

/* ─── 触屏虚拟按键（hover:none 才显示） ─── */
.touch-controls {
  display: none;
}

@media (hover: none) {
  .touch-controls {
    position: absolute;
    bottom: var(--space-3);
    left: 0;
    right: 0;
    z-index: 6;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 0 var(--space-4);
    pointer-events: none;
  }

  .dpad {
    display: grid;
    grid-template-columns: repeat(3, 52px);
    grid-template-rows: repeat(3, 52px);
    gap: 4px;
    pointer-events: auto;
  }

  .dpad-up {
    grid-area: 1 / 2;
  }
  .dpad-left {
    grid-area: 2 / 1;
  }
  .dpad-down {
    grid-area: 3 / 2;
  }
  .dpad-right {
    grid-area: 2 / 3;
  }

  .tc-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 52px;
    height: 52px;
    border-radius: var(--radius-md);
    border: 1px solid rgb(var(--color-border-glass-rgb) / 0.25);
    background: rgb(var(--color-surface-rgb) / 0.66);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: rgb(var(--color-text-rgb) / 0.9);
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
  }

  .tc-btn:active {
    background: rgb(var(--color-primary-rgb) / 0.24);
    color: rgb(var(--color-primary-rgb));
  }

  .fire-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 84px;
    height: 84px;
    border-radius: 50%;
    border: 2px solid rgb(245 158 11 / 0.5);
    background: rgb(245 158 11 / 0.2);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    box-shadow:
      0 0 24px rgb(245 158 11 / 0.25),
      inset 0 0 18px rgb(245 158 11 / 0.15);
    color: #fbbf24;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    pointer-events: auto;
    transition: background var(--duration-fast) var(--ease-out);
  }

  .fire-btn:active {
    background: rgb(245 158 11 / 0.4);
  }

  .fire-btn-label {
    font-family: var(--font-mono);
    font-size: 0.875rem;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
}
</style>
