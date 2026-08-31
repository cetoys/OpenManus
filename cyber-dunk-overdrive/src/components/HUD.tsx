import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  Check,
  Copy,
  Flame,
  Gauge,
  Play,
  Radio,
  RotateCcw,
  Skull,
  Swords,
  Target,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import {
  fetchTopScores,
  leaderboardMode,
  recallName,
  rememberName,
  submitScore,
  type ScoreEntry,
} from '@/lib/leaderboard'
import { EMP, MATCH, TEAM } from '@/game/constants'
import { getEntity, runtime } from '@/game/runtime'
import { useGameStore, type FeedTone } from '@/store/gameStore'
import { cn, formatClock } from '@/lib/utils'
import { playerInput } from '@/game/input'
import { TouchControls } from './TouchControls'
import { Radar } from './Radar'

const TONE_STYLES: Record<FeedTone, { border: string; text: string; Icon: typeof Zap }> = {
  dunk: { border: 'border-neon-magenta', text: 'text-neon-magenta', Icon: Flame },
  score: { border: 'border-neon-cyan', text: 'text-neon-cyan', Icon: Target },
  tackle: { border: 'border-neon-amber', text: 'text-neon-amber', Icon: Skull },
  emp: { border: 'border-neon-violet', text: 'text-neon-violet', Icon: Zap },
  info: { border: 'border-slate-500', text: 'text-slate-300', Icon: Radio },
}

/* -------------------------------------------------------------------------- */

function Scoreboard() {
  const score = useGameStore((s) => s.score)
  // Selecting the rounded value keeps this out of the per-frame re-render path.
  const seconds = useGameStore((s) => Math.ceil(s.timeLeft))
  const urgent = seconds <= 10

  return (
    <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2">
      <div className="panel clip-hud scanlines relative flex items-stretch border border-cyan-400/25 shadow-[0_0_40px_rgba(34,228,255,0.15)]">
        <TeamScore team="player" value={score.player} align="right" />

        <div className="flex w-32 flex-col items-center justify-center border-x border-cyan-400/20 px-3 py-2">
          <div className="flex items-center gap-1 text-[10px] uppercase tracking-[0.2em] text-slate-400">
            <Timer className="h-3 w-3" />
            <span>Clock</span>
          </div>
          <div
            className={cn(
              'font-display text-3xl font-black tabular-nums',
              urgent ? 'text-neon-magenta text-glow-magenta animate-pulse-ring' : 'text-white',
            )}
          >
            {formatClock(seconds)}
          </div>
        </div>

        <TeamScore team="rival" value={score.rival} align="left" />
      </div>
    </div>
  )
}

