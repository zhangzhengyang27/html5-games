<script setup>
/**
 * 小队回合制 RPG — Mini RPG
 * 3 人小队 vs 5 波怪物，按速度排序行动，技能消耗 MP，防御减伤，
 * 击杀获经验升级，最后一波 Boss。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:mini-rpg-game-best'
const W = 520
const H = 400

// 玩家职业
const PLAYER_JOBS = {
  warrior: { name: '战士', icon: '⚔️', color: '#f87171', hp: 80, mp: 20, atk: 15, def: 8, spd: 10, skill: { name: '重击', cost: 8, desc: '2倍伤害' } },
  mage: { name: '法师', icon: '🔮', color: '#c084fc', hp: 50, mp: 50, atk: 10, def: 4, spd: 12, skill: { name: '火球术', cost: 15, desc: '全体1.2倍伤害' } },
  healer: { name: '治疗师', icon: '💚', color: '#34d399', hp: 60, mp: 40, atk: 6, def: 5, spd: 11, skill: { name: '治疗', cost: 10, desc: '恢复队友25HP' } },
}

// 敌人模板
const ENEMY_TYPES = {
  slime: { name: '史莱姆', icon: '🟢', color: '#4ade80', hp: 30, atk: 8, def: 2, spd: 6, xp: 15 },
  goblin: { name: '哥布林', icon: '👺', color: '#fb923c', hp: 40, atk: 10, def: 3, spd: 9, xp: 25 },
  skeleton: { name: '骷髅', icon: '💀', color: '#e2e8f0', hp: 50, atk: 12, def: 4, spd: 8, xp: 35 },
  demon: { name: '恶魔', icon: '👹', color: '#ef4444', hp: 70, atk: 15, def: 6, spd: 10, xp: 50 },
  boss: { name: '魔王', icon: '🐉', color: '#a855f7', hp: 200, atk: 20, def: 10, spd: 14, xp: 200 },
}

// 波次配置
const WAVES = [
  ['slime', 'slime'],
  ['goblin', 'goblin', 'goblin'],
  ['skeleton', 'skeleton', 'goblin'],
  ['demon', 'demon', 'skeleton'],
  ['boss', 'goblin', 'skeleton'],
]

const canvasRef = ref(null)
const score = ref(0)
const best = ref(readBest())
const status = ref('idle')
const newRecord = ref(false)
const wave = ref(0)
const battleLog = ref([])
const activeId = ref(null)
const actionMode = ref('') // '' | 'attack' | 'skill' | 'target'
const totalDamage = ref(0)
const killCount = ref(0)
const maxLevel = ref(1)

let ctx = null
let players = []
let enemies = []
let turnOrder = []
let turnIndex = 0
let charIdCounter = 0
let animTimer = 0
let shakeAmount = 0

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}
function writeBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)) } catch { /* ignore */ }
}

function addLog(msg) {
  battleLog.value.push(msg)
  if (battleLog.value.length > 6) battleLog.value.shift()
}

function createChar(type, side, idx) {
  const t = side === 'player' ? PLAYER_JOBS[type] : ENEMY_TYPES[type]
  return {
    id: ++charIdCounter,
    type, side,
    name: t.name,
    icon: t.icon,
    color: t.color,
    hp: t.hp, maxHp: t.hp,
    mp: t.mp || 0, maxMp: t.mp || 0,
    atk: t.atk, def: t.def, spd: t.spd,
    xp: 0, level: 1,
    defending: false,
    idx,
    skill: t.skill || null,
    xpReward: t.xp || 0,
  }
}

function fullReset() {
  players = []
  enemies = []
  charIdCounter = 0
  wave.value = 0
  battleLog.value = []
  activeId.value = null
  actionMode.value = ''
  totalDamage.value = 0
  killCount.value = 0
  maxLevel.value = 1
  score.value = 0
  newRecord.value = false
  // 创建玩家队伍
  players.push(createChar('warrior', 'player', 0))
  players.push(createChar('mage', 'player', 1))
  players.push(createChar('healer', 'player', 2))
  spawnWave(0)
}

