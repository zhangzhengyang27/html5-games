import { useCanvasStage } from './useCanvasStage'

export interface UseCanvasOptions {
  autoResize?: boolean
  dprCap?: number
  pauseWhenHidden?: boolean
  clearOnResize?: boolean
}

export function useCanvas(options: UseCanvasOptions = {}) {
  const stage = useCanvasStage(options)

  return {
    canvasRef: stage.canvasRef,
    context: stage.ctxRef,
    startAnimation: stage.startLoop,
    stopAnimation: stage.stopLoop,
    clearCanvas: (): void => {
      if (!stage.ctxRef.value) return
      stage.ctxRef.value.clearRect(0, 0, stage.size.width, stage.size.height)
    },
    resizeCanvas: stage.resize,
  }
}

export { useCanvasStage }
