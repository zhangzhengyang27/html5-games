import { ref, readonly } from 'vue'
import { localGameCategoryMap } from '@/config/games'
import type { LocalGame } from '@/config/games'

/**
 * GameCover 渲染管线（模块级单例）
 *
 * - 离屏 2D 绘制（640×400，16:10）→ webp 编码 → objectURL，图案由 id 哈希决定，
 *   同一款永远一致、款款不同；
 * - coverCache 是真正的模块级缓存（注意：写在 <script setup> 里的 const 是每实例的，
 *   缓存会失效，导致每次挂载都全量重绘）；
 * - webp 编码转移至 worker 线程（coverEncode.worker.ts）：主线程同步
 *   toDataURL('image/webp') 在软件渲染环境每张 ~45-65ms，一次大厅挂载
 *   28 张即 ~1.7s 主线程长任务（页面切换卡顿元凶）；worker 不可用时同步兜底；
 * - 字体竞态防护：只在 Inter 真实可用性发生翻转（不可用 → 可用）时清缓存重绘一次。
 *   旧实现监听三重信号即重绘——在字体源不可达（被墙/离线，无注册字体面）时这些信号
 *   照样触发，缓存被反复清空。check() 对「无注册字体面」返回 true，故该环境永不重建。
 */

const W = 640
const H = 400

const coverCache = new Map<string, string>()
/** 同 id 的在途渲染回调（网格卡与精选卡可能同时挂载同一款） */
const pendingRenders = new Map<
  string,
  { game: LocalGame; callbacks: ((url: string) => void)[] }
>()

const cacheVersion = ref(0)
export const coverVersion = readonly(cacheVersion)

// ── 编码 worker：webp 编码移出主线程（见 coverEncode.worker.ts） ──
let encodeWorker: Worker | null = null
let workerBroken = false