function spawnWave(w) {
  enemies = []
  const config = WAVES[w]
  config.forEach((type, i) => {
    enemies.push(createChar(type, 'enemy', i))
  })
  addLog(`⚔️ 第 ${w + 1} 波：${enemies.map(e => e.name).join('、')}`)
  buildTurnOrder()
}

function buildTurnOrder() {
  const all = [...players.filter(p => p.hp > 0), ...enemies.filter(e => e.hp > 0)]
  all.sort((a, b) => b.spd - a.spd)
  turnOrder = all
  turnIndex = 0
}

function start() {
  unlock()
  if (status.value === 'over' || status.value === 'won' || status.value === 'idle') fullReset()
  status.value = 'running'
  play('start')
  nextTurn()
  draw()
}

function finish(win) {
  status.value = win ? 'won' : 'over'
  if (win) {
    score.value = totalDamage.value + killCount.value * 50 + maxLevel.value * 100
    if (score.value > best.value) {
      best.value = score.value
      newRecord.value = true
      writeBest(best.value)
    }
  }
  play(win ? 'win' : 'gameover')
  draw()
}

function nextTurn() {
  if (status.value !== 'running') return
  // 跳过死亡角色
  while (turnIndex < turnOrder.length && turnOrder[turnIndex].hp <= 0) turnIndex++
  if (turnIndex >= turnOrder.length) {
    // 新回合
    for (const p of players) {
      p.defending = false
      if (p.hp > 0) p.mp = Math.min(p.maxMp, p.mp + 3)
    }
    buildTurnOrder()
    nextTurn()
    return
  }
  const actor = turnOrder[turnIndex]
  activeId.value = actor.id
  actionMode.value = ''
  if (actor.side === 'enemy') {
    // AI 行动
    animTimer = setTimeout(() => enemyAction(actor), 700)
  }
  draw()
}

function enemyAction(actor) {
  if (status.value !== 'running' || actor.hp <= 0) { advanceTurn(); return }
  // 选最弱的玩家攻击
  const alive = players.filter(p => p.hp > 0)
  if (alive.length === 0) { advanceTurn(); return }
  let target = alive[0]
  for (const p of alive) if (p.hp < target.hp) target = p
  doAttack(actor, target)
  animTimer = setTimeout(advanceTurn, 800)
}

function doAttack(attacker, target) {
  let dmg = Math.max(1, Math.round(attacker.atk * (0.8 + Math.random() * 0.4) - target.def * 0.5))
  if (target.defending) dmg = Math.max(1, Math.round(dmg * 0.5))
  target.hp = Math.max(0, target.hp - dmg)
  totalDamage.value += dmg
  shakeAmount = 4
  addLog(`${attacker.name} 攻击 ${target.name}，造成 ${dmg} 点伤害${target.defending ? '（防御减半）' : ''}`)
  play('hit')
  if (target.hp <= 0) {
    addLog(`💀 ${target.name} 被击败！`)
    play('explode')
    if (target.side === 'enemy') {
      killCount.value++
      // 分配经验
      for (const p of players) {
        if (p.hp > 0) {
          p.xp += target.xpReward
          while (p.xp >= p.level * 50) {
            p.xp -= p.level * 50
            p.level++
            p.maxHp += 10
            p.hp = Math.min(p.maxHp, p.hp + 10)
            p.maxMp += 5
            p.mp = Math.min(p.maxMp, p.mp + 5)
            p.atk += 2
            p.def += 1
            if (p.level > maxLevel.value) maxLevel.value = p.level
            addLog(`✨ ${p.name} 升到 ${p.level} 级！`)
            play('coin')
          }
        }
      }
    }
  }
  checkBattleEnd()
  draw()
}

