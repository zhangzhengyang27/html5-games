import { describe, expect, it } from 'vitest'
import { ICON_NAMES, getIconSvg } from '@/components/common/iconPaths'

/** 全站实际使用的图标全集（审计于 2026-11-28：src/** 与 index.html 的 ms:* 引用） */
const EXPECTED_NAMES = [
  'apps',
  'arrow_back',
  'arrow_forward',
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
] as const

describe('iconPaths（AppIcon 内置 SVG 映射）', () => {
  it('ICON_NAMES 覆盖全站实际使用的图标，且无多余', () => {
    expect([...ICON_NAMES].sort()).toEqual([...EXPECTED_NAMES].sort())
  })

  it.each(EXPECTED_NAMES)('%s 渲染为非空 SVG 内容', (name) => {
    const svg = getIconSvg(name)
    expect(svg).not.toBeNull()
    expect(svg).toContain('<path')
    expect(svg!.length).toBeGreaterThan(20)
  })

  it('未知图标名返回 null（调用方渲染空 SVG，不崩溃）', () => {
    expect(getIconSvg('nonexistent_icon')).toBeNull()
  })

  it('SVG 内容不携带硬编码颜色（由 currentColor 接管主题色）', () => {
    for (const name of EXPECTED_NAMES) {
      expect(getIconSvg(name)).not.toMatch(/fill="#|stroke="#/)
    }
  })
})
