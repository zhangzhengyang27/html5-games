import { onUnmounted } from 'vue'

interface AnimationLoopOptions {
  pauseWhenHidden?: boolean
}

export function useAnimationLoop(options: AnimationLoopOptions = {}) {
  const { pauseWhenHidden = false } = options

  let animationId = 0
  let frameHandler: ((timestamp: number) => void) | null = null
  const cleanupTasks: Array<() => void> = []

  const stopLoop = (): void => {
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = 0
    }
  }

  const startLoop = (handler: (timestamp: number) => void): void => {
    frameHandler = handler
    stopLoop()
    const tick = (timestamp: number): void => {
      if (!frameHandler) return
      if (!(pauseWhenHidden && document.hidden)) frameHandler(timestamp)
      animationId = requestAnimationFrame(tick)
    }
    animationId = requestAnimationFrame(tick)
  }

  const registerTargetEvent = (
    targetOrFactory: EventTarget | (() => EventTarget | undefined),
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean
  ): (() => void) => {
    const target = typeof targetOrFactory === 'function' ? targetOrFactory() : targetOrFactory
    if (!target) return () => {}
    target.addEventListener(type, listener, options)
    const cleanup = () => target.removeEventListener(type, listener, options)
    cleanupTasks.push(cleanup)
    return cleanup
  }

  onUnmounted(() => {
    stopLoop()
    frameHandler = null
    while (cleanupTasks.length) cleanupTasks.pop()?.()
  })

  return { startLoop, stopLoop, registerTargetEvent }
}
