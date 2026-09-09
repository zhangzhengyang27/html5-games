/**
 * 游戏最高分持久化工具 — 各游戏 `h5g:*` localStorage 样板的统一实现。
 *
 * 语义与各游戏原有的 readBest/writeBest 完全一致：
 * - 读取：值缺失或不可解析时返回 0；
 * - 写入：localStorage 不可用（隐私模式等）时静默忽略，不抛错。
 * 仅适配「高分更大」的键；计时/步数类（低分更优）由各游戏自行比较后写入。
 */
export function readHighScore(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}

export function writeHighScore(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* ignore */
  }
}
