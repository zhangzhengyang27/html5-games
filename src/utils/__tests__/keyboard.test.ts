import { describe, expect, it } from 'vitest'
import { isTypingTarget } from '@/utils/keyboard'

/** 构造最小事件桩：isTypingTarget 只读 target 的 tagName / isContentEditable */
function fakeEvent(target: unknown) {
  return { target } as KeyboardEvent
}

describe('isTypingTarget', () => {
  it.each(['INPUT', 'TEXTAREA', 'SELECT'])('文本类元素 %s 返回 true', (tagName) => {
    expect(isTypingTarget(fakeEvent({ tagName }))).toBe(true)
  })

  it('contentEditable 元素返回 true', () => {
    expect(isTypingTarget(fakeEvent({ tagName: 'DIV', isContentEditable: true }))).toBe(true)
  })

  it('普通元素（DIV/BUTTON）返回 false', () => {
    expect(isTypingTarget(fakeEvent({ tagName: 'DIV', isContentEditable: false }))).toBe(false)
    expect(isTypingTarget(fakeEvent({ tagName: 'BUTTON', isContentEditable: false }))).toBe(false)
  })

  it('target 为空返回 false', () => {
    expect(isTypingTarget(fakeEvent(null))).toBe(false)
  })
})
