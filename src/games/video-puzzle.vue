<template>
  <GameShell
    title="视频拼图"
    :ratio="1.4"
    :show-restart="true"
    accent="#818cf8"
    instructions="拖动碎片到对应格子，吸附正确即归位 · 拼满全部格子获胜"
    @restart="start"
  >
    <template #hud>
      <span class="gs-chip"
        >已归位 <b>{{ placedCount }}/{{ pieces.length }}</b></span
      >
      <span class="gs-chip"
        >步数 <b>{{ moves }}</b></span
      >
      <span class="gs-chip"
        >用时 <b>{{ seconds }}s</b></span
      >
      <span class="gs-chip gs-chip--accent"
        >最佳 <b>{{ bestMoves || '—' }}</b></span
      >
    </template>

    <div ref="stageRef" class="stage">
      <canvas ref="sourceCanvasRef" class="hidden-source" />
      <video ref="videoRef" class="hidden-source" muted loop playsinline />
      <canvas ref="guideCanvasRef" class="guide" />
      <canvas
        v-for="(piece, index) in pieces"
        :key="piece.id"
        :ref="(el) => setTileRef(el, index)"
        class="tile"
        :class="{ locked: piece.locked }"
        :style="{
          width: `${pieceWidth}px`,
          height: `${pieceHeight}px`,
          left: `${piece.x}px`,
          top: `${piece.y}px`,
          zIndex: piece.z,
        }"
        @pointerdown="startDrag($event, piece.id)"
      />
    </div>

    <template #info>
      <div class="gs-info">
        <h3>玩法</h3>
        <p>画面被切成若干块并打乱。拖动碎片靠近它正确的格子会自动吸附归位，全部归位即完成拼图。</p>
        <h3>计分</h3>
        <ul>
          <li>步数越少越高效</li>
          <li>记录最少步数最佳成绩</li>
        </ul>
        <h3>最佳步数</h3>
        <p class="gs-best">{{ bestMoves || '—' }}</p>
      </div>
    </template>

    <template #overlay>
      <div v-if="status === 'idle'" class="gs-overlay">
        <div class="gs-card">
          <div class="gs-emoji">🧩</div>
          <h2 class="gs-title">视频拼图</h2>
          <p class="gs-sub">把动画画面拼回原样</p>
          <button class="gs-btn" type="button" @click="start">开始游戏</button>
        </div>
      </div>
      <div v-else-if="status === 'won'" class="gs-overlay">
        <div class="gs-card">
          <h2 class="gs-title gs-title--win">拼图完成！</h2>
          <p class="gs-score">
            <b>{{ moves }}</b> 步 · {{ seconds }}s
          </p>
          <p class="gs-sub">{{ newRecord ? '🎉 新纪录！' : `最佳 ${bestMoves} 步` }}</p>
          <button class="gs-btn" type="button" @click="start">再来一局</button>
        </div>
      </div>
    </template>
  </GameShell>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import GameShell from '@/components/games/GameShell.vue'
import { useCanvasStage } from '@/composables/useCanvas'
import { useGameAudio } from '@/composables/useGameAudio'

const { play, unlock } = useGameAudio()

const BEST_KEY = 'h5g:video-puzzle-best'
const rows = 3
const cols = 3

const stageRef = ref(null)
const videoRef = ref(null)
const guideCanvasRef = ref(null)
const pieces = ref([])
const tileRefs = ref([])
const status = ref('idle')
const moves = ref(0)
const seconds = ref(0)
const bestMoves = ref(readBest())
const newRecord = ref(false)

const {
  canvasRef: sourceCanvasRef,
  ctxRef: sourceCtxRef,
  size,
  startLoop,
  registerTargetEvent,
} = useCanvasStage({ pauseWhenHidden: true, clearOnResize: false })

const pieceWidth = computed(() => Math.floor(size.width / cols))
const pieceHeight = computed(() => Math.floor(size.height / rows))
const placedCount = computed(() => pieces.value.filter((p) => p.locked).length)

let draggingId = null
let dragOrigin = { x: 0, y: 0 }
let maxZIndex = 10
let timer = 0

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
const homeX = (col) => col * pieceWidth.value
const homeY = (row) => row * pieceHeight.value

const setTileRef = (el, index) => {
  if (el) {
    tileRefs.value[index] = el
    syncTileBuffers()
  }
}

function buildPieces() {
  pieces.value = []
  tileRefs.value = []
  const w = pieceWidth.value
  const h = pieceHeight.value
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      pieces.value.push({
        id: `${col}-${row}`,
        row,
        col,
        x: Math.random() * Math.max(1, size.width - w),
        y: Math.random() * Math.max(1, size.height - h),
        z: maxZIndex - 1,
        locked: false,
      })
    }
  }
}

function syncTileBuffers() {
  const dpr = size.dpr || 1
  tileRefs.value.forEach((tile) => {
    if (!tile) return
    tile.width = Math.round(pieceWidth.value * dpr)
    tile.height = Math.round(pieceHeight.value * dpr)
    const tc = tile.getContext('2d')
    tc.setTransform(dpr, 0, 0, dpr, 0, 0)
  })
}