function doSkill(actor, target) {
  const skill = actor.skill
  if (!skill || actor.mp < skill.cost) return
  actor.mp -= skill.cost
  play('score')
  if (actor.type === 'warrior') {
    // 重击：2倍伤害
    let dmg = Math.max(1, Math.round(actor.atk * 2 * (0.8 + Math.random() * 0.4) - target.def * 0.5))
    if (target.defending) dmg = Math.max(1, Math.round(dmg * 0.5))
    target.hp = Math.max(0, target.hp - dmg)
    totalDamage.value += dmg
    shakeAmount = 6
    addLog(`⚡ ${actor.name} 使用重击！对 ${target.name} 造成 ${dmg} 点伤害`)
    play('explode')
    if (target.hp <= 0) {
      addLog(`💀 ${target.name} 被击败！`)
      killCount.value++
      for (const p of players) {
        if (p.hp > 0) {
          p.xp += target.xpReward
          while (p.xp >= p.level * 50) {
            p.xp -= p.level * 50
            p.level++
            p.maxHp += 10; p.hp = Math.min(p.maxHp, p.hp + 10)
            p.maxMp += 5; p.mp = Math.min(p.maxMp, p.mp + 5)
            p.atk += 2; p.def += 1
            if (p.level > maxLevel.value) maxLevel.value = p.level
            addLog(`✨ ${p.name} 升到 ${p.level} 级！`)
          }
        }
      }
    }
  } else if (actor.type === 'mage') {
    // 火球术：全体伤害
    addLog(`🔥 ${actor.name} 施放火球术！`)
    for (const e of enemies) {
      if (e.hp <= 0) continue
      let dmg = Math.max(1, Math.round(actor.atk * 1.2 * (0.8 + Math.random() * 0.4) - e.def * 0.3))
      e.hp = Math.max(0, e.hp - dmg)
      totalDamage.value += dmg
      addLog(`  → ${e.name} 受到 ${dmg} 点火焰伤害`)
      if (e.hp <= 0) {
        addLog(`💀 ${e.name} 被击败！`)
        killCount.value++
        for (const p of players) {
          if (p.hp > 0) {
            p.xp += e.xpReward
            while (p.xp >= p.level * 50) {
              p.xp -= p.level * 50
              p.level++
              p.maxHp += 10; p.hp = Math.min(p.maxHp, p.hp + 10)
              p.maxMp += 5; p.mp = Math.min(p.maxMp, p.mp + 5)
              p.atk += 2; p.def += 1
              if (p.level > maxLevel.value) maxLevel.value = p.level
              addLog(`✨ ${p.name} 升到 ${p.level} 级！`)
            }
          }
        }
      }
    }
    shakeAmount = 8
    play('explode')
  } else if (actor.type === 'healer') {
    // 治疗
    const heal = 25 + actor.level * 3
    target.hp = Math.min(target.maxHp, target.hp + heal)
    addLog(`💚 ${actor.name} 治疗 ${target.name}，恢复 ${heal} HP`)
    play('coin')
  }
  checkBattleEnd()
  draw()
}

function doDefend(actor) {
  actor.defending = true
  addLog(`🛡️ ${actor.name} 进入防御姿态`)
  play('block')
  draw()
}

function checkBattleEnd() {
  const playerAlive = players.filter(p => p.hp > 0).length
  const enemyAlive = enemies.filter(e => e.hp > 0).length
  if (enemyAlive === 0) {
    // 波次胜利
    if (wave.value >= WAVES.length - 1) {
      finish(true)
      return
    }
    wave.value++
    addLog(`🎉 第 ${wave.value} 波敌人全灭！`)
    play('win')
    animTimer = setTimeout(() => {
      spawnWave(wave.value)
      nextTurn()
    }, 1200)
    return
  }
  if (playerAlive === 0) {
    finish(false)
  }
}

