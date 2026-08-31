import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import { KernelSize } from 'postprocessing'
import type { QualityMode } from '@/store/gameStore'

interface AdaptiveEffectsProps {
  mode: QualityMode
  /** Called when sustained low frame rate forces a downgrade. */
  onDowngrade: () => void
  /** True once the player has chosen explicitly; suppresses auto-downgrade. */
  locked: boolean
}

/**
 * Post-processing, plus a watchdog that gives it up when the machine can't
 * keep up.
 *
 * Bloom is what makes the neon read, but it is a full-screen multi-pass effect
 * and the single most expensive thing in the frame. This game is meant to be
 * handed to friends on whatever hardware they own, so rather than pick one
 * setting for everyone, it measures and backs off.
 */
export function AdaptiveEffects({ mode, onDowngrade, locked }: AdaptiveEffectsProps) {
  const { setDpr } = useThree()
  const frames = useRef(0)
  const elapsed = useRef(0)
  const decided = useRef(false)

  useEffect(() => {
    // Software renderers and weak GPUs suffer most at high pixel counts.
    setDpr(mode === 'high' ? Math.min(window.devicePixelRatio, 1.75) : 1)
  }, [mode, setDpr])

  useFrame((_, delta) => {
    if (locked || mode === 'low' || decided.current) return

    frames.current++
    elapsed.current += delta

    // Decide on a time window, not a frame count. A fixed frame count is
    // exactly backwards: the slower the machine — the case this exists for —
    // the longer the player would sit through the stutter before it helps.
    const enoughFrames = frames.current >= 30
    const enoughTime = elapsed.current >= 2.5 && frames.current >= 4
    if (!enoughFrames && !enoughTime) return

    const mean = elapsed.current / frames.current
    decided.current = true
    // Under ~24 FPS sustained, the effects cost more than they add.
    if (mean > 1 / 24) onDowngrade()
  })

  if (mode === 'low') return null

  return (
    <EffectComposer enableNormalPass={false} multisampling={0}>
      <Bloom
        intensity={1.15}
        luminanceThreshold={0.62}
        luminanceSmoothing={0.24}
        kernelSize={KernelSize.LARGE}
        mipmapBlur
      />
      <Vignette offset={0.28} darkness={0.72} />
    </EffectComposer>
  )
}
