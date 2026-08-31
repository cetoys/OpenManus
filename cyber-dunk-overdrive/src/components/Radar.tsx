import { useEffect, useRef } from 'react'
import { ARENA, HOOP, TEAM, hoopPositionFor } from '@/game/constants'
import { getEntity, runtime } from '@/game/runtime'

const SIZE = 150
const PAD = 6

/**
 * Top-down radar.
 *
 * Without one, a player who launches off a ramp lands facing an unfamiliar
 * direction with no way to tell where the orb, their hoop or anyone else is —
 * which reads as "I keep getting lost". Drawn straight to a canvas on rAF so
 * it costs nothing in React.
 */
export function Radar() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = SIZE * dpr
    canvas.height = SIZE * dpr
    ctx.scale(dpr, dpr)

    const inner = SIZE - PAD * 2
    // The arena is long in Z, so fit that axis and centre the shorter one.
    const scale = inner / (ARENA.halfZ * 2)
    const toXY = (wx: number, wz: number) => [
      SIZE / 2 + wx * scale,
      // World +Z is the player's attacking end; draw it at the top.
      SIZE / 2 - wz * scale,
    ]

    let raf = 0
    const draw = () => {
      ctx.clearRect(0, 0, SIZE, SIZE)

      ctx.fillStyle = 'rgba(6,10,22,0.82)'
      ctx.fillRect(0, 0, SIZE, SIZE)

      // Pitch outline.
      const [x0, y0] = toXY(-ARENA.halfX, ARENA.halfZ)
      const [x1, y1] = toXY(ARENA.halfX, -ARENA.halfZ)
      ctx.strokeStyle = 'rgba(34,228,255,0.35)'
      ctx.lineWidth = 1
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
      ctx.beginPath()
      ctx.moveTo(x0, SIZE / 2)
      ctx.lineTo(x1, SIZE / 2)
      ctx.stroke()

      // Hoops.
      for (const team of ['player', 'rival'] as const) {
        const [hx, , hz] = hoopPositionFor(team)
        const [px, py] = toXY(hx, hz)
        ctx.strokeStyle = TEAM[team].color
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(px, py, HOOP.ringRadius * scale + 3, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Rigs.
      runtime.entities.forEach((e) => {
        if (!e.body) return
        const p = e.body.translation()
        const [px, py] = toXY(p.x, p.z)
        if (e.isPlayer) return
        ctx.fillStyle = TEAM[e.team].color
        ctx.globalAlpha = e.team === 'player' ? 0.95 : 0.8
        ctx.beginPath()
        ctx.arc(px, py, 3, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      })

      // The orb.
      const [bx, by, bz] = runtime.ballPos
      const [ballX, ballY] = toXY(bx, bz)
      ctx.fillStyle = '#ffc247'
      ctx.beginPath()
      ctx.arc(ballX, ballY, by > 3 ? 5 : 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = 1
      ctx.stroke()

      // The player, drawn as a wedge so heading is readable.
      const me = getEntity('player')
      if (me?.body) {
        const p = me.body.translation()
        const r = me.body.rotation()
        const yaw = Math.atan2(2 * (r.w * r.y), 1 - 2 * r.y * r.y)
        const [px, py] = toXY(p.x, p.z)
        ctx.save()
        ctx.translate(px, py)
        // Screen up is +Z, and yaw 0 faces +Z, so rotate by -yaw.
        ctx.rotate(-yaw)
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.moveTo(0, -7)
        ctx.lineTo(5, 5)
        ctx.lineTo(0, 2)
        ctx.lineTo(-5, 5)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }

      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="panel clip-hud pointer-events-none absolute right-4 top-44 border border-cyan-400/25 p-1.5">
      <canvas ref={canvasRef} style={{ width: SIZE, height: SIZE, display: 'block' }} />
      <div className="mt-1 text-center text-[9px] uppercase tracking-[0.2em] text-slate-500">
        Grid Radar
      </div>
    </div>
  )
}
