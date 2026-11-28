/**
 * 生成 src/components/common/iconPaths.ts
 * 来源：@material-symbols/svg-300/outlined/{name}.svg（viewBox 0 -960 960 960）
 * 用法：pnpm icons:generate；新增/移除图标时更新 NAMES 并重跑。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const NAMES = [
  'apps',
  'arrow_back',
  'casino',
  'chevron_left',
  'chevron_right',
  'close',
  'close_fullscreen',
  'error',
  'expand_content',
  'expand_less',
  'expand_more',
  'extension',
  'grid_on',
  'info',
  'keyboard',
  'music_note',
  'music_off',
  'pause',
  'play_arrow',
  'restart_alt',
  'search',
  'search_off',
  'sports_esports',
  'star',
  'toys',
  'undo',
  'videogame_asset_off',
  'volume_off',
  'volume_up',
  'workspace_premium',
]

/** SVG 包与字体包图标集不同步时的别名映射：调用方仍写原名，生成时取替代图形 */
const ALIASES = {
  expand_less: 'keyboard_arrow_up',
  expand_more: 'keyboard_arrow_down',
}

const require = createRequire(import.meta.url)
const pkgDir = require.resolve('@material-symbols/svg-300/package.json')
// require.resolve 返回纯文件系统路径，直接用 node:path 拼接即可
// （旧写法 new URL('.', 'file://' + pkgDir) 在路径含空格/非 ASCII 时会因 percent-encoding 出错）
const outDir = join(dirname(pkgDir), 'outlined') + '/'

const entries = []
for (const name of NAMES) {
  const file = ALIASES[name] ?? name
  const svg = readFileSync(`${outDir}${file}.svg`, 'utf8')
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim()
  if (!inner.startsWith('<path')) {
    throw new Error(`${name}(${file}): 内容不以 <path 开头，请人工核查`)
  }
  const comment = ALIASES[name] ? ` // 别名自 ${file}` : ''
  entries.push(`  '${name}': '${inner}',${comment}`)
}

const out = `/**
 * 由 scripts/generate-icons.mjs 生成（来源 @material-symbols/svg-300/outlined）。
 * 勿手改；图标变更请更新生成脚本中的 NAMES 并执行 \`pnpm icons:generate\`。
 * 取代 material-symbols 全量图标字体（woff2 约 3.78MB → 0），颜色由 SVG currentColor 接管。
 */
export const ICON_NAMES = [
${NAMES.map((n) => `  '${n}',`).join('\n')}
] as const

export type IconName = (typeof ICON_NAMES)[number]

const ICONS: Record<string, string> = {
${entries.join('\n')}
}

/** 返回图标内部 SVG 内容（<path>…）；未知图标名返回 null。 */
export function getIconSvg(name: string): string | null {
  return ICONS[name] ?? null
}
`

writeFileSync(new URL('../src/components/common/iconPaths.ts', import.meta.url), out)
console.log(`iconPaths.ts 已生成：${NAMES.length} 个图标`)
