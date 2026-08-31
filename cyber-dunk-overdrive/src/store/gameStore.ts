import { create } from 'zustand'
import { MATCH, type TeamId } from '@/game/constants'
import { resetRuntime, runtime } from '@/game/runtime'

export type Phase = 'menu' | 'countdown' | 'playing' | 'ended'

export type QualityMode = 'high' | 'low'

const QUALITY_KEY = 'cyberdunk.quality'

function storedQuality(): QualityMode | null {
  try {
    const v = localStorage.getItem(QUALITY_KEY)
    return v === 'high' || v === 'low' ? v : null
  } catch {
    return null
  }
}

export type FeedTone = 'score' | 'dunk' | 'tackle' | 'emp' | 'info'

export interface FeedItem {
  id: number
  text: string
  tone: FeedTone
  at: number
}

export interface MatchStats {
  dunks: number
  longRange: number
  tackles: number
  fumblesTaken: number
  empsFired: number
  topSpeed: number
}

const emptyStats = (): MatchStats => ({
  dunks: 0,
  longRange: 0,
  tackles: 0,
  fumblesTaken: 0,
  empsFired: 0,
  topSpeed: 0,
})

interface GameState {
  phase: Phase
  score: Record<TeamId, number>
  timeLeft: number
  countdown: number
  feed: FeedItem[]
  stats: MatchStats
  /** Bumped on every score so scene effects can react without polling. */
  lastScoreAt: number
  /** Post-processing budget. Auto-downgrades unless the player pinned it. */
  quality: QualityMode
  qualityLocked: boolean

  startMatch: () => void
  beginPlay: () => void
  endMatch: () => void
  returnToMenu: () => void
  tick: (dt: number) => void
  tickCountdown: (dt: number) => void
  addScore: (team: TeamId, points: number) => void
  pushFeed: (text: string, tone?: FeedTone) => void
  bumpStat: (key: keyof MatchStats, value?: number) => void
  recordTopSpeed: (speed: number) => void
  setQuality: (mode: QualityMode) => void
  downgradeQuality: () => void
}

let feedId = 0

export const useGameStore = create<GameState>((set, get) => ({
  phase: 'menu',
  score: { player: 0, rival: 0 },
  timeLeft: MATCH.durationSeconds,
  countdown: MATCH.countdownSeconds,
  feed: [],
  stats: emptyStats(),
  lastScoreAt: 0,
  quality: storedQuality() ?? 'high',
  qualityLocked: storedQuality() !== null,

  startMatch: () => {
    resetRuntime()
    runtime.running = false
    set({
      phase: 'countdown',
      score: { player: 0, rival: 0 },
      timeLeft: MATCH.durationSeconds,
      countdown: MATCH.countdownSeconds,
      feed: [],
      stats: emptyStats(),
      lastScoreAt: 0,
    })
  },

  beginPlay: () => {
    runtime.running = true
    set({ phase: 'playing' })
    get().pushFeed('MATCH LIVE — OVERDRIVE ENGAGED', 'info')
  },

  endMatch: () => {
    runtime.running = false
    set({ phase: 'ended' })
  },

  returnToMenu: () => {
    resetRuntime()
    runtime.running = false
    set({ phase: 'menu', timeLeft: MATCH.durationSeconds, feed: [] })
  },

  tick: (dt) => {
    const { timeLeft, phase } = get()
    if (phase !== 'playing') return
    const next = timeLeft - dt
    if (next <= 0) {
      set({ timeLeft: 0 })
      get().endMatch()
      return
    }
    set({ timeLeft: next })
  },

  tickCountdown: (dt) => {
    const { countdown, phase } = get()
    if (phase !== 'countdown') return
    const next = countdown - dt
    if (next <= 0) {
      set({ countdown: 0 })
      get().beginPlay()
      return
    }
    set({ countdown: next })
  },

  addScore: (team, points) =>
    set((s) => ({
      score: { ...s.score, [team]: s.score[team] + points },
      lastScoreAt: performance.now(),
    })),

  pushFeed: (text, tone = 'info') =>
    set((s) => ({
      feed: [{ id: ++feedId, text, tone, at: performance.now() }, ...s.feed].slice(0, 6),
    })),

  bumpStat: (key, value = 1) =>
    set((s) => ({ stats: { ...s.stats, [key]: s.stats[key] + value } })),

  recordTopSpeed: (speed) =>
    set((s) => (speed > s.stats.topSpeed ? { stats: { ...s.stats, topSpeed: speed } } : {})),

  setQuality: (mode) => {
    try {
      localStorage.setItem(QUALITY_KEY, mode)
    } catch {
      /* storage unavailable — the choice just isn't remembered */
    }
    set({ quality: mode, qualityLocked: true })
  },

  // An automatic downgrade deliberately does not lock: the player can still
  // turn the effects back on, and the watchdog won't fight them if they do.
  downgradeQuality: () => set((s) => (s.qualityLocked ? {} : { quality: 'low' })),
}))
