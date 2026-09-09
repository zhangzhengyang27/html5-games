/**
 * 封面编码 worker：接收主线程绘制好的 ImageBitmap，在 worker 线程完成
 * webp 编码。主线程同步 toDataURL('image/webp') 在软件渲染环境每张 ~45-65ms，
 * 一次大厅挂载 28 张即 ~1.7s 主线程长任务；worker 编码后主线程零阻塞。
 */
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null
  postMessage: (message: unknown) => void
}

ctx.onmessage = (e: MessageEvent) => {
  const { id, bitmap } = e.data as { id: string; bitmap: ImageBitmap }
  const oc = new OffscreenCanvas(bitmap.width, bitmap.height)
  const c = oc.getContext('2d')
  if (!c) return
  c.drawImage(bitmap, 0, 0)
  bitmap.close()
  oc
    .convertToBlob({ type: 'image/webp', quality: 0.9 })
    .then((blob) => ctx.postMessage({ id, blob }))
    .catch(() => {
      /* 编码失败：主线程的同步兜底会处理该 id（ Worker 内无法重绘字体） */
    })
}