function advanceTurn() {
  turnIndex++
  nextTurn()
}

// 玩家操作
function playerAttack() {
  const actor = players.find(p => p.id === activeId.value)
  if (!actor || actor.hp <= 0) return
  actionMode.value = 'attack'
  play('select')
}
function playerSkill() {
  const actor = players.find(p => p.id === activeId.value)
  if (!actor || !actor.skill || actor.mp < actor.skill.cost) { play('error'); return }
  actionMode.value = 'skill'
  play('select')
}
function playerDefend() {
  const actor = players.find(p => p.id === activeId.value)
  if (!actor) return
  doDefend(actor)
  actionMode.value = ''
  animTimer = setTimeout(advanceTurn, 500)
}

function onPointer(e) {
  unlock()
  if (status.value !== 'running') return
  const actor = players.find(p => p.id === activeId.value)
  if (!actor || actor.side !== 'player') return
  if (actionMode.value !== 'attack' && actionMode.value !== 'skill') return

  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H

  // 治疗师技能：选队友
  if (actionMode.value === 'skill' && actor.type === 'healer') {
    for (const p of players) {
      if (p.hp <= 0) continue
      const pos = playerPos(p.idx)
      if (Math.hypot(x - pos.x, y - pos.y) < 30) {
        doSkill(actor, p)
        actionMode.value = ''
        animTimer = setTimeout(advanceTurn, 700)
        return
      }
    }
    return
  }

  // 攻击/法师技能：选敌人
  for (const en of enemies) {
    if (en.hp <= 0) continue
    const pos = enemyPos(en.idx)
    if (Math.hypot(x - pos.x, y - pos.y) < 30) {
      if (actionMode.value === 'attack') doAttack(actor, en)
      else doSkill(actor, en)
      actionMode.value = ''
      animTimer = setTimeout(advanceTurn, 700)
      return
    }
  }
}

function playerPos(idx) {
  const baseX = 100
  const spacing = 110
  return { x: baseX + idx * spacing, y: H - 100 }
}
function enemyPos(idx) {
  const count = enemies.length
  const baseX = W / 2 - (count - 1) * 55
  return { x: baseX + idx * 110, y: 100 }
}

function onKeyDown(e) {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
  }
}

// ─── 绘制 ───
function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1a0f2e')
  bg.addColorStop(0.5, '#0f0a1e')
  bg.addColorStop(1, '#0a0f1e')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 地面
  ctx.fillStyle = 'rgba(192,132,252,0.06)'
  ctx.fillRect(0, H * 0.35, W, H * 0.3)

  // 屏幕震动
  ctx.save()
  if (shakeAmount > 0) {
    ctx.translate((Math.random() - 0.5) * shakeAmount, (Math.random() - 0.5) * shakeAmount)
    shakeAmount *= 0.85
    if (shakeAmount < 0.5) shakeAmount = 0
  }

  // 敌人
  for (const en of enemies) {
    if (en.hp <= 0) continue
    const pos = enemyPos(en.idx)
    drawChar(en, pos.x, pos.y, true)
  }
  // 玩家
  for (const p of players) {
    if (p.hp <= 0) continue
    const pos = playerPos(p.idx)
    drawChar(p, pos.x, pos.y, false)
  }

  ctx.restore()

  // 目标提示
  if (actionMode.value === 'attack' || (actionMode.value === 'skill' && activeActorType() !== 'healer')) {
    ctx.fillStyle = 'rgba(248,113,113,0.8)'
    ctx.font = '600 12px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('点击选择攻击目标', W / 2, H - 20)
  } else if (actionMode.value === 'skill' && activeActorType() === 'healer') {
    ctx.fillStyle = 'rgba(52,211,153,0.8)'
    ctx.font = '600 12px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('点击选择治疗目标', W / 2, H - 20)
  }
}

function activeActorType() {
  const actor = players.find(p => p.id === activeId.value) || enemies.find(e => e.id === activeId.value)
  return actor ? actor.type : ''
}

