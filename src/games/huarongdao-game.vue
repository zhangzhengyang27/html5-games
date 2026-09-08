<script setup lang="ts">
/**
 * 华容道 — Huarong Dao
 * 经典滑块拼图，曹操(2×2)从底部中间出口移出，3 种布局，记录步数。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useGameAudio } from '@/composables/useGameAudio'

const { muted, play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:huarongdao-game-best'
const W = 400
const H = 520
const COLS = 4
const ROWS = 5
const CELL = 76
const GRID_W = COLS * CELL
const GRID_H = ROWS * CELL
const GRID_X = Math.floor((W - GRID_W) / 2)
const GRID_Y = 56

interface Block {
  id: string
  type: 'caocao' | 'guanyu' | 'general' | 'soldier'
  x: number
  y: number
  w: number
  h: number
  label: string
  color: string
}

// 布局定义：每个方块 [id, type, x, y, w, h, label, color]
type LayoutDef = [string, Block['type'], number, number, number, number, string, string][]

const LAYOUTS: { name: string; optimal: number; blocks: LayoutDef }[] = [
  {
    name: '横刀立马',
    optimal: 81,
    blocks: [
      ['caocao', 'caocao', 1, 0, 2, 2, '曹操', '#dc2626'],
      ['guanyu', 'guanyu', 1, 2, 2, 1, '关羽', '#f59e0b'],
      ['zhangfei', 'general', 0, 0, 1, 2, '张飞', '#3b82f6'],
      ['zhaoyun', 'general', 0, 2, 1, 2, '赵云', '#22c55e'],
      ['machao', 'general', 3, 0, 1, 2, '马超', '#a855f7'],
      ['huangzhong', 'general', 3, 2, 1, 2, '黄忠', '#06b6d4'],
      ['s1', 'soldier', 1, 3, 1, 1, '卒', '#94a3b8'],
      ['s2', 'soldier', 2, 3, 1, 1, '卒', '#94a3b8'],
      ['s3', 'soldier', 0, 4, 1, 1, '卒', '#94a3b8'],
      ['s4', 'soldier', 3, 4, 1, 1, '卒', '#94a3b8'],
    ],
  },
  {
    name: '指挥若定',
    optimal: 70,
    blocks: [
      ['caocao', 'caocao', 1, 0, 2, 2, '曹操', '#dc2626'],
      ['guanyu', 'guanyu', 1, 2, 2, 1, '关羽', '#f59e0b'],
      ['zhangfei', 'general', 0, 0, 1, 2, '张飞', '#3b82f6'],
      ['zhaoyun', 'general', 0, 3, 1, 2, '赵云', '#22c55e'],
      ['machao', 'general', 3, 0, 1, 2, '马超', '#a855f7'],
      ['huangzhong', 'general', 3, 3, 1, 2, '黄忠', '#06b6d4'],
      ['s1', 'soldier', 0, 2, 1, 1, '卒', '#94a3b8'],
      ['s2', 'soldier', 3, 2, 1, 1, '卒', '#94a3b8'],
      ['s3', 'soldier', 1, 3, 1, 1, '卒', '#94a3b8'],
      ['s4', 'soldier', 2, 3, 1, 1, '卒', '#94a3b8'],
    ],
  },
  {
    name: '将拥曹营',
    optimal: 60,
    blocks: [
      ['caocao', 'caocao', 0, 0, 2, 2, '曹操', '#dc2626'],
      ['guanyu', 'guanyu', 1, 2, 2, 1, '关羽', '#f59e0b'],
      ['zhangfei', 'general', 2, 0, 1, 2, '张飞', '#3b82f6'],
      ['zhaoyun', 'general', 3, 0, 1, 2, '赵云', '#22c55e'],
      ['machao', 'general', 2, 3, 1, 2, '马超', '#a855f7'],
      ['huangzhong', 'general', 3, 3, 1, 2, '黄忠', '#06b6d4'],
      ['s1', 'soldier', 0, 2, 1, 1, '卒', '#94a3b8'],
      ['s2', 'soldier', 3, 2, 1, 1, '卒', '#94a3b8'],
      ['s3', 'soldier', 0, 3, 1, 1, '卒', '#94a3b8'],
      ['s4', 'soldier', 1, 3, 1, 1, '卒', '#94a3b8'],
    ],
  },
]

const canvasRef = ref<HTMLCanvasElement | null>(null)
const status = ref<'idle' | 'running' | 'paused' | 'over' | 'won'>('idle')
const layoutIdx = ref(0)
const moves = ref(0)
const bestMoves = ref<Record<string, number>>(readBest())
const newRecord = ref(false)

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let lastTs = 0
let blocks: Block[] = []
let selectedId: string | null = null
let animT = 1
let animFrom = { x: 0, y: 0 }
let animTo = { x: 0, y: 0 }
let animBlock: Block | null = null

function readBest(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}
function writeBest() {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(bestMoves.value))
  } catch {
    /* ignore */
  }
}

