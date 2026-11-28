import { describe, expect, it } from 'vitest'
import { ICON_NAMES, getIconSvg } from '@/components/common/iconPaths'
import { scanUsedIconNames } from '@/components/common/__tests__/msIconsScan'

/** 全站源码中实际使用的图标名（扫描 ms: 引用，注释不计入） */
const usedIcons = [...scanUsedIconNames()].sort()
/** 当前内置映射覆盖的图标名 */
const coveredIcons = [...ICON_NAMES].sort()

describe('iconPaths（AppIcon 内置 SVG 映射）', () => {
  it('全站实际使用的 ms: 图标与 ICON_NAMES 完全一致（双向防漂移：漏生成或图标闲置都变红）', () => {
    expect(usedIcons).toEqual(coveredIcons)
  })

  it.each(coveredIcons)('%s 渲染为非空 SVG 内容', (name) => {
    const svg = getIconSvg(name)
    expect(svg).not.toBeNull()
    expect(svg).toContain('<path')
    expect(svg!.length).toBeGreaterThan(20)
  })

  it('未知图标名返回 null（调用方渲染空 SVG，不崩溃）', () => {
    expect(getIconSvg('nonexistent_icon')).toBeNull()
  })

  it('SVG 内容不携带硬编码颜色（由 currentColor 接管主题色）', () => {
    for (const name of coveredIcons) {
      expect(getIconSvg(name)).not.toMatch(/fill="#|stroke="#/)
    }
  })
})