function drawChar(ch, x, y, isEnemy) {
  const isActive = ch.id === activeId.value
  const r = 26
  // 光环
  if (isActive) {
    ctx.save()
    ctx.shadowColor = ch.color
    ctx.shadowBlur = 20
    ctx.beginPath()
    ctx.arc(x, y, r + 4, 0, Math.PI * 2)
    ctx.strokeStyle = ch.color
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.restore()
  }
  // 圆形底座
  ctx.save()
  ctx.shadowColor = ch.color
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = isEnemy ? '#2a1520' : '#15202a'
  ctx.fill()
  ctx.strokeStyle = ch.color
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
  // emoji
  ctx.font = '24px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(ch.icon, x, y + 1)
  // 名字
  ctx.fillStyle = '#fff'
  ctx.font = '600 11px Inter, system-ui, sans-serif'
  ctx.fillText(ch.name, x, y - r - 14)
  // 等级
  if (ch.side === 'player') {
    ctx.fillStyle = '#facc15'
    ctx.font = '700 10px Inter, system-ui, sans-serif'
    ctx.fillText(`Lv.${ch.level}`, x, y - r - 26)
  }
  // HP 条
  const hpW = 50
  const hpX = x - hpW / 2
  const hpY = y + r + 6
  ctx.fillStyle = '#1a1a2e'
  ctx.fillRect(hpX, hpY, hpW, 5)
  ctx.fillStyle = ch.hp / ch.maxHp > 0.3 ? '#34d399' : '#f87171'
  ctx.fillRect(hpX, hpY, hpW * (ch.hp / ch.maxHp), 5)
  // HP 数字
  ctx.fillStyle = '#9ca3af'
  ctx.font = '9px Inter, system-ui, sans-serif'
  ctx.fillText(`${ch.hp}/${ch.maxHp}`, x, hpY + 14)
  // MP 条（玩家）
  if (ch.side === 'player' && ch.maxMp > 0) {
    const mpY = hpY + 18
    ctx.fillStyle = '#1a1a2e'
    ctx.fillRect(hpX, mpY, hpW, 4)
    ctx.fillStyle = '#60a5fa'
    ctx.fillRect(hpX, mpY, hpW * (ch.mp / ch.maxMp), 4)
  }
  // 防御标记
  if (ch.defending) {
    ctx.fillStyle = '#60a5fa'
    ctx.font = '14px sans-serif'
    ctx.fillText('🛡️', x + r + 2, y - r + 4)
  }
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
})

onBeforeUnmount(() => {
  clearTimeout(animTimer)
  window.removeEventListener('keydown', onKeyDown)
})

watch(muted, (m) => { if (!m) unlock() })

const activePlayer = computed(() => players.find(p => p.id === activeId.value))
</script>