function TeamScore({
  team,
  value,
  align,
}: {
  team: 'player' | 'rival'
  value: number
  align: 'left' | 'right'
}) {
  const config = TEAM[team]
  return (
    <div
      className={cn(
        'flex w-52 items-center gap-3 px-5 py-2',
        align === 'right' ? 'flex-row' : 'flex-row-reverse',
      )}
    >
      <div className={cn('flex-1', align === 'right' ? 'text-right' : 'text-left')}>
        <div
          className="font-display text-[11px] font-bold uppercase tracking-[0.18em]"
          style={{ color: config.color }}
        >
          {config.name}
        </div>
        <div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
          {team === 'player' ? 'Home Grid' : 'Away Grid'}
        </div>
      </div>
      <div
        className="font-display text-4xl font-black tabular-nums"
        style={{ color: config.color, textShadow: `0 0 14px ${config.color}` }}
      >
        {value}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * Boost, EMP and possession readouts.
 *
 * These change every frame, so they are written straight to the DOM from a rAF
 * loop rather than routed through React state — the rest of the HUD would
 * otherwise re-render sixty times a second.
 */
function StatusPanel() {
  const boostFill = useRef<HTMLDivElement>(null)
  const boostValue = useRef<HTMLSpanElement>(null)
  const empFill = useRef<HTMLDivElement>(null)
  const empLabel = useRef<HTMLSpanElement>(null)
  const empChip = useRef<HTMLDivElement>(null)
  const speedValue = useRef<HTMLSpanElement>(null)
  const possession = useRef<HTMLSpanElement>(null)
  const driftChip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let raf = 0
    const loop = () => {
      const player = getEntity('player')
      const boost = player?.boost ?? 0

      if (boostFill.current) {
        boostFill.current.style.width = `${boost}%`
        boostFill.current.style.opacity = boost < 12 ? '0.45' : '1'
      }
      if (boostValue.current) boostValue.current.textContent = String(Math.round(boost))

      const remaining = Math.max(0, runtime.empReadyAt - performance.now())
      const ready = remaining <= 0
      if (empFill.current) {
        empFill.current.style.width = `${ready ? 100 : (1 - remaining / EMP.cooldownMs) * 100}%`
      }
      if (empLabel.current) {
        empLabel.current.textContent = ready ? 'READY' : `${(remaining / 1000).toFixed(1)}s`
      }
      if (empChip.current) {
        empChip.current.style.color = ready ? '#b6ff3a' : '#64748b'
      }
      if (speedValue.current) {
        speedValue.current.textContent = String(Math.round(runtime.playerSpeed * 3.6))
      }
      if (driftChip.current) {
        const slipDeg = player ? Math.round((Math.abs(player.slip) * 180) / Math.PI) : 0
        if (player?.burningOut) {
          driftChip.current.textContent = 'BURNOUT'
          driftChip.current.style.opacity = '1'
          driftChip.current.style.color = '#ffb020'
        } else if (player?.sliding) {
          driftChip.current.textContent = `DRIFT ${slipDeg}°`
          driftChip.current.style.opacity = '1'
          driftChip.current.style.color = slipDeg > 40 ? '#ff2fd0' : '#b6ff3a'
        } else {
          driftChip.current.style.opacity = '0'
        }
      }
      if (possession.current) {
        const carrier = getEntity(runtime.carrier)
        possession.current.textContent = carrier ? carrier.label : 'LOOSE ORB'
        possession.current.style.color = carrier
          ? TEAM[carrier.team].color
          : '#ffb020'
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="pointer-events-none absolute bottom-4 left-4 w-72 [@media(pointer:coarse)]:bottom-auto [@media(pointer:coarse)]:top-24 [@media(pointer:coarse)]:w-56">
      <div className="panel clip-hud space-y-3 border border-cyan-400/25 p-4">
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-slate-400">
            <span className="flex items-center gap-1.5">
              <Flame className="h-3 w-3 text-neon-amber" />
              Boost Gauge
            </span>
            <span ref={boostValue} className="tabular-nums text-neon-amber">
              100
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-800/80">
            <div
              ref={boostFill}
              className="h-full rounded-sm bg-gradient-to-r from-neon-amber to-neon-lime transition-[width] duration-75"
              style={{ width: '100%' }}
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-slate-400">
            <span className="flex items-center gap-1.5">
              <Zap className="h-3 w-3 text-neon-violet" />
              EMP Shockwave
            </span>
            <div ref={empChip} className="tabular-nums" style={{ color: '#b6ff3a' }}>
              <span ref={empLabel}>READY</span>
            </div>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-800/80">
            <div
              ref={empFill}
              className="h-full rounded-sm bg-gradient-to-r from-neon-violet to-neon-cyan"
              style={{ width: '100%' }}
            />
          </div>
        </div>

        <div
          ref={driftChip}
          className="text-center font-display text-[11px] font-black uppercase tracking-[0.24em] transition-opacity duration-150"
          style={{ opacity: 0 }}
        />

        <div className="flex items-center justify-between border-t border-cyan-400/15 pt-2 text-[10px] uppercase tracking-[0.16em]">
          <span className="flex items-center gap-1.5 text-slate-400">
            <Gauge className="h-3 w-3" />
            <span ref={speedValue} className="tabular-nums text-slate-200">
              0
            </span>
            km/h
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <Activity className="h-3 w-3" />
            <span ref={possession} className="font-semibold text-neon-amber">
              LOOSE ORB
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function KillFeed() {
  const feed = useGameStore((s) => s.feed)

  return (
    <div className="pointer-events-none absolute right-4 top-4 flex w-80 flex-col gap-1.5">
      {feed.map((item, index) => {
        const tone = TONE_STYLES[item.tone]
        const Icon = tone.Icon
        return (
          <div
            key={item.id}
            className={cn(
              'panel clip-hud animate-feed-in flex items-center gap-2 border-l-2 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em]',
              tone.border,
              tone.text,
            )}
            style={{ opacity: Math.max(0.35, 1 - index * 0.16) }}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{item.text}</span>
          </div>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------- */

const CONTROLS: Array<[string, string]> = [
  ['W / ↑', 'Thruster'],
  ['S / ↓', 'Brake · Reverse'],
  ['A D / ← →', 'Steer · Drift'],
  ['SHIFT', 'Boost'],
  ['SPACE', 'Jump · Ramp hop'],
  ['X / CTRL', 'Handbrake · drift'],
  ['W + S', 'Burnout'],
  ['E / CLICK', 'Launch ball'],
  ['F', 'EMP shockwave'],
]

function ControlsLegend() {
  return (
    <div className="pointer-events-none absolute bottom-4 right-4 hidden w-56 lg:block [@media(pointer:coarse)]:!hidden">
      <div className="panel clip-hud border border-cyan-400/20 p-3">
        <div className="mb-2 text-[10px] uppercase tracking-[0.2em] text-slate-500">Rig Controls</div>
        <dl className="space-y-1">
          {CONTROLS.map(([key, action]) => (
            <div key={key} className="flex items-center justify-between gap-2 text-[10px]">
              <dt className="rounded border border-cyan-400/25 bg-slate-900/70 px-1.5 py-0.5 font-mono text-neon-cyan">
                {key}
              </dt>
              <dd className="uppercase tracking-[0.1em] text-slate-400">{action}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function CountdownOverlay() {
  const countdown = useGameStore((s) => Math.ceil(s.countdown))
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div
        key={countdown}
        className="animate-feed-in font-display text-[9rem] font-black leading-none text-neon-cyan text-glow-cyan"
      >
        {countdown > 0 ? countdown : 'GO'}
      </div>
    </div>
  )
}

/**
 * Global leaderboard. Falls back to this browser's own history when no
 * Supabase project is wired up, and says which one it is showing rather than
 * quietly pretending a local list is global.
 */
function Leaderboard({ refreshKey, highlight }: { refreshKey: number; highlight?: string }) {
  const [rows, setRows] = useState<ScoreEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setError(null)
    fetchTopScores(8)
      .then((r) => !cancelled && setRows(r))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'Leaderboard offline'))
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  return (
    <div className="text-left">
      <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-slate-500">
        <span className="flex items-center gap-1.5">
          <Users className="h-3 w-3" />
          {leaderboardMode === 'global' ? 'Global top rigs' : 'Your best runs'}
        </span>
        {leaderboardMode === 'local' && <span className="text-slate-600">this browser</span>}
      </div>

      {error && <p className="text-[11px] text-neon-amber">{error}</p>}
      {!error && rows === null && <p className="text-[11px] text-slate-500">Loading…</p>}
      {!error && rows?.length === 0 && (
        <p className="text-[11px] text-slate-500">No runs logged yet — be the first.</p>
      )}

      {rows && rows.length > 0 && (
        <ol className="space-y-1">
          {rows.map((r, i) => {
            const mine = highlight && r.player_name === highlight
            return (
              <li
                key={`${r.player_name}-${r.created_at ?? i}`}
                className={cn(
                  'flex items-center gap-2 border-l-2 px-2 py-1 text-[11px] tabular-nums',
                  mine
                    ? 'border-neon-lime bg-neon-lime/10 text-neon-lime'
                    : 'border-cyan-400/25 text-slate-300',
                )}
              >
                <span className="w-4 text-slate-500">{i + 1}</span>
                <span className="flex-1 truncate font-semibold uppercase tracking-[0.06em]">
                  {r.player_name}
                </span>
                <span className="text-slate-500">{r.dunks}D</span>
                <span className="w-8 text-right font-display font-bold text-white">{r.score}</span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function MenuOverlay() {
  const startMatch = useGameStore((s) => s.startMatch)
  const quality = useGameStore((s) => s.quality)
  const setQuality = useGameStore((s) => s.setQuality)

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-void/70 backdrop-blur-sm">
      <div className="panel clip-hud scanlines relative w-[min(92vw,44rem)] border border-cyan-400/30 p-10 text-center shadow-[0_0_80px_rgba(34,228,255,0.18)]">
        <div className="mb-2 text-[11px] uppercase tracking-[0.5em] text-neon-magenta">
          Season 1 · Neon Circuit
        </div>
        <h1 className="font-display text-5xl font-black leading-none tracking-tight text-white sm:text-6xl">
          CYBER DUNK
          <span className="block text-neon-cyan text-glow-cyan">OVERDRIVE</span>
        </h1>
        <p className="mx-auto mt-5 max-w-lg text-sm leading-relaxed text-slate-300">
          Basketball, gridiron and kart racing collide. Magnet-capture the orb, hit the
          launch ramp at full boost and put your rig through the ring. Long-range shots
          are worth <span className="text-neon-cyan">3</span>. Flying it through yourself
          is an Overdrive Dunk worth <span className="text-neon-magenta">6</span>.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2 text-left sm:grid-cols-4">
          {[
            { Icon: Flame, label: 'Boost', value: 'SHIFT' },
            { Icon: Zap, label: 'EMP', value: 'F' },
            { Icon: Target, label: 'Launch', value: 'E / CLICK' },
            { Icon: Swords, label: 'Tackle', value: 'RAM AT SPEED' },
          ].map(({ Icon, label, value }) => (
            <div key={label} className="rounded border border-cyan-400/20 bg-slate-900/50 p-2">
              <Icon className="mb-1 h-4 w-4 text-neon-cyan" />
              <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">{label}</div>
              <div className="font-mono text-[11px] text-slate-200">{value}</div>
            </div>
          ))}
        </div>

        <div className="mx-auto mt-7 max-w-sm">
          <Leaderboard refreshKey={0} />
        </div>

        <button
          onClick={startMatch}
          className="clip-hud group mt-7 inline-flex items-center gap-3 bg-neon-cyan px-10 py-3.5 font-display text-sm font-black uppercase tracking-[0.28em] text-void transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-magenta"
        >
          <Play className="h-4 w-4 fill-current" />
          Drop In
        </button>
        <div className="mt-3 text-[10px] uppercase tracking-[0.24em] text-slate-500">
          {MATCH.durationSeconds}-second match · 2 v 3 handicap
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 text-[10px] uppercase tracking-[0.18em] text-slate-500">
          <span>Graphics</span>
          {(['high', 'low'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setQuality(m)}
              className={cn(
                'border px-2.5 py-1 font-display font-bold tracking-[0.14em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan',
                quality === m
                  ? 'border-neon-cyan bg-neon-cyan/15 text-neon-cyan'
                  : 'border-slate-700 text-slate-500 hover:text-slate-300',
              )}
            >
              {m === 'high' ? 'Neon' : 'Fast'}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function EndOverlay() {
  const { score, stats, startMatch, returnToMenu } = useGameStore()
  const [copied, setCopied] = useState(false)
  const [name, setName] = useState(() => recallName())
  const [submitState, setSubmitState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [boardKey, setBoardKey] = useState(0)
  const [submittedAs, setSubmittedAs] = useState<string | undefined>()

  const submitRun = async () => {
    const trimmed = name.trim() || 'ANON RIG'
    setSubmitState('sending')
    setSubmitError(null)
    try {
      await submitScore({
        player_name: trimmed,
        score: score.player,
        rival_score: score.rival,
        dunks: stats.dunks,
        long_range: stats.longRange,
        tackles: stats.tackles,
        fumbles: stats.fumblesTaken,
        emps: stats.empsFired,
        top_speed_kmh: Math.round(stats.topSpeed * 3.6),
        won: score.player > score.rival,
      })
      rememberName(trimmed)
      setSubmittedAs(trimmed)
      setSubmitState('done')
      // Re-read so the player sees where the run actually landed.
      setBoardKey((k) => k + 1)
    } catch (e) {
      setSubmitState('error')
      setSubmitError(e instanceof Error ? e.message : 'Could not post the run')
    }
  }

  const won = score.player > score.rival
  const drawn = score.player === score.rival

  const copyHighlight = async () => {
    const params = new URLSearchParams({
      p: String(score.player),
      r: String(score.rival),
      dunks: String(stats.dunks),
      threes: String(stats.longRange),
      tackles: String(stats.tackles),
      kmh: String(Math.round(stats.topSpeed * 3.6)),
    })
    const link = `${window.location.origin}${window.location.pathname}?${params.toString()}`
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      // Clipboard access can be blocked (insecure origin, denied permission);
      // fall back to a selectable prompt rather than failing silently.
      window.prompt('Copy your match highlight link:', link)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2200)
  }

  const rows: Array<[string, string, typeof Zap]> = [
    ['Overdrive dunks', String(stats.dunks), Flame],
    ['Long-range shots', String(stats.longRange), Target],
    ['Tackles forced', String(stats.tackles), Swords],
    ['Fumbles taken', String(stats.fumblesTaken), Skull],
    ['EMPs fired', String(stats.empsFired), Zap],
    ['Top speed', `${Math.round(stats.topSpeed * 3.6)} km/h`, Gauge],
  ]

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-void/80 backdrop-blur-sm">
      <div className="panel clip-hud scanlines relative w-[min(92vw,40rem)] border border-cyan-400/30 p-8 shadow-[0_0_80px_rgba(255,47,208,0.18)]">
        <div className="text-center">
          <Trophy
            className={cn('mx-auto mb-3 h-9 w-9', won ? 'text-neon-lime' : 'text-slate-500')}
          />
          <h2
            className={cn(
              'font-display text-4xl font-black uppercase tracking-tight',
              won ? 'text-neon-lime' : drawn ? 'text-neon-amber' : 'text-neon-magenta',
            )}
          >
            {won ? 'Victory' : drawn ? 'Stalemate' : 'Defeat'}
          </h2>
          <div className="mt-3 flex items-center justify-center gap-5 font-display text-3xl font-black tabular-nums">
            <span style={{ color: TEAM.player.color }}>{score.player}</span>
            <span className="text-lg text-slate-600">—</span>
            <span style={{ color: TEAM.rival.color }}>{score.rival}</span>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2 border-y border-cyan-400/15 py-4">
          {rows.map(([label, value, Icon]) => (
            <div key={label} className="flex items-center justify-between text-xs">
              <dt className="flex items-center gap-1.5 uppercase tracking-[0.12em] text-slate-400">
                <Icon className="h-3.5 w-3.5" />
                {label}
              </dt>
              <dd className="font-display font-bold tabular-nums text-slate-100">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="rig-name"
              className="mb-1 block text-[10px] uppercase tracking-[0.2em] text-slate-500"
            >
              Rig callsign
            </label>
            <div className="flex gap-2">
              <input
                id="rig-name"
                value={name}
                maxLength={18}
                placeholder="ANON RIG"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && submitState !== 'sending') void submitRun()
                }}
                disabled={submitState === 'sending' || submitState === 'done'}
                className="min-w-0 flex-1 border border-cyan-400/30 bg-slate-900/70 px-2 py-1.5 font-display text-xs uppercase tracking-[0.12em] text-neon-cyan placeholder:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan disabled:opacity-50"
              />
              <button
                onClick={() => void submitRun()}
                disabled={submitState === 'sending' || submitState === 'done'}
                className="clip-hud shrink-0 bg-neon-lime px-3 py-1.5 font-display text-[10px] font-black uppercase tracking-[0.16em] text-void transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitState === 'sending' ? 'Posting…' : submitState === 'done' ? 'Posted' : 'Post run'}
              </button>
            </div>
            {submitState === 'error' && (
              <p className="mt-1 text-[10px] text-neon-amber">{submitError}</p>
            )}
            {submitState === 'done' && (
              <p className="mt-1 text-[10px] text-neon-lime">
                {leaderboardMode === 'global'
                  ? 'Run posted to the global board.'
                  : 'Saved to this browser.'}
              </p>
            )}
          </div>

          <Leaderboard refreshKey={boardKey} highlight={submittedAs} />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={startMatch}
            className="clip-hud inline-flex items-center gap-2 bg-neon-cyan px-6 py-3 font-display text-xs font-black uppercase tracking-[0.22em] text-void transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-magenta"
          >
            <RotateCcw className="h-4 w-4" />
            Rematch
          </button>
          <button
            onClick={copyHighlight}
            className="clip-hud inline-flex items-center gap-2 border border-neon-magenta/60 px-6 py-3 font-display text-xs font-black uppercase tracking-[0.22em] text-neon-magenta transition hover:bg-neon-magenta hover:text-void focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Link copied' : 'Copy match highlight link'}
          </button>
          <button
            onClick={returnToMenu}
            className="px-4 py-3 font-display text-xs font-bold uppercase tracking-[0.22em] text-slate-400 transition hover:text-slate-100"
          >
            Main menu
          </button>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */

/**
 * Nudge for the case where the page is embedded and hasn't been clicked yet.
 *
 * Key events go to whichever document holds focus, so a game inside an iframe
 * silently ignores the keyboard until the player clicks it — which looks
 * exactly like a broken game. Disappears the moment any input arrives.
 */
function FocusPrompt() {
  const [needsClick, setNeedsClick] = useState(false)

  useEffect(() => {
    const check = () => {
      const focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true
      setNeedsClick(!focused && !playerInput.everReceived)
    }
    check()
    const id = window.setInterval(check, 700)
    window.addEventListener('focus', check)
    window.addEventListener('blur', check)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', check)
      window.removeEventListener('blur', check)
    }
  }, [])

  if (!needsClick) return null

  return (
    <button
      onClick={() => {
        window.focus()
        playerInput.everReceived = true
      }}
      className="panel clip-hud pointer-events-auto absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border border-neon-amber/60 px-6 py-4 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
    >
      <span className="font-display text-sm font-black uppercase tracking-[0.2em] text-neon-amber">
        Click here to take the controls
      </span>
      <span className="mt-1 block text-[10px] uppercase tracking-[0.16em] text-slate-400">
        The keyboard goes to whatever you clicked last
      </span>
    </button>
  )
}

/* -------------------------------------------------------------------------- */

export function HUD() {
  const phase = useGameStore((s) => s.phase)

  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {(phase === 'playing' || phase === 'countdown') && (
        <>
          <Scoreboard />
          <StatusPanel />
          <KillFeed />
          <ControlsLegend />
          <Radar />
          <TouchControls />
          <FocusPrompt />
        </>
      )}
      {phase === 'countdown' && <CountdownOverlay />}
      {phase === 'menu' && (
        <div className="pointer-events-auto absolute inset-0">
          <MenuOverlay />
        </div>
      )}
      {phase === 'ended' && (
        <div className="pointer-events-auto absolute inset-0">
          <EndOverlay />
        </div>
      )}
    </div>
  )
}