function start() {
  unlock()
  moves.value = 0
  seconds.value = 0
  newRecord.value = false
  buildPieces()
  syncTileBuffers()
  status.value = 'playing'
  startTimer()
  play('start')
}
function startTimer() {
  stopTimer()
  timer = window.setInterval(() => (seconds.value += 1), 1000)
}
function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = 0
  }
}

function drawGuide() {
  const g = guideCanvasRef.value
  const video = videoRef.value
  if (!g || !video || video.readyState < 2) return
  const dpr = size.dpr || 1
  if (g.width !== Math.round(size.width * dpr)) {
    g.width = Math.round(size.width * dpr)
    g.height = Math.round(size.height * dpr)
  }
  const gc = g.getContext('2d')
  gc.setTransform(dpr, 0, 0, dpr, 0, 0)
  gc.clearRect(0, 0, size.width, size.height)
  gc.globalAlpha = 0.18
  gc.drawImage(video, 0, 0, size.width, size.height)
  gc.globalAlpha = 1
  gc.strokeStyle = 'rgba(129,140,248,0.5)'
  gc.lineWidth = 1.5
  gc.setLineDash([6, 6])
  for (let r = 0; r <= rows; r++) {
    gc.beginPath()
    gc.moveTo(0, r * pieceHeight.value)
    gc.lineTo(size.width, r * pieceHeight.value)
    gc.stroke()
  }
  for (let c = 0; c <= cols; c++) {
    gc.beginPath()
    gc.moveTo(c * pieceWidth.value, 0)
    gc.lineTo(c * pieceWidth.value, size.height)
    gc.stroke()
  }
  gc.setLineDash([])
}

function renderPieces() {
  const sourceCanvas = sourceCanvasRef.value
  const video = videoRef.value
  const sourceContext = sourceCtxRef.value
  if (!sourceCanvas || !video || !sourceContext || video.readyState < 2) return

  sourceContext.clearRect(0, 0, size.width, size.height)
  sourceContext.drawImage(video, 0, 0, size.width, size.height)
  drawGuide()

  tileRefs.value.forEach((tile, index) => {
    const piece = pieces.value[index]
    if (!tile || !piece) return
    const tc = tile.getContext('2d')
    const dpr = size.dpr || 1
    tc.clearRect(0, 0, pieceWidth.value, pieceHeight.value)
    tc.drawImage(
      sourceCanvas,
      -piece.col * pieceWidth.value * dpr,
      -piece.row * pieceHeight.value * dpr,
      size.width * dpr,
      size.height * dpr
    )
  })
}

function getPoint(event) {
  const rect = stageRef.value.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}
function startDrag(event, id) {
  if (status.value !== 'playing') return
  const piece = pieces.value.find((p) => p.id === id)
  if (!piece || piece.locked) return
  draggingId = id
  dragOrigin = getPoint(event)
  piece.z = ++maxZIndex
  play('click')
}
function handleMove(event) {
  if (!draggingId) return
  const piece = pieces.value.find((p) => p.id === draggingId)
  if (!piece) return
  const p = getPoint(event)
  piece.x += p.x - dragOrigin.x
  piece.y += p.y - dragOrigin.y
  dragOrigin = p
}
function handleUp() {
  if (!draggingId) return
  const piece = pieces.value.find((p) => p.id === draggingId)
  draggingId = null
  if (!piece) return
  moves.value += 1
  const hx = homeX(piece.col)
  const hy = homeY(piece.row)
  if (Math.abs(piece.x - hx) < 34 && Math.abs(piece.y - hy) < 34) {
    piece.x = hx
    piece.y = hy
    piece.locked = true
    play('coin')
    if (pieces.value.every((p) => p.locked)) win()
  } else {
    play('move')
  }
}
function win() {
  status.value = 'won'
  stopTimer()
  if (!bestMoves.value || moves.value < bestMoves.value) {
    bestMoves.value = moves.value
    newRecord.value = true
    writeBest(moves.value)
  }
  play('win')
}

watch(
  () => [size.width, size.height, size.dpr],
  () => {
    if (size.width && size.height) syncTileBuffers()
  }
)

onMounted(async () => {
  const video = videoRef.value
  if (!video) return
  video.src = '/games/media/mov_bbb.mp4'
  buildPieces()
  try {
    await video.play()
  } catch {
    /* 自动播放可能被拦截，循环渲染仍会绘制首帧 */
  }
  registerTargetEvent(window, 'pointermove', handleMove)
  registerTargetEvent(window, 'pointerup', handleUp)
  startLoop(renderPieces)
})
onBeforeUnmount(() => {
  videoRef.value?.pause()
  stopTimer()
})
</script>

<style scoped>
.stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0b1020;
}
.guide {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.tile {
  position: absolute;
  display: block;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.5);
  cursor: grab;
  touch-action: none;
}
.tile:active {
  cursor: grabbing;
}
.tile.locked {
  box-shadow: 0 0 0 2px #818cf8;
  cursor: default;
}
.hidden-source {
  position: absolute;
  top: -9999px;
  left: -9999px;
  opacity: 0;
  pointer-events: none;
}
</style>
