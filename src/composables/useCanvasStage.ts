import {
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  type Ref,
  type ShallowRef,
} from 'vue'

interface CanvasStageSize {
  width: number
  height: number
  pixelWidth: number
  pixelHeight: number
  dpr: number
}

interface CanvasStageOptions {
  autoResize?: boolean
  dprCap?: number
  pauseWhenHidden?: boolean
  clearOnResize?: boolean
}

export function useCanvasStage(options: CanvasStageOptions = {}) {
  const { autoResize = true, dprCap = 2, pauseWhenHidden = false, clearOnResize = false } = options

  const canvasRef = ref<HTMLCanvasElement | null>(null)
  const ctxRef = shallowRef<CanvasRenderingContext2D | null>(null)
  const size = reactive<CanvasStageSize>({
    width: 0,
    height: 0,
    pixelWidth: 0,
    pixelHeight: 0,
    dpr: 1,
  })

  let animationId = 0
  let resizeObserver: ResizeObserver | null = null
  let frameHandler: ((timestamp: number) => void) | null = null
  const cleanupTasks: Array<() => void> = []

  const readContainerSize = (
    canvas: HTMLCanvasElement | null
  ): { width: number; height: number } => {
    const target = canvas?.parentElement ?? canvas
    return {
      width: Math.max(1, Math.floor(target?.clientWidth ?? 0)),
      height: Math.max(1, Math.floor(target?.clientHeight ?? 0)),
    }
  }

  const applyCanvasSize = (): void => {
    const canvas = canvasRef.value
    const ctx = ctxRef.value
    if (!canvas || !ctx) return

    const { width, height } = readContainerSize(canvas)
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap)

    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    Object.assign(size, {
      width,
      height,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      dpr,
    })
    if (clearOnResize) ctx.clearRect(0, 0, width, height)
  }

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

  const destroy = (): void => {
    stopLoop()
    frameHandler = null
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }
    while (cleanupTasks.length) cleanupTasks.pop()?.()
  }

  onMounted(() => {
    const canvas = canvasRef.value
    if (!canvas) return
    ctxRef.value = canvas.getContext('2d')
    applyCanvasSize()
    if (autoResize) {
      resizeObserver = new ResizeObserver(applyCanvasSize)
      resizeObserver.observe(canvas.parentElement ?? canvas)
    }
  })

  onBeforeUnmount(() => destroy())

  return {
    canvasRef: canvasRef as Ref<HTMLCanvasElement | null>,
    ctxRef: ctxRef as ShallowRef<CanvasRenderingContext2D | null>,
    size,
    startLoop,
    stopLoop,
    registerTargetEvent,
    resize: applyCanvasSize,
    destroy,
  }
}
