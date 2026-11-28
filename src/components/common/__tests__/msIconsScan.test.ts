import { describe, expect, it } from 'vitest'
import { extractMsIcons, stripComments } from '@/components/common/__tests__/msIconsScan'

describe('msIconsScan 源码扫描辅助', () => {
  it('stripComments 剥离块注释 / HTML 注释 / 整行注释', () => {
    const src = [
      '// ms:full_line_comment',
      '/* ms:in_block_comment */',
      '<!-- ms:in_html_comment -->',
      "icon: 'ms:real_usage'",
    ].join('\n')
    const stripped = stripComments(src)
    expect(stripped).not.toContain('ms:full_line_comment')
    expect(stripped).not.toContain('ms:in_block_comment')
    expect(stripped).not.toContain('ms:in_html_comment')
    expect(stripped).toContain("icon: 'ms:real_usage'")
  })

  it('stripComments 不误伤 URL 中的 //', () => {
    expect(stripComments('const u = "https://example.com/a"')).toContain('https://example.com/a')
  })

  it('extractMsIcons 提取去重后的 ms: 图标名', () => {
    const src = [
      "icon=\"ms:search\"",
      "icon: 'ms:play_arrow'",
      "icon: 'ms:search'",
    ].join('\n')
    expect(extractMsIcons(src).sort()).toEqual(['play_arrow', 'search'])
  })

  it('已注释掉的 ms: 引用不计入', () => {
    const src = [
      '// 不可用 ms:catching_pokemon —— 历史弃用',
      '/* ms:also_commented */',
      "icon: 'ms:star'",
    ].join('\n')
    expect(extractMsIcons(src)).toEqual(['star'])
  })
})
