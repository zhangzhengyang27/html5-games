import { computed, ref, readonly } from 'vue'
import { ensureAudioContext } from '@/composables/useGameAudio'

/**
 * 游戏背景音（WebAudio 程序化生成，无音频素材）。
 *
 * - 曲子由 seedKey（游戏标题）确定性生成：速度 / 调式 / 和弦走向 / 琶音形态款款不同，
 *   同一款游戏永远同一首；createBgmPlan 为纯函数，可独立单测。
 * - 三层编制：低音（三角波）+ 琶音（正弦/三角）+ 长音铺底（正弦），经低通与延迟做柔和空间感。
 * - 开关独立于音效静音，持久化到 localStorage；全局静音 / 游戏暂停时背景音自动哑音/压低。
 * - 首次用户手势后才 start（规避自动播放策略）；stop 彻底释放调度器与节点。
 */

// ─────────────────────────── 纯函数：计划生成（可单测） ───────────────────────────

export function hashKey(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** mulberry32：确定性 PRNG，返回 0..1 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SCALES: Record<string, number[]> = {
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
}

export interface BgmPlan {
  /** 八分音符步长所需的 BPM（82–118） */
  tempo: number
  /** 调式主音（MIDI，A2–E3 区间） */
  rootMidi: number
  scaleName: keyof typeof SCALES
  /** 4 小节和弦进行（scale 度数索引） */
  progression: number[]
  /** 每步（32 步循环）琶音 MIDI 音高或 null */
  arpNotes: (number | null)[]
  /** 每步低音 MIDI 音高或 null */
  bassNotes: (number | null)[]
  /** 每步铺底和弦（MIDI 数组）或 null（仅偶数小节第 1 步） */
  padNotes: (number[] | null)[]
  arpWave: 'sine' | 'triangle'
}

const SCALE_NAMES = Object.keys(SCALES) as (keyof typeof SCALES)[]
const BAR_STEPS = 8
const BARS = 4
const TOTAL_STEPS = BAR_STEPS * BARS

export function createBgmPlan(seedKey: string): BgmPlan {
  const rng = mulberry32(hashKey(seedKey))
  const scaleName = SCALE_NAMES[Math.floor(rng() * SCALE_NAMES.length)]
  const scale = SCALES[scaleName]
  const tempo = Math.round(82 + rng() * 36)
  const rootMidi = 45 + Math.floor(rng() * 8)
  const arpWave: 'sine' | 'triangle' = rng() < 0.5 ? 'sine' : 'triangle'
  const arpDensity = 0.55 + rng() * 0.3

  /** scale 度数 → MIDI（跨八度自动回卷） */
  const degreeToMidi = (deg: number, octave = 0): number =>
    rootMidi + scale[((deg % scale.length) + scale.length) % scale.length] + 12 * (Math.floor(deg / scale.length) + octave)

  // 4 小节进行：从几组常见走向里按种子挑一个，再随机制约变化
  const PROGRESSIONS = [
    [0, 3, 4, 3],
    [0, 4, 5, 3],
    [0, 2, 3, 4],
    [0, 5, 3, 4],
    [0, 3, 5, 4],
  ]
  const progression = PROGRESSIONS[Math.floor(rng() * PROGRESSIONS.length)]

  const arpNotes: (number | null)[] = []
  const bassNotes: (number | null)[] = []
  const padNotes: (number[] | null)[] = []
  for (let step = 0; step < TOTAL_STEPS; step++) {
    const bar = Math.floor(step / BAR_STEPS)
    const pos = step % BAR_STEPS
    const chordDeg = progression[bar]

    // 低音：每小节 1/3 拍落和弦根音，偶数小节最后一拍加五度过渡
    if (pos === 0 || pos === 4) {
      bassNotes.push(degreeToMidi(chordDeg, -1))
    } else if (pos === 6 && rng() < 0.5) {
      bassNotes.push(degreeToMidi(chordDeg + 4, -1))
    } else {
      bassNotes.push(null)
    }

    // 琶音：和弦三音上行音型，按密度休止
    if (rng() < arpDensity) {
      const tones = [chordDeg, chordDeg + 2, chordDeg + 4]
      const idx = Math.floor(rng() * tones.length)
      arpNotes.push(degreeToMidi(tones[idx], 1))
    } else {
      arpNotes.push(null)
    }

    // 铺底：每两小节第 1 步挂当前和弦
    if (pos === 0 && bar % 2 === 0) {
      padNotes.push([degreeToMidi(chordDeg), degreeToMidi(chordDeg + 2), degreeToMidi(chordDeg + 4)])
    } else {
      padNotes.push(null)
    }
  }

  return { tempo, rootMidi, scaleName, progression, arpNotes, bassNotes, padNotes, arpWave }
}

const midiToFreq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12)

// ─────────────────────────── 单例运行时 ───────────────────────────