function getEncodeWorker(): Worker | null {
  if (encodeWorker) return encodeWorker
  if (workerBroken) return null
  try {
    const worker = new Worker(new URL('./coverEncode.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = (e: MessageEvent) => {
      const { id, blob } = e.data as { id: string; blob: Blob }
      settleRender(id, URL.createObjectURL(blob))
    }
    worker.onerror = () => {
      // worker 不可用：标记失效，未完成的渲染走同步兜底
      workerBroken = true
      encodeWorker = null
      for (const id of [...pendingRenders.keys()]) settleSync(id)
    }
    encodeWorker = worker
  } catch {
    workerBroken = true
  }
  return encodeWorker
}

function interReady(): boolean {
  return (
    document.fonts.check('700 52px Inter') &&
    document.fonts.check('600 19px Inter')
  )
}

if (typeof document !== 'undefined' && document.fonts) {
  let ready = interReady()
  const regen = () => {
    const now = interReady()
    if (now === ready) return
    ready = now
    if (now && coverCache.size) {
      coverCache.clear()
      cacheVersion.value++
    }
  }
  document.fonts.load('700 52px Inter').then(regen).catch(() => {})
  document.fonts.load('600 19px Inter').then(regen).catch(() => {})
  document.fonts.ready.then(regen).catch(() => {})
  document.fonts.addEventListener('loadingdone', regen)
}

function hash(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

type RGB = [number, number, number]
function hexToRgb(hex: string): RGB {
  const v = hex.replace('#', '')
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]
}
const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r},${g},${b},${a})`

/** 确定性伪随机：基于整数返回 0..1 */
function rand(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** 主视觉几何符号库（线描 + 淡填充，中心 cx,cy / 半径 r） */
function drawGlyph(ctx: Ctx2D, kind: number, cx: number, cy: number, r: number, c: RGB) {
  ctx.save()
  ctx.lineWidth = 3
  ctx.strokeStyle = rgba(c, 0.85)
  ctx.fillStyle = rgba(c, 0.1)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const circle = (rr: number) => {
    ctx.beginPath()
    ctx.arc(cx, cy, rr, 0, Math.PI * 2)
  }
  switch (kind % 8) {
    case 0: {
      // 同心圆
      circle(r)
      ctx.fill()
      ctx.stroke()
      circle(r * 0.55)
      ctx.stroke()
      circle(r * 0.18)
      ctx.fillStyle = rgba(c, 0.7)
      ctx.fill()
      break
    }
    case 1: {
      // 三角
      ctx.beginPath()
      ctx.moveTo(cx, cy - r)
      ctx.lineTo(cx + r * 0.92, cy + r * 0.7)
      ctx.lineTo(cx - r * 0.92, cy + r * 0.7)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    }
    case 2: {
      // 菱形
      ctx.beginPath()
      ctx.moveTo(cx, cy - r)
      ctx.lineTo(cx + r * 0.82, cy)
      ctx.lineTo(cx, cy + r)
      ctx.lineTo(cx - r * 0.82, cy)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(cx, cy - r * 0.45)
      ctx.lineTo(cx + r * 0.37, cy)
      ctx.lineTo(cx, cy + r * 0.45)
      ctx.lineTo(cx - r * 0.37, cy)
      ctx.closePath()
      ctx.stroke()
      break
    }
    case 3: {
      // 准星
      circle(r)
      ctx.stroke()
      circle(r * 0.22)
      ctx.fillStyle = rgba(c, 0.7)
      ctx.fill()
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i
        ctx.beginPath()
        ctx.moveTo(cx + Math.cos(a) * r * 0.4, cy + Math.sin(a) * r * 0.4)
        ctx.lineTo(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85)
        ctx.stroke()
      }
      break
    }
    case 4: {
      // 九宫格
      const n = 3
      const cell = (r * 1.5) / n
      const s = cell * 0.72
      const ox = cx - cell * 1.5 + cell / 2
      const oy = cy - cell * 1.5 + cell / 2
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const on = (i + j * 3 + kind) % 3 !== 0
          ctx.fillStyle = rgba(c, on ? 0.55 : 0.12)
          ctx.beginPath()
          ctx.roundRect(ox + i * cell - s / 2, oy + j * cell - s / 2, s, s, 5)
          ctx.fill()
        }
      }
      break
    }
    case 5: {
      // 波浪
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath()
        for (let x = -r; x <= r; x += 6) {
          const y = cy + k * r * 0.42 + Math.sin((x / r) * Math.PI * 1.4) * r * 0.16
          if (x === -r) ctx.moveTo(cx + x, y)
          else ctx.lineTo(cx + x, y)
        }
        ctx.stroke()
      }
      break
    }
    case 6: {
      // 闪电
      ctx.beginPath()
      ctx.moveTo(cx + r * 0.18, cy - r)
      ctx.lineTo(cx - r * 0.42, cy + r * 0.12)
      ctx.lineTo(cx - r * 0.04, cy + r * 0.12)
      ctx.lineTo(cx - r * 0.18, cy + r)
      ctx.lineTo(cx + r * 0.48, cy - r * 0.18)
      ctx.lineTo(cx + r * 0.08, cy - r * 0.18)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    }
    default: {
      // 四叶
      for (let i = 0; i < 4; i++) {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate((Math.PI / 2) * i)
        ctx.beginPath()
        ctx.ellipse(0, -r * 0.5, r * 0.3, r * 0.52, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
      circle(r * 0.16)
      ctx.fillStyle = rgba(c, 0.85)
      ctx.fill()
    }
  }
  ctx.restore()
}

function drawCover(ctx: Ctx2D, game: LocalGame): void {
  const seed = hash(game.id)
  const meta = localGameCategoryMap.get(game.category)
  const c = hexToRgb(meta?.color ?? '#7170ff')
  const categoryName = meta?.name ?? ''

  // 1. 暗色基底（dark-first，封面不做亮色，与门户同调）
  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H)
  bg.addColorStop(0, '#141519')
  bg.addColorStop(1, '#0b0c0e')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 2. 分类色辉光（位置由哈希决定，克制不喧宾夺主）
  const gx = 120 + rand(seed) * (W - 240)
  const gy = 40 + rand(seed >> 3) * 120
  const glow = ctx.createRadialGradient(gx + 320, gy - 40, 10, gx + 320, gy - 40, 320)
  glow.addColorStop(0, rgba(c, 0.24))
  glow.addColorStop(1, rgba(c, 0))
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  const glow2 = ctx.createRadialGradient(-60, H + 40, 10, -60, H + 40, 300)
  glow2.addColorStop(0, rgba(c, 0.14))
  glow2.addColorStop(1, rgba(c, 0))
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, W, H)

  // 3. 细点阵纹理
  ctx.fillStyle = 'rgba(255,255,255,0.045)'
  for (let x = 24; x < W; x += 28) {
    for (let y = 24; y < H; y += 28) {
      ctx.beginPath()
      ctx.arc(x, y, 1, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 4. 主视觉几何符号（居中偏上）
  drawGlyph(ctx, seed % 8, W / 2, 168, 78, c)

  // 5. 分类 pill（左上）
  ctx.font = '600 19px Inter, system-ui, sans-serif'
  const tw = ctx.measureText(categoryName).width
  const px = 26
  const py = 24
  ctx.fillStyle = rgba(c, 0.16)
  ctx.strokeStyle = rgba(c, 0.42)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(px, py, tw + 28, 32, 16)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = rgba(c, 0.95)
  ctx.textBaseline = 'middle'
  ctx.fillText(categoryName, px + 14, py + 17)

  // 6. 底部标题区渐变压暗，保证标题对比
  const scrim = ctx.createLinearGradient(0, H - 130, 0, H)
  scrim.addColorStop(0, 'rgba(4,4,8,0)')
  scrim.addColorStop(1, 'rgba(4,4,8,0.72)')
  ctx.fillStyle = scrim
  ctx.fillRect(0, H - 130, W, 130)

  // 7. 游戏标题（自适应字号，单行居中于底部）
  const title = game.title
  let fs = 52
  ctx.fillStyle = 'rgba(247,248,248,0.94)'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  do {
    ctx.font = `700 ${fs}px Inter, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`
    fs -= 2
  } while (ctx.measureText(title).width > W - 96 && fs > 26)
  ctx.shadowColor = rgba(c, 0.5)
  ctx.shadowBlur = 18
  ctx.fillText(title, W / 2, H - 40)
  ctx.shadowBlur = 0

  // 8. 内描边（统一卡片质感）
  ctx.strokeStyle = 'rgba(255,255,255,0.07)'
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, W - 1, H - 1)
}

/** 命中缓存的同步读取（未渲染返回 undefined） */
export function getCachedCover(id: string): string | undefined {
  return coverCache.get(id)
}

/**
 * 异步渲染封面并缓存；同 id 并发调用共享同一次渲染。
 * 绘制（快，~2ms）在主线程，webp 编码转移到 worker 线程：
 * 主线程同步 toDataURL('image/webp') 在软件渲染环境每张 ~45-65ms，
 * 一次大厅挂载 28 张即 ~1.7s 主线程长任务（页面切换卡顿元凶）。
 * worker 不可用时回退同步 toDataURL。
 */
export function renderCoverAsync(game: LocalGame, onDone: (url: string) => void): void {
  const id = game.id
  const hit = coverCache.get(id)
  if (hit) {
    onDone(hit)
    return
  }
  const pending = pendingRenders.get(id)
  if (pending) {
    pending.callbacks.push(onDone)
    return
  }
  pendingRenders.set(id, { game, callbacks: [onDone] })

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  drawCover(ctx, game)

  const worker = getEncodeWorker()
  if (!worker) {
    settleSync(id)
    return
  }
  createImageBitmap(canvas)
    .then((bitmap) => worker.postMessage({ id, bitmap }, [bitmap]))
    .catch(() => settleSync(id))
}

function settleRender(id: string, url: string): void {
  coverCache.set(id, url)
  const pending = pendingRenders.get(id)
  if (!pending) return
  pendingRenders.delete(id)
  for (const cb of pending.callbacks) cb(url)
}

/** 同步兜底：worker 不可用时直接 toDataURL（慢但正确） */
function settleSync(id: string): void {
  const pending = pendingRenders.get(id)
  if (!pending) return
  pendingRenders.delete(id)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  drawCover(ctx, pending.game)
  const url = canvas.toDataURL('image/webp', 0.9)
  coverCache.set(id, url)
  for (const cb of pending.callbacks) cb(url)
}
