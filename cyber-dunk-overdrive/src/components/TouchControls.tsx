import { useEffect, useRef, useState } from 'react'
import { Flame, Target, Zap } from 'lucide-react'
import { playerInput } from '@/game/input'
import { cn } from '@/lib/utils'

const STICK_RADIUS = 58
/** Below this the stick is treated as centred, so a resting thumb doesn't creep. */
const DEAD_ZONE = 0.16

/**
 * On-screen controls for touch devices.
 *
 * A phone has no keyboard, so without these the game is not merely awkward on
 * mobile — it is unplayable, which matters for a game whose whole distribution
 * model is sending someone a link. Left thumb steers and throttles on an analog
 * stick; the right hand gets the discrete actions.
 */
export function TouchControls() {
  const [active, setActive] = useState(false)
  const stickRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)
  const pointerId = useRef<number | null>(null)
  const origin = useRef({ x: 0, y: 0 })

  useEffect(() => {
    // Show on anything that reports a coarse pointer, and also latch on the
    // first real touch — some tablets and hybrids report both pointer types.
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
    if (coarse) setActive(true)
    const onTouch = () => setActive(true)
    window.addEventListener('touchstart', onTouch, { once: true, passive: true })
    return () => window.removeEventListener('touchstart', onTouch)
  }, [])

  if (!active) return null

  const setKnob = (dx: number, dy: number) => {
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx}px, ${dy}px)`
  }

  const updateFromPointer = (clientX: number, clientY: number) => {
    let dx = clientX - origin.current.x
    let dy = clientY - origin.current.y
    const len = Math.hypot(dx, dy)
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS
      dy = (dy / len) * STICK_RADIUS
    }
    setKnob(dx, dy)

    const nx = dx / STICK_RADIUS
    const ny = dy / STICK_RADIUS
    // Screen-right must steer right: steer is positive-left, hence the negation.
    playerInput.steerAxis = Math.abs(nx) > DEAD_ZONE ? -nx : 0
    playerInput.throttleAxis = Math.abs(ny) > DEAD_ZONE ? -ny : 0
    playerInput.everReceived = true
  }

  const endStick = () => {
    pointerId.current = null
    setKnob(0, 0)
    playerInput.steerAxis = 0
    playerInput.throttleAxis = 0
  }

  const hold = (key: 'boost' | 'handbrake') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      playerInput[key] = true
      playerInput.everReceived = true
    },
    onPointerUp: () => {
      playerInput[key] = false
    },
    onPointerCancel: () => {
      playerInput[key] = false
    },
    onPointerLeave: () => {
      playerInput[key] = false
    },
  })

  const tap = (fn: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      playerInput.everReceived = true
      fn()
    },
  })

  const btn =
    'pointer-events-auto flex h-16 w-16 select-none items-center justify-center rounded-full border-2 backdrop-blur-sm active:scale-95 transition-transform touch-none'

  return (
    <>
      {/* Analog stick */}
      <div
        ref={stickRef}
        className="pointer-events-auto absolute bottom-6 left-6 h-36 w-36 touch-none rounded-full border-2 border-cyan-400/30 bg-slate-900/40 backdrop-blur-sm"
        onPointerDown={(e) => {
          e.preventDefault()
          if (pointerId.current !== null) return
          pointerId.current = e.pointerId
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
          origin.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          updateFromPointer(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (pointerId.current !== e.pointerId) return
          updateFromPointer(e.clientX, e.clientY)
        }}
        onPointerUp={endStick}
        onPointerCancel={endStick}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            ref={knobRef}
            className="h-16 w-16 rounded-full border-2 border-neon-cyan bg-neon-cyan/25 shadow-[0_0_18px_rgba(34,228,255,0.5)]"
          />
        </div>
        <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] uppercase tracking-[0.2em] text-slate-400">
          Drive
        </span>
      </div>

      {/* Action cluster */}
      <div className="absolute bottom-6 right-6 flex flex-col items-end gap-3">
        <div className="flex gap-3">
          <button
            {...tap(() => (playerInput.empPressed = true))}
            className={cn(btn, 'border-neon-violet bg-neon-violet/20 text-neon-violet')}
            aria-label="EMP shockwave"
          >
            <Zap className="h-6 w-6" />
          </button>
          <button
            {...tap(() => (playerInput.shootPressed = true))}
            className={cn(btn, 'border-neon-amber bg-neon-amber/20 text-neon-amber')}
            aria-label="Launch ball"
          >
            <Target className="h-6 w-6" />
          </button>
        </div>
        <div className="flex gap-3">
          <button
            {...hold('handbrake')}
            className={cn(btn, 'border-neon-magenta bg-neon-magenta/20 text-neon-magenta text-[10px] font-black uppercase tracking-widest')}
            aria-label="Handbrake"
          >
            Drift
          </button>
          <button
            {...tap(() => {
              playerInput.jumpPressed = true
            })}
            className={cn(btn, 'border-slate-400 bg-slate-500/20 text-slate-200 text-[10px] font-black uppercase tracking-widest')}
            aria-label="Jump"
          >
            Jump
          </button>
          <button
            {...hold('boost')}
            className={cn(btn, 'h-20 w-20 border-neon-lime bg-neon-lime/20 text-neon-lime')}
            aria-label="Boost"
          >
            <Flame className="h-8 w-8" />
          </button>
        </div>
      </div>
    </>
  )
}
