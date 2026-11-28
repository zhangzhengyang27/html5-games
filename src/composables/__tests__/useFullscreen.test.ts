import { describe, expect, it } from 'vitest'
import {
  createFullscreenController,
  type FullscreenDoc,
  type FullscreenTarget,
} from '@/composables/useFullscreen'

/** 最小 Document 替身：只实现 FullscreenDoc 契约，记录调用并支持手动派发事件 */
function makeFakeDoc(fullscreenEnabled = true) {
  const listeners = new Map<string, Set<() => void>>()
  const exit = { calls: 0 }
  const doc: FullscreenDoc = {
    fullscreenEnabled,
    fullscreenElement: null,
    exitFullscreen() {
      exit.calls++
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
  }
  return {
    doc,
    exitCalls: () => exit.calls,
    emit: (type: string) => listeners.get(type)?.forEach((fn) => fn()),
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
  }
}

/** 记录 requestFullscreen 调用的目标元素替身 */
function makeFakeTarget(requested: string[], name: string): FullscreenTarget {
  return {
    requestFullscreen: () => {
      requested.push(name)
    },
  } as unknown as FullscreenTarget
}

describe('createFullscreenController（GameShell 全屏按钮）', () => {
  it('isSupported 跟随 doc.fullscreenEnabled', () => {
    const supported = createFullscreenController(makeFakeDoc(true).doc)
    const unsupported = createFullscreenController(makeFakeDoc(false).doc)
    expect(supported.isSupported.value).toBe(true)
    expect(unsupported.isSupported.value).toBe(false)
  })

  it('未全屏时 toggle 对目标元素调用 requestFullscreen', () => {
    const fake = makeFakeDoc(true)
    const ctrl = createFullscreenController(fake.doc)
    const requested: string[] = []
    ctrl.toggle(makeFakeTarget(requested, 'shell'))
    expect(requested).toEqual(['shell'])
    expect(fake.exitCalls()).toBe(0)
  })

  it('已全屏时 toggle 调用 exitFullscreen 而非再次请求', () => {
    const fake = makeFakeDoc(true)
    fake.doc.fullscreenElement = {} as Element
    const ctrl = createFullscreenController(fake.doc)
    const requested: string[] = []
    ctrl.toggle(makeFakeTarget(requested, 'shell'))
    expect(requested).toEqual([])
    expect(fake.exitCalls()).toBe(1)
  })

  it('环境不支持全屏时 toggle 为空操作', () => {
    const fake = makeFakeDoc(false)
    const ctrl = createFullscreenController(fake.doc)
    const requested: string[] = []
    ctrl.toggle(makeFakeTarget(requested, 'shell'))
    expect(requested).toEqual([])
    expect(fake.exitCalls()).toBe(0)
  })

  it('sync() 依据 doc.fullscreenElement 更新 isFullscreen', () => {
    const fake = makeFakeDoc(true)
    const ctrl = createFullscreenController(fake.doc)
    expect(ctrl.isFullscreen.value).toBe(false)
    fake.doc.fullscreenElement = {} as Element
    ctrl.sync()
    expect(ctrl.isFullscreen.value).toBe(true)
    fake.doc.fullscreenElement = null
    ctrl.sync()
    expect(ctrl.isFullscreen.value).toBe(false)
  })

  it('attach/detach 注册并移除 fullscreenchange 监听', () => {
    const fake = makeFakeDoc(true)
    const ctrl = createFullscreenController(fake.doc)
    ctrl.attach()
    expect(fake.listenerCount('fullscreenchange')).toBe(1)
    fake.doc.fullscreenElement = {} as Element
    fake.emit('fullscreenchange')
    expect(ctrl.isFullscreen.value).toBe(true)
    ctrl.detach()
    expect(fake.listenerCount('fullscreenchange')).toBe(0)
  })
})
