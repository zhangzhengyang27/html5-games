import { beforeEach, describe, expect, it } from 'vitest'
import { readHighScore, writeHighScore } from '@/utils/highScore'

// node 测试环境无 localStorage：注入内存桩模拟真实契约
const store = new Map<string, string>()
function installStorage() {
  ;(globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
  }
}

beforeEach(() => {
  store.clear()
  installStorage()
})

describe('readHighScore / writeHighScore', () => {
  it('读缺失键返回 0', () => {
    expect(readHighScore('h5g:missing-best')).toBe(0)
  })

  it('写入后可读回', () => {
    writeHighScore('h5g:demo-best', 42)
    expect(readHighScore('h5g:demo-best')).toBe(42)
  })

  it('非数值内容按 0 处理（Number NaN 短路）', () => {
    store.set('h5g:bad-best', 'abc')
    expect(readHighScore('h5g:bad-best')).toBe(0)
  })

  it('storage 抛异常时读取降级为 0', () => {
    ;(globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(readHighScore('h5g:x-best')).toBe(0)
  })

  it('storage 抛异常时写入静默忽略', () => {
    ;(globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(() => writeHighScore('h5g:x-best', 1)).not.toThrow()
  })
})
