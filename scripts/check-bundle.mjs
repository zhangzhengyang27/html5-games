/**
 * 首屏体积守卫：解析 dist/index.html 实际引用的 JS（script src + modulepreload），
 * 逐个 gzip 求和并与预算（默认 150KB）比较，超出则非零退出。
 * 首屏集合取自 index.html 本身——浏览器首屏真实加载的正是这些文件，
 * 此后任何让大依赖（如 PixiJS）回流首屏的改动都会在 CI 上变红。
 *
 * 用法：node scripts/check-bundle.mjs [distDir]（默认 dist，需先 pnpm build）
 */
import { readFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** 首屏体积预算（gzip 字节）：现状约 55–70KB，留余量防误报 */
export const BUDGET_BYTES = 150 * 1024

/** 提取首屏 JS 引用（script src + modulepreload href），去重、保持出现顺序 */
export function parseFirstScreenAssets(html) {
  const refs = []
  const re = /(?:\bsrc="|\bhref=")(\/assets\/[^"]+\.js)"/g
  let m
  while ((m = re.exec(html)) !== null) {
    if (!refs.includes(m[1])) refs.push(m[1])
  }
  return refs
}

/** 预算判定：总额 ≤ 预算即通过 */
export function checkBudget(totalBytes, budgetBytes = BUDGET_BYTES) {
  return { ok: totalBytes <= budgetBytes, totalBytes, budgetBytes }
}

/**
 * 空引用集合视为异常：若 Vite 输出格式变化导致正则匹配不到资源，
 * total=0 会静默 PASS 使守卫失效——必须显式 FAIL 让 CI 变红。
 */
export function ensureAssetsFound(assets) {
  if (!assets.length) {
    throw new Error(
      'check-bundle: 未在 index.html 中解析到任何首屏 JS 引用——Vite 输出格式可能已变化，请人工核查解析正则',
    )
  }
  return assets
}

function runMain() {
  const distDir = process.argv[2] ?? 'dist'
  const htmlPath = join(distDir, 'index.html')
  if (!existsSync(htmlPath)) {
    console.error(`check-bundle: 未找到 ${htmlPath}，请先 pnpm build`)
    process.exit(1)
  }
  let assets
  try {
    assets = ensureAssetsFound(parseFirstScreenAssets(readFileSync(htmlPath, 'utf8')))
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  }
  let total = 0
  for (const asset of assets) {
    const gz = gzipSync(readFileSync(join(distDir, asset)))
    total += gz.length
    console.log(`  ${asset}  ${(gz.length / 1024).toFixed(1)}KB gzip`)
  }
  const result = checkBudget(total)
  const kb = (bytes) => (bytes / 1024).toFixed(1)
  console.log(
    `首屏 JS 合计 ${kb(result.totalBytes)}KB gzip / 预算 ${kb(result.budgetBytes)}KB → ${result.ok ? 'PASS' : 'FAIL'}`,
  )
  if (!result.ok) process.exit(1)
}

// 仅直接执行时运行 CLI（被测试 import 时不执行）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMain()
}
