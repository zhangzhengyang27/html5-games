import { describe, expect, it } from 'vitest'
import { createBgmPlan, hashKey, mulberry32 } from '@/composables/useGameBgm'

describe('useGameBgm 计划生成（纯函数）', () => {
  it('同一 seedKey 计划完全确定（款款一致）', () => {
    expect(createBgmPlan('五子棋')).toEqual(createBgmPlan('五子棋'))
  })

  it('hashKey 稳定且为 32 位无符号整数', () => {
    expect(hashKey('贪吃蛇')).toBe(hashKey('贪吃蛇'))
    expect(hashKey('贪吃蛇')).toBeLessThanOrEqual(0xffffffff)
    expect(hashKey('贪吃蛇')).toBeGreaterThan(0)
  })

  it('mulberry32 输出确定性且落在 0..1', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    for (let i = 0; i < 100; i++) {
      const v = a()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      expect(v).toBe(b())
    }
  })

  it('计划参数落在设计区间内', () => {
    const p = createBgmPlan('俄罗斯方块')
    expect(p.tempo).toBeGreaterThanOrEqual(82)
    expect(p.tempo).toBeLessThanOrEqual(118)
    expect(p.rootMidi).toBeGreaterThanOrEqual(45)
    expect(p.rootMidi).toBeLessThanOrEqual(52)
    expect(['majorPentatonic', 'minorPentatonic', 'dorian']).toContain(p.scaleName)
    expect(p.progression).toHaveLength(4)
    expect(['sine', 'triangle']).toContain(p.arpWave)
  })

  it('三层编制结构：32 步循环、低音≥8 步、铺底 2 次、音高在可听区间', () => {
    const p = createBgmPlan('飞机大战')
    expect(p.arpNotes).toHaveLength(32)
    expect(p.bassNotes).toHaveLength(32)
    expect(p.padNotes).toHaveLength(32)
    const bassHits = p.bassNotes.filter((n) => n !== null)
    expect(bassHits.length).toBeGreaterThanOrEqual(8)
    expect(p.padNotes.filter((n) => n !== null)).toHaveLength(2)
    const allMidi = [
      ...(p.arpNotes.filter((n) => n !== null) as number[]),
      ...(bassHits as number[]),
      ...(p.padNotes.filter((n) => n !== null) as number[][]).flat(),
    ]
    for (const m of allMidi) {
      expect(m).toBeGreaterThanOrEqual(21)
      expect(m).toBeLessThanOrEqual(96)
      expect(Number.isFinite(m)).toBe(true)
    }
  })

  it('80 款游戏标题至少分化出 4 种速度与 6 首不同曲子', () => {
    const titles = ['五子棋', '贪吃蛇', '飞机大战', '俄罗斯方块', '坦克大战', '泡泡风暴', '接水管', '是男人就下 100 层']
    const plans = titles.map((t) => createBgmPlan(t))
    expect(new Set(plans.map((p) => p.tempo)).size).toBeGreaterThanOrEqual(4)
    expect(new Set(plans.map((p) => JSON.stringify(p))).size).toBeGreaterThanOrEqual(6)
  })
})
