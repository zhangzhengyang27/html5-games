<script setup lang="ts">
/**
 * GameCover — 程序化生成的统一风格游戏封面（零素材依赖）
 *
 * 设计目标：替代风格不一的运行截图与 emoji 占位，让 80 款游戏拥有
 * 同一套视觉语言——暗色基底 + 分类色辉光 + 确定性几何符号 + 游戏名排版。
 * - 2x 离屏 Canvas（640×400，16:10）渲染为 dataURL；
 * - 图案由 id 哈希决定，同一款永远一致、款款不同；
 * - 模块级缓存，同一游戏只绘制一次。
 */
import { computed, ref } from 'vue'
import { localGameCategoryMap } from '@/config/games'
import type { LocalGame } from '@/config/games'

const props = defineProps<{
  game: LocalGame
}>()

/** 模块级缓存：id -> dataURL（跨组件实例共享） */
const coverCache = new Map<string, string>()

/**
 * 字体竞态防护：font-display:swap 下首次出图可能早于 Inter 就绪，
 * 标题会以系统字体绘制并被缓存。三重信号触发重绘（全部幂等，开销毫秒级）：
 * 1) fonts.load 显式等待 canvas 用到的两个字重（覆盖字体面已注册的常规路径）；
 * 2) fonts.ready 全局就绪兜底；
 * 3) loadingdone 事件（覆盖「模块初始化早于字体面注册」的竞态：load 空 resolve 的场景）。
 * 任一信号就绪即清缓存重绘；字体源不可达（离线）时保持现状不阻塞。
 */
const cacheVersion = ref(0)
if (typeof document !== 'undefined' && document.fonts) {
  const regen = () => {
    if (coverCache.size) {
      coverCache.clear()
      cacheVersion.value++
    }
  }
  document.fonts.load('700 52px Inter').then(regen).catch(() => {})
  document.fonts.load('600 19px Inter').then(regen).catch(() => {})
  document.fonts.ready.then(regen).catch(() => {})
  document.fonts.addEventListener('loadingdone', regen)
}

const W = 640
const H = 400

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

/** 主视觉几何符号库（线描 + 淡填充，中心 cx,cy / 半径 r） */
function drawGlyph(ctx: CanvasRenderingContext2D, kind: number, cx: number, cy: number, r: number, c: RGB) {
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

function renderCover(game: LocalGame): string {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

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
  const pillText = categoryName
  ctx.font = '600 19px Inter, system-ui, sans-serif'
  const tw = ctx.measureText(pillText).width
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
  ctx.fillText(pillText, px + 14, py + 17)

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

  return canvas.toDataURL('image/webp', 0.9)
}

const coverSrc = computed(() => {
  void cacheVersion.value // 字体就绪清缓存后触发依赖重算
  const key = props.game.id
  const hit = coverCache.get(key)
  if (hit) return hit
  const url = renderCover(props.game)
  coverCache.set(key, url)
  return url
})
</script>

<template>
  <img class="game-cover" :src="coverSrc" :alt="`${game.title} 封面`" draggable="false" />
</template>

<style scoped>
.game-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
}
</style>