<template>
  <GameShell
    title="小队RPG"
    :ratio="1.3"
    :show-restart="status !== 'idle'"
    :show-pause="false"
    :paused="false"
    accent="#c084fc"
    instructions="选择行动 → 点击目标 · 空格开始"
    @restart="start"
    @toggle-pause="() => {}"
  >
    <template #hud>
      <span class="gs-chip">波次 <b>{{ wave + 1 }}/5</b></span>
      <span class="gs-chip gs-chip--accent">击杀 <b>{{ killCount }}</b></span>
      <span class="gs-chip">总伤害 <b>{{ totalDamage }}</b></span>
      <span class="gs-chip">最高等级 <b>{{ maxLevel }}</b></span>
    </template>

    <div class="stage-wrap">
      <canvas ref="canvasRef" class="game-canvas" @pointerdown="onPointer" />

      <!-- 行动菜单 -->
      <div v-if="status === 'running' && activePlayer && actionMode === ''" class="action-menu">
        <div class="action-title">{{ activePlayer.name }} 的回合</div>
        <div class="action-btns">
          <button class="act-btn" type="button" @click="playerAttack">⚔️ 攻击</button>
          <button
            class="act-btn"
            type="button"
            :disabled="!activePlayer.skill || activePlayer.mp < activePlayer.skill.cost"
            :title="activePlayer.skill ? `${activePlayer.skill.name}：${activePlayer.skill.desc}（${activePlayer.skill.cost}MP）` : '无技能'"
            @click="playerSkill"
          >
            ✨ {{ activePlayer.skill ? activePlayer.skill.name : '无技能' }}
            <span v-if="activePlayer.skill" class="skill-cost">{{ activePlayer.skill.cost }}MP</span>
          </button>
          <button class="act-btn" type="button" @click="playerDefend">🛡️ 防御</button>
        </div>
      </div>

      <!-- 战斗日志 -->
      <div class="battle-log">
        <div v-for="(line, i) in battleLog" :key="i" class="log-line">{{ line }}</div>
      </div>
    </div>

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>率领 3 人小队通关 5 波怪物，最后一波为魔王 Boss。全队阵亡则失败。</p>
        <h3>队伍</h3>
        <ul>
          <li><b style="color:#f87171">战士</b>：高攻高血，技能「重击」2倍伤害</li>
          <li><b style="color:#c084fc">法师</b>：群体输出，技能「火球术」全体伤害</li>
          <li><b style="color:#34d399">治疗师</b>：辅助回复，技能「治疗」恢复队友HP</li>
        </ul>
        <h3>战斗系统</h3>
        <ul>
          <li>按速度排序行动，每回合 MP 恢复 3 点</li>
          <li>防御可使受到的伤害减半</li>
          <li>击杀获得经验，升级提升全属性</li>
        </ul>
        <h3>最高分</h3>
        <p class="gs-best">{{ best }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">⚔️</div>
          <h2 class="gs-title">小队RPG</h2>
          <p class="gs-sub">回合制战斗 · 5 波挑战 · 魔王之战</p>
          <button class="gs-btn" type="button" @click="start">开始冒险</button>
        </div>
      </div>
      <div v-else-if="status === 'over'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--lose">全队覆没</h2>
          <p class="gs-score">击杀 <b>{{ killCount }}</b> · 伤害 <b>{{ totalDamage }}</b></p>
          <p class="gs-sub">最高纪录 {{ best }}</p>
          <button class="gs-btn" type="button" @click="start">再来一次</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">击败魔王！</h2>
          <p class="gs-score">得分 <b>{{ score }}</b></p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最高纪录 ${best}` }}</p>
          <button class="gs-btn" type="button" @click="start">再次挑战</button>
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
  user-select: none;
  -webkit-user-select: none;
}
.stage-wrap {
  position: relative;
  width: 100%;
  height: 100%;
}
.action-menu {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(11, 16, 32, 0.92);
  border: 1px solid rgba(192, 132, 252, 0.35);
  border-radius: 12px;
  padding: 10px 14px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.action-title {
  color: #c084fc;
  font-weight: 700;
  font-size: 0.75rem;
}
.action-btns {
  display: flex;
  gap: 6px;
}
.act-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.05);
  color: rgb(var(--color-text-rgb));
  cursor: pointer;
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
}
.act-btn:hover:not(:disabled) {
  background: rgba(192, 132, 252, 0.18);
  border-color: rgba(192, 132, 252, 0.5);
}
.act-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.skill-cost {
  font-size: 0.625rem;
  color: #60a5fa;
  margin-left: 4px;
}
.battle-log {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 200px;
  max-height: 120px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 5;
  pointer-events: none;
}
.log-line {
  font-size: 0.6875rem;
  color: rgba(255,255,255,0.7);
  background: rgba(0,0,0,0.4);
  padding: 2px 6px;
  border-radius: 4px;
  line-height: 1.4;
}
</style>
