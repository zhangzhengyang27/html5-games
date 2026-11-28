import { describe, expect, it } from 'vitest'
import { checkBudget, ensureAssetsFound, parseFirstScreenAssets } from '../check-bundle.mjs'

const SAMPLE_HTML = `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" crossorigin href="/assets/index-abc.css">
    <link rel="modulepreload" crossorigin href="/assets/vendor-vendor-aaa.js">
    <link rel="modulepreload" crossorigin href="/assets/index-entry-bbb.js">
    <link rel="icon" href="/favicon.svg">
  </head>
  <body>
    <div id="app"></div>
    <script type="module" crossorigin src="/assets/index-entry-bbb.js"></script>
  </body>
</html>`

describe('check-bundle 首屏体积守卫', () => {
  it('解析 dist/index.html 的首屏 JS（script src + modulepreload），去重且不含 css/非 assets 资源', () => {
    expect(parseFirstScreenAssets(SAMPLE_HTML)).toEqual([
      '/assets/vendor-vendor-aaa.js',
      '/assets/index-entry-bbb.js',
    ])
  })

  it('无引用时返回空数组', () => {
    expect(parseFirstScreenAssets('<html><body><p>hi</p></body></html>')).toEqual([])
  })

  it('checkBudget：低于预算通过', () => {
    expect(checkBudget(10_000, 150 * 1024).ok).toBe(true)
  })

  it('checkBudget：等于预算通过（≤），超出失败', () => {
    expect(checkBudget(150 * 1024, 150 * 1024).ok).toBe(true)
    expect(checkBudget(150 * 1024 + 1, 150 * 1024).ok).toBe(false)
  })

  it('checkBudget：返回总额与预算便于报告输出', () => {
    const r = checkBudget(2048, 1024)
    expect(r.totalBytes).toBe(2048)
    expect(r.budgetBytes).toBe(1024)
  })

  it('首屏引用集合为空时必须抛错（Vite 输出格式变化时守卫不得静默 PASS）', () => {
    expect(() => ensureAssetsFound([])).toThrow(/未在 index\.html 中解析到任何首屏 JS/)
  })

  it('非空引用集合原样通过', () => {
    const assets = ['/assets/index-entry-bbb.js']
    expect(ensureAssetsFound(assets)).toEqual(assets)
  })
})