const STORAGE_KEY = 'h5g:bgm-muted'

function readBgmMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const bgmMuted = ref(readBgmMuted())

let running = false
let plan: BgmPlan | null = null
let timer: ReturnType<typeof setInterval> | null = null
let stopFadeTimer: ReturnType<typeof setTimeout> | null = null
let step = 0
let nextTime = 0
let master: GainNode | null = null
let filter: BiquadFilterNode | null = null
let condMuted = false
let condPaused = false

interface NoteOptions {
  freq: number
  t: number
  dur: number
  type?: OscillatorType
  gain?: number
  attack?: number
}

function note(ac: BaseAudioContext, out: AudioNode, opts: NoteOptions): void {
  const { freq, t, dur, type = 'sine', gain = 0.05, attack = 0.015 } = opts
  const osc = ac.createOscillator()
  const amp = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.linearRampToValueAtTime(gain, t + attack)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(amp).connect(out)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

function applyGain(): void {
  if (!master) return
  const ac = master.context
  const audible = !bgmMuted.value && !condMuted
  const level = audible ? (condPaused ? 0.28 : 0.9) : 0.0001
  master.gain.setTargetAtTime(level, ac.currentTime, 0.12)
}

function scheduleStep(ac: BaseAudioContext, out: AudioNode, s: number, t: number, p: BgmPlan): void {
  const stepDur = 30 / p.tempo
  const bass = p.bassNotes[s]
  if (bass !== null) note(ac, out, { freq: midiToFreq(bass), t, dur: stepDur * 1.8, type: 'triangle', gain: 0.055 })
  const arp = p.arpNotes[s]
  if (arp !== null) note(ac, out, { freq: midiToFreq(arp), t, dur: stepDur * 0.85, type: p.arpWave, gain: 0.04 })
  const pad = p.padNotes[s]
  if (pad !== null) {
    for (const m of pad) {
      note(ac, out, { freq: midiToFreq(m), t, dur: stepDur * 15, type: 'sine', gain: 0.013, attack: 0.6 })
    }
  }
}

function tick(): void {
  if (!plan || !master) return
  const ac = master.context
  const horizon = ac.currentTime + 0.4
  const stepDur = 30 / plan.tempo
  while (nextTime < horizon) {
    scheduleStep(ac, filter as AudioNode, step % TOTAL_STEPS, Math.max(nextTime, ac.currentTime + 0.02), plan)
    nextTime += stepDur
    step++
  }
}

export function useGameBgm() {
  const enabled = computed(() => !bgmMuted.value)

  /** 首次手势后调用；开关关闭时记下种子不发声，开启开关即从当前曲子接续。 */
  function start(seedKey: string): void {
    if (bgmMuted.value) return
    const ac = ensureAudioContext()
    if (!ac) return
    if (running && plan) {
      applyGain()
      return
    }
    plan = createBgmPlan(seedKey)
    master = ac.createGain()
    master.gain.value = 0.0001
    filter = ac.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 1700
    filter.connect(master)
    // 轻量延迟空间感
    const delay = ac.createDelay(1)
    delay.delayTime.value = 0.31
    const feedback = ac.createGain()
    feedback.gain.value = 0.28
    const wet = ac.createGain()
    wet.gain.value = 0.16
    filter.connect(delay)
    delay.connect(feedback)
    feedback.connect(delay)
    delay.connect(wet)
    wet.connect(master)
    master.connect(ac.destination)

    running = true
    step = 0
    nextTime = ac.currentTime + 0.1
    applyGain()
    timer = setInterval(tick, 90)
  }

  /** 停止并释放调度器；节点随静音渐隐后断开。 */
  function stop(): void {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    if (stopFadeTimer !== null) {
      clearTimeout(stopFadeTimer)
      stopFadeTimer = null
    }
    running = false
    plan = null
    if (master) {
      const ac = master.context
      master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.15)
      const node = master
      stopFadeTimer = setTimeout(() => {
        node.disconnect()
      }, 700)
      master = null
      filter = null
    }
  }

  /** 开关（持久化）。关闭立即静停；开启由调用方随后 start。 */
  function setEnabled(value: boolean): void {
    bgmMuted.value = !value
    try {
      localStorage.setItem(STORAGE_KEY, value ? '0' : '1')
    } catch {
      /* localStorage 不可用时仅内存生效 */
    }
    if (!value) stop()
  }

  function toggle(): void {
    setEnabled(!enabled.value)
  }

  /** 同步外部条件：全局静音 / 游戏暂停（暂停时压低而非静音）。 */
  function applyConditions(muted: boolean, paused: boolean): void {
    condMuted = muted
    condPaused = paused
    applyGain()
  }

  return {
    enabled: readonly(enabled),
    start,
    stop,
    toggle,
    applyConditions,
  }
}
