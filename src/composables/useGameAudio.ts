import { ref, readonly } from 'vue'

/**
 * 游戏音效（WebAudio 合成，无外部音频资源）。
 *
 * - 单例 AudioContext，首次用户手势时惰性创建 / resume，规避浏览器自动播放策略。
 * - 全部音效用振荡器 + 增益包络实时合成，零素材依赖、体积极小。
 * - 静音状态全局共享并持久化到 localStorage，所有游戏共用同一个开关。
 */

export type GameSfx =
  | 'click'
  | 'start'
  | 'select'
  | 'score'
  | 'eat'
  | 'coin'
  | 'hit'
  | 'block'
  | 'shoot'
  | 'explode'
  | 'pop'
  | 'move'
  | 'jump'
  | 'gameover'
  | 'win'
  | 'error'

const STORAGE_KEY = 'game-audio-muted'

function readMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const muted = ref<boolean>(readMuted())
let ctx: AudioContext | null = null

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AC: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  if (!ctx) ctx = new AC()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** 供背景音等其它音频模块复用同一单例 AudioContext（首次调用需处于用户手势内）。 */
export function ensureAudioContext(): AudioContext | null {
  return ensureCtx()
}

interface ToneOptions {
  freq: number
  dur: number
  type?: OscillatorType
  gain?: number
  /** 频率线性滑向的目标值，用于上扬/下滑音 */
  slideTo?: number
  /** 相对当前的起始延迟（秒） */
  delay?: number
}

function tone(ac: AudioContext, opts: ToneOptions): void {
  const { freq, dur, type = 'sine', gain = 0.14, slideTo, delay = 0 } = opts
  const start = ac.currentTime + delay
  const osc = ac.createOscillator()
  const amp = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  if (slideTo && slideTo !== freq) {
    osc.frequency.linearRampToValueAtTime(slideTo, start + dur)
  }
  amp.gain.setValueAtTime(0.0001, start)
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.008)
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(amp).connect(ac.destination)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

function noiseBurst(ac: AudioContext, dur = 0.2, gain = 0.18): void {
  const frames = Math.floor(ac.sampleRate * dur)
  const buffer = ac.createBuffer(1, frames, ac.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < frames; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames)
  }
  const src = ac.createBufferSource()
  src.buffer = buffer
  const amp = ac.createGain()
  amp.gain.value = gain
  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1400
  src.connect(filter).connect(amp).connect(ac.destination)
  src.start()
}

function render(ac: AudioContext, name: GameSfx): void {
  switch (name) {
    case 'click':
      tone(ac, { freq: 520, dur: 0.05, type: 'triangle', gain: 0.1 })
      break
    case 'select':
      tone(ac, { freq: 660, dur: 0.08, type: 'triangle', gain: 0.11, slideTo: 880 })
      break
    case 'start':
      tone(ac, { freq: 440, dur: 0.1, type: 'square', gain: 0.1 })
      tone(ac, { freq: 660, dur: 0.12, type: 'square', gain: 0.1, delay: 0.09 })
      tone(ac, { freq: 880, dur: 0.16, type: 'square', gain: 0.1, delay: 0.2 })
      break
    case 'score':
      tone(ac, { freq: 784, dur: 0.09, type: 'triangle', gain: 0.13 })
      tone(ac, { freq: 1175, dur: 0.12, type: 'triangle', gain: 0.12, delay: 0.07 })
      break
    case 'eat':
      tone(ac, { freq: 420, dur: 0.07, type: 'square', gain: 0.12, slideTo: 720 })
      break
    case 'coin':
      tone(ac, { freq: 988, dur: 0.06, type: 'square', gain: 0.11 })
      tone(ac, { freq: 1319, dur: 0.12, type: 'square', gain: 0.11, delay: 0.05 })
      break
    case 'pop':
      tone(ac, { freq: 300, dur: 0.06, type: 'sine', gain: 0.13, slideTo: 900 })
      break
    case 'hit':
      tone(ac, { freq: 220, dur: 0.08, type: 'sawtooth', gain: 0.13, slideTo: 120 })
      break
    case 'block':
      tone(ac, { freq: 160, dur: 0.09, type: 'square', gain: 0.12, slideTo: 90 })
      break
    case 'shoot':
      tone(ac, { freq: 900, dur: 0.08, type: 'sawtooth', gain: 0.09, slideTo: 300 })
      break
    case 'jump':
      tone(ac, { freq: 320, dur: 0.12, type: 'sine', gain: 0.12, slideTo: 640 })
      break
    case 'move':
      tone(ac, { freq: 240, dur: 0.03, type: 'sine', gain: 0.05 })
      break
    case 'explode':
      noiseBurst(ac, 0.28, 0.2)
      tone(ac, { freq: 140, dur: 0.24, type: 'sawtooth', gain: 0.12, slideTo: 50 })
      break
    case 'gameover':
      tone(ac, { freq: 440, dur: 0.16, type: 'triangle', gain: 0.13, slideTo: 330 })
      tone(ac, { freq: 330, dur: 0.18, type: 'triangle', gain: 0.13, delay: 0.15, slideTo: 220 })
      tone(ac, { freq: 220, dur: 0.34, type: 'triangle', gain: 0.13, delay: 0.32, slideTo: 130 })
      break
    case 'win':
      ;[523, 659, 784, 1046].forEach((f, i) =>
        tone(ac, { freq: f, dur: 0.14, type: 'square', gain: 0.12, delay: i * 0.1 })
      )
      break
    case 'error':
      tone(ac, { freq: 200, dur: 0.16, type: 'sawtooth', gain: 0.12, slideTo: 120 })
      break
  }
}

export function useGameAudio() {
  function play(name: GameSfx): void {
    if (muted.value) return
    const ac = ensureCtx()
    if (!ac) return
    try {
      render(ac, name)
    } catch {
      /* 忽略音频异常，不影响游戏 */
    }
  }

  /** 在首次用户手势里调用，创建 / resume AudioContext。 */
  function unlock(): void {
    ensureCtx()
  }

  function setMuted(value: boolean): void {
    muted.value = value
    try {
      localStorage.setItem(STORAGE_KEY, value ? '1' : '0')
    } catch {
      /* localStorage 不可用时仅内存生效 */
    }
  }

  function toggleMute(): void {
    setMuted(!muted.value)
    if (!muted.value) play('click')
  }

  return {
    muted: readonly(muted),
    play,
    unlock,
    setMuted,
    toggleMute,
  }
}