function buildOccupancy(): (string | null)[][] {
  const occ: (string | null)[][] = []
  for (let r = 0; r < ROWS; r++) {
    occ.push(new Array(COLS).fill(null))
  }
  for (const b of blocks) {
    for (let dy = 0; dy < b.h; dy++) {
      for (let dx = 0; dx < b.w; dx++) {
        occ[b.y + dy][b.x + dx] = b.id
      }
    }
  }
  return occ
}

function canMove(block: Block, dx: number, dy: number): boolean {
  const nx = block.x + dx
  const ny = block.y + dy
  if (nx < 0 || nx + block.w > COLS || ny < 0 || ny + block.h > ROWS) return false
  const occ = buildOccupancy()
  for (let dy2 = 0; dy2 < block.h; dy2++) {
    for (let dx2 = 0; dx2 < block.w; dx2++) {
      const cell = occ[ny + dy2][nx + dx2]
      if (cell !== null && cell !== block.id) return false
    }
  }
  return true
}

function moveBlock(block: Block, dx: number, dy: number) {
  if (!canMove(block, dx, dy)) {
    play('block')
    return false
  }
  animBlock = block
  animFrom = { x: block.x, y: block.y }
  animTo = { x: block.x + dx, y: block.y + dy }
  animT = 0
  block.x += dx
  block.y += dy
  moves.value++
  play('move')
  checkWin()
  return true
}

function checkWin() {
  const cc = blocks.find(b => b.type === 'caocao')
  if (cc && cc.x === 1 && cc.y === 3) {
    status.value = 'won'
    cancelAnimationFrame(raf)
    const key = LAYOUTS[layoutIdx.value].name
    if (!bestMoves.value[key] || moves.value < bestMoves.value[key]) {
      bestMoves.value[key] = moves.value
      writeBest()
      newRecord.value = true
    }
    play('win')
  }
}

function initLayout() {
  const layout = LAYOUTS[layoutIdx.value]
  blocks = layout.blocks.map(([id, type, x, y, w, h, label, color]) => ({
    id, type, x, y, w, h, label, color,
  }))
  selectedId = null
  moves.value = 0
  animT = 1
  animBlock = null
  newRecord.value = false
}

