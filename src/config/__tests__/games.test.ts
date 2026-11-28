import { describe, expect, it } from 'vitest'
import { localGames, localGameCategories, localGameCategoryMap } from '@/config/games'

/**
 * 游戏元数据完整性测试。
 * 注意：总款数 79 与 README / index.html meta / package.json description 的文案联动，
 * 调整游戏列表后需同步这三处文档，本测试即为防漂移哨兵。
 */
describe('config/games 数据完整性', () => {
  it('总数为 79（与 README/index.html/package.json 文案一致）', () => {
    expect(localGames).toHaveLength(79)
  })

  it('id 无重复', () => {
    const ids = localGames.map((g) => g.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('sortOrder 无重复且单调可用作默认排序', () => {
    const orders = localGames.map((g) => g.sortOrder)
    expect(new Set(orders).size).toBe(orders.length)
  })

  it('每款游戏的必填字段非空、category 合法', () => {
    const validCategories = new Set(localGameCategories.map((c) => c.id))
    for (const g of localGames) {
      expect(g.id, g.id).toMatch(/^[a-z0-9-]+$/)
      expect(g.title.length, g.id).toBeGreaterThan(0)
      expect(g.description.length, g.id).toBeGreaterThan(0)
      expect(validCategories.has(g.category), g.id).toBe(true)
      expect(g.tags.length, g.id).toBeGreaterThan(0)
    }
  })

  it('每个分类至少有一款游戏，且分类色可被解析', () => {
    for (const cat of localGameCategories) {
      expect(localGames.filter((g) => g.category === cat.id).length, cat.id).toBeGreaterThan(0)
      expect(cat.color, cat.id).toMatch(/^#[0-9a-fA-F]{6}$/)
    }
  })

  it('id 与 src/games/<id>.vue 文件一一对应（无缺文件/无孤儿文件）', () => {
    const modules = import.meta.glob('/src/games/*.vue')
    const fileIds = new Set(
      Object.keys(modules).map((p) => p.replace('/src/games/', '').replace('.vue', ''))
    )
    const configIds = new Set(localGames.map((g) => g.id))
    for (const id of configIds) {
      expect(fileIds.has(id), `配置有但缺文件: ${id}`).toBe(true)
    }
    expect(fileIds.size).toBe(configIds.size)
  })

  it('核心精选分组 ≥ 4 款（HallHero 精选横带满排）', () => {
    const featured = localGames.filter((g) => g.group === '核心精选')
    expect(featured.length).toBeGreaterThanOrEqual(4)
  })

  it('localGameCategoryMap 覆盖全部分类', () => {
    expect(localGameCategoryMap.size).toBe(localGameCategories.length)
  })

  it('keyboardOnly 恰好标记 14 款键盘专用游戏（触屏不可玩口径，与 README 一致）', () => {
    const expected = new Set([
      'bomberman-game',
      'bounce-ball-game',
      'commando-game',
      'crossy-road-game',
      'maze-survival-game',
      'metroidvania-game',
      'pacman-game',
      'roguelike-dungeon-game',
      'shootemup-game',
      'sokoban-game',
      'space-shooter-game',
      'super-mario-game',
      'typing-game',
      'zelda-adventure-game',
    ])
    const marked = new Set(localGames.filter((g) => g.keyboardOnly).map((g) => g.id))
    expect(marked).toEqual(expected)
  })
})