function start() {
  unlock()
  initLayout()
  status.value = 'running'
  lastTs = 0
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

function setLayout(idx: number) {
  layoutIdx.value = idx
  play('select')
}

function loop(ts?: number) {
  if (status.value !== 'running') return
  const dt = lastTs ? Math.min(ts! - lastTs, 50) / 16.67 : 1
  lastTs = ts!
  update(dt)
  draw()
  raf = requestAnimationFrame(loop)
}

function update(dt: number) {
  if (animT < 1) {
    animT = Math.min(1, animT + 0.2 * dt)
    if (animT >= 1) animBlock = null
  }
}

function blockDrawPos(b: Block): { x: number; y: number } {
  let bx = b.x, by = b.y
  if (animBlock && animBlock.id === b.id && animT < 1) {
    const t = animT
    bx = animFrom.x + (animTo.x - animFrom.x) * t
    by = animFrom.y + (animTo.y - animFrom.y) * t
  }
  return {
    x: GRID_X + bx * CELL,
    y: GRID_Y + by * CELL,
  }
}

function draw() {
  if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1020')
  bg.addColorStop(1, '#05070f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 顶部
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 13px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(`布局: ${LAYOUTS[layoutIdx.value].name}`, 16, 28)
  ctx.textAlign = 'center'
  ctx.fillText(`步数 ${moves.value}`, W / 2, 28)
  ctx.textAlign = 'right'
  ctx.fillText(`最优 ${LAYOUTS[layoutIdx.value].optimal}`, W - 16, 28)

  // 棋盘外框
  ctx.save()
  ctx.shadowColor = '#ef4444'
  ctx.shadowBlur = 8
  ctx.strokeStyle = '#ef4444'
  ctx.lineWidth = 3
  ctx.strokeRect(GRID_X - 2, GRID_Y - 2, GRID_W + 4, GRID_H + 4)
  ctx.restore()

  // 出口（底部中间）
  const exitX = GRID_X + 1 * CELL
  const exitW = 2 * CELL
  ctx.save()
  ctx.shadowColor = '#22c55e'
  ctx.shadowBlur = 16
  ctx.fillStyle = 'rgba(34,197,94,0.15)'
  ctx.fillRect(exitX, GRID_Y + GRID_H - 4, exitW, 8)
  ctx.strokeStyle = '#22c55e'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(exitX + 4, GRID_Y + GRID_H)
  ctx.lineTo(exitX + exitW - 4, GRID_Y + GRID_H)
  ctx.stroke()
  ctx.fillStyle = '#4ade80'
  ctx.font = '600 11px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('▼ 出口 ▼', exitX + exitW / 2, GRID_Y + GRID_H + 18)
  ctx.restore()

  // 网格背景
  ctx.fillStyle = 'rgba(15,23,42,0.6)'
  ctx.fillRect(GRID_X, GRID_Y, GRID_W, GRID_H)
  ctx.strokeStyle = 'rgba(71,85,105,0.25)'
  ctx.lineWidth = 1
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath()
    ctx.moveTo(GRID_X, GRID_Y + r * CELL)
    ctx.lineTo(GRID_X + GRID_W, GRID_Y + r * CELL)
    ctx.stroke()
  }
  for (let c = 0; c <= COLS; c++) {
    ctx.beginPath()
    ctx.moveTo(GRID_X + c * CELL, GRID_Y)
    ctx.lineTo(GRID_X + c * CELL, GRID_Y + GRID_H)
    ctx.stroke()
  }

  // 绘制方块
  for (const b of blocks) {
    const pos = blockDrawPos(b)
    const pad = 4
    const bw = b.w * CELL - pad * 2
    const bh = b.h * CELL - pad * 2
    const isSelected = selectedId === b.id

    ctx.save()
    if (isSelected) {
      ctx.shadowColor = '#fbbf24'
      ctx.shadowBlur = 16
    } else {
      ctx.shadowColor = b.color
      ctx.shadowBlur = 8
    }

    // 方块主体
    const grad = ctx.createLinearGradient(pos.x + pad, pos.y + pad, pos.x + pad, pos.y + pad + bh)
    grad.addColorStop(0, b.color)
    grad.addColorStop(1, shadeColor(b.color, -30))
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.roundRect(pos.x + pad, pos.y + pad, bw, bh, 8)
    ctx.fill()

    // 选中边框
    if (isSelected) {
      ctx.strokeStyle = '#fbbf24'
      ctx.lineWidth = 3
      ctx.stroke()
    }

    ctx.shadowBlur = 0
    // 标签
    ctx.fillStyle = '#fff'
    ctx.font = `700 ${b.type === 'caocao' ? 28 : b.type === 'soldier' ? 18 : 22}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(b.label, pos.x + pad + bw / 2, pos.y + pad + bh / 2)

    // 类型小字
    if (b.type !== 'soldier') {
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.font = '600 10px system-ui, sans-serif'
      const typeLabel = b.type === 'caocao' ? '主帅' : b.type === 'guanyu' ? '横将' : '竖将'
      ctx.fillText(typeLabel, pos.x + pad + bw / 2, pos.y + pad + bh - 12)
    }
    ctx.restore()
  }

  // 底部提示
  ctx.fillStyle = 'rgba(148,163,184,0.5)'
  ctx.font = '11px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('点击方块选中 · 方向键滑动 · 点击相邻空位移动', W / 2, H - 12)
}

function shadeColor(hex: string, percent: number): string {
  const num = parseInt(hex.replace('#', ''), 16)
  const r = Math.max(0, Math.min(255, (num >> 16) + percent))
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + percent))
  const b = Math.max(0, Math.min(255, (num & 0x0000ff) + percent))
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

function onPointer(e: PointerEvent) {
  unlock()
  if (status.value !== 'running') return
  if (animT < 1) return
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = ((e.clientX - rect.left) / rect.width) * W
  const y = ((e.clientY - rect.top) / rect.height) * H
  const gc = Math.floor((x - GRID_X) / CELL)
  const gr = Math.floor((y - GRID_Y) / CELL)

  // 查找点击的方块
  const clicked = blocks.find(b =>
    gc >= b.x && gc < b.x + b.w && gr >= b.y && gr < b.y + b.h
  )

  if (clicked) {
    if (selectedId === clicked.id) {
      selectedId = null
    } else {
      selectedId = clicked.id
      play('click')
    }
    draw()
    return
  }

  // 点击空位：尝试移动选中方块
  if (selectedId && gc >= 0 && gc < COLS && gr >= 0 && gr < ROWS) {
    const block = blocks.find(b => b.id === selectedId)
    if (!block) return
    // 判断方向
    const dx = gc < block.x ? -1 : gc >= block.x + block.w ? 1 : 0
    const dy = gr < block.y ? -1 : gr >= block.y + block.h ? 1 : 0
    if (dx !== 0 || dy !== 0) {
      moveBlock(block, dx, dy)
      draw()
    }
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === ' ') {
    e.preventDefault()
    if (status.value === 'idle' || status.value === 'over' || status.value === 'won') start()
    else togglePause()
    return
  }
  if (status.value !== 'running' || !selectedId || animT < 1) return
  const block = blocks.find(b => b.id === selectedId)
  if (!block) return
  switch (e.key) {
    case 'ArrowUp': e.preventDefault(); moveBlock(block, 0, -1); draw(); break
    case 'ArrowDown': e.preventDefault(); moveBlock(block, 0, 1); draw(); break
    case 'ArrowLeft': e.preventDefault(); moveBlock(block, -1, 0); draw(); break
    case 'ArrowRight': e.preventDefault(); moveBlock(block, 1, 0); draw(); break
  }
}

onMounted(() => {
  const canvas = canvasRef.value!
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
  initLayout()
  draw()
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKey)
})

watch(muted, (m) => {
  if (!m) unlock()
})
</script>

<template>
  <GameShell
    title="华容道"
    :ratio="400/520"
    :show-restart="status !== 'idle'"
    :show-pause="status === 'running' || status === 'paused'"
    :paused="status === 'paused'"
    accent="#ef4444"
    instructions="点击方块选中 · 方向键或点击相邻空位滑动 · 曹操移到底部出口即胜 · 空格 开始/暂停"
    @restart="restart"
    @toggle-pause="togglePause"
  >
    <template #hud>
      <span class="gs-chip">布局 <b>{{ LAYOUTS[layoutIdx].name }}</b></span>
      <span class="gs-chip">步数 <b>{{ moves }}</b></span>
      <span class="gs-chip gs-chip--accent">最优 <b>{{ LAYOUTS[layoutIdx].optimal }}</b></span>
      <span v-if="bestMoves[LAYOUTS[layoutIdx].name]" class="gs-chip">最佳 <b>{{ bestMoves[LAYOUTS[layoutIdx].name] }}</b></span>
    </template>

    <canvas
      ref="canvasRef"
      class="game-canvas"
      @pointerdown="onPointer"
    />

    <template #info>
      <div class="gs-info">
        <h3>目标</h3>
        <p>移动各方块，帮助曹操（2×2 红色大方块）从底部中间的出口移出。方块只能滑入空位，不能跳跃。</p>
        <h3>方块类型</h3>
        <ul>
          <li><b style="color:#dc2626">曹操</b>：2×2 大方块，需移至出口</li>
          <li><b style="color:#f59e0b">关羽</b>：2×1 横向方块</li>
          <li><b style="color:#3b82f6">四将</b>：1×2 竖向方块（张飞/赵云/马超/黄忠）</li>
          <li><b style="color:#94a3b8">卒</b>：1×1 小方块</li>
        </ul>
        <h3>操作</h3>
        <ul>
          <li>点击方块选中（金色边框）</li>
          <li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 滑动选中方块</li>
          <li>或点击相邻空位移动</li>
          <li><kbd>空格</kbd> 开始 / 暂停</li>
        </ul>
        <h3>布局选择</h3>
        <div class="gs-btns" style="margin-top:4px">
          <button
            v-for="(l, i) in LAYOUTS"
            :key="l.name"
            class="gs-btn"
            :class="{ 'gs-btn--ghost': layoutIdx !== i }"
            type="button"
            style="padding:6px 12px;font-size:0.75rem"
            @click="setLayout(i)"
          >{{ l.name }}</button>
        </div>
        <h3>本布局最佳</h3>
        <p class="gs-best" v-if="bestMoves[LAYOUTS[layoutIdx].name]">{{ bestMoves[LAYOUTS[layoutIdx].name] }} 步</p>
        <p v-else style="color:rgb(var(--color-text-secondary-rgb));font-size:0.8125rem">暂无记录</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🏯</div>
          <h2 class="gs-title">华容道</h2>
          <p class="gs-sub">Huarong Dao · 经典滑块拼图</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'paused'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title">已暂停</h2>
          <button class="gs-btn" type="button" @click="resume">继续</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🎉</div>
          <h2 class="gs-title gs-title--win">曹操成功突围！</h2>
          <p class="gs-score">{{ LAYOUTS[layoutIdx].name }} · <b>{{ moves }}</b> 步</p>
          <p class="gs-sub">
            {{ newRecord ? '🏆 新纪录！' : '' }}
            最优参考 {{ LAYOUTS[layoutIdx].optimal }} 步
            {{ bestMoves[LAYOUTS[layoutIdx].name] ? `· 最佳 ${bestMoves[LAYOUTS[layoutIdx].name]} 步` : '' }}
          </p>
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
  cursor: pointer;
}
</style>
