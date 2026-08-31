import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { damp } from '@/game/math'
import { matcap } from '@/lib/textures'

interface AndroidRiderProps {
  color: string
  accent: string
  /** 0..1 thruster intensity — the rider tucks lower the harder they push. */
  thrustRef: RefObject<number>
  /** -1..1 lean, driven by lateral slide. */
  leanRef: RefObject<number>
  stunnedRef: RefObject<boolean>
}

/**
 * The android pilot: a procedural humanoid crouched over the speeder's bars.
 *
 * Built from primitives so it needs no rigged model or skeleton — the pose is
 * baked into the joint transforms, and only a handful of them animate. Enough
 * articulation to read as a person leaning into a corner, cheap enough to draw
 * five of them.
 */
export function AndroidRider({ color, accent, thrustRef, leanRef, stunnedRef }: AndroidRiderProps) {
  const root = useRef<THREE.Group>(null)
  const spine = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const visor = useRef<THREE.Mesh>(null)
  const core = useRef<THREE.Mesh>(null)

  const mats = useMemo(() => {
    const base = new THREE.Color(color)
    return {
      // Matte dark suit so the emissive panels are what catch the eye.
      // The pilot is deliberately light and the machine deliberately dark.
      // When both carried the same team tint they read as one blob, and you
      // could not tell where the rider ended and the speeder began.
      suit: new THREE.MeshMatcapMaterial({
        matcap: matcap('#d7e4f5', '#ffffff', '#ffffff'),
        color: '#e8eef8',
      }),
      plate: new THREE.MeshMatcapMaterial({
        matcap: matcap(color, '#ffffff', '#ffffff'),
        color: base.clone().multiplyScalar(0.35).addScalar(0.62),
      }),
      trim: new THREE.MeshStandardMaterial({
        color,
        emissive: base,
        emissiveIntensity: 2.4,
        toneMapped: false,
      }),
      glass: new THREE.MeshStandardMaterial({
        color: accent,
        emissive: new THREE.Color(accent),
        emissiveIntensity: 3.2,
        toneMapped: false,
      }),
    }
  }, [color, accent])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20)
    const thrust = thrustRef.current ?? 0
    const lean = leanRef.current ?? 0
    const stunned = stunnedRef.current ?? false

    if (spine.current) {
      // Tuck forward under power; slump when the rig is scrambled.
      const pitch = stunned ? -0.35 : 0.02 + thrust * 0.26
      spine.current.rotation.x = damp(spine.current.rotation.x, pitch, 7, delta)
      spine.current.rotation.z = damp(spine.current.rotation.z, stunned ? 0.3 : lean * 0.34, 8, delta)
    }
    if (head.current) {
      // The head counter-rotates, so the pilot keeps their eyes up the track.
      const target = stunned ? -0.5 : -(0.1 + thrust * 0.22)
      head.current.rotation.x = damp(head.current.rotation.x, target, 6, delta)
      head.current.rotation.z = damp(head.current.rotation.z, -lean * 0.16, 8, delta)
    }
    if (visor.current) {
      const m = visor.current.material as THREE.MeshStandardMaterial
      m.emissiveIntensity = stunned ? 0.3 : 2.6 + thrust * 2.4
    }
    if (core.current) {
      const m = core.current.material as THREE.MeshStandardMaterial
      const pulse = 1.6 + Math.sin(performance.now() * 0.006) * 0.5 + thrust * 2
      m.emissiveIntensity = stunned ? 0.2 : pulse
    }
    if (root.current && stunned) {
      root.current.position.y = Math.sin(performance.now() * 0.045) * 0.03
    } else if (root.current) {
      root.current.position.y = 0
    }
  })

  return (
    <group ref={root}>
      {/* Hips stay planted on the saddle; everything above pivots from here. */}
      <mesh position={[0, 0.1, -0.15]} material={mats.plate} castShadow>
        <boxGeometry args={[0.44, 0.24, 0.4]} />
      </mesh>

      {/* Legs, tucked back along the hull in a racing crouch */}
      {[-0.2, 0.2].map((x) => (
        <group key={x} position={[x, 0.04, -0.2]}>
          <mesh rotation={[0.95, 0, 0]} position={[0, -0.06, -0.16]} material={mats.suit} castShadow>
            <capsuleGeometry args={[0.11, 0.3, 4, 8]} />
          </mesh>
          <mesh rotation={[-0.55, 0, 0]} position={[0, -0.22, -0.42]} material={mats.suit}>
            <capsuleGeometry args={[0.09, 0.28, 4, 8]} />
          </mesh>
          {/* Boot locked into the stirrup */}
          <mesh position={[0, -0.36, -0.56]} material={mats.plate}>
            <boxGeometry args={[0.16, 0.12, 0.26]} />
          </mesh>
          <mesh position={[0, -0.06, -0.16]} material={mats.trim}>
            <boxGeometry args={[0.045, 0.34, 0.045]} />
          </mesh>
        </group>
      ))}

      <group ref={spine} position={[0, 0.2, -0.12]}>
        {/* Torso */}
        <mesh position={[0, 0.26, 0.06]} material={mats.suit} castShadow>
          <capsuleGeometry args={[0.21, 0.3, 4, 10]} />
        </mesh>
        {/* Chest plate + reactor core */}
        <mesh position={[0, 0.3, 0.19]} rotation={[0.18, 0, 0]} material={mats.plate}>
          <boxGeometry args={[0.38, 0.36, 0.12]} />
        </mesh>
        <mesh ref={core} position={[0, 0.32, 0.26]} rotation={[0.18, 0, 0]} material={mats.glass}>
          <circleGeometry args={[0.07, 16]} />
        </mesh>
        {/*
          Back plate and spine bar. The camera rides behind the rider, so this
          is the surface the player actually reads — it carries the team colour,
          not the chest.
        */}
        <mesh position={[0, 0.28, -0.13]} rotation={[-0.12, 0, 0]} material={mats.plate}>
          <boxGeometry args={[0.4, 0.44, 0.1]} />
        </mesh>
        <mesh position={[0, 0.3, -0.19]} rotation={[-0.12, 0, 0]} material={mats.trim}>
          <boxGeometry args={[0.13, 0.36, 0.05]} />
        </mesh>
        {[-1, 1].map((s2) => (
          <mesh key={s2} position={[s2 * 0.14, 0.3, -0.19]} rotation={[-0.12, 0, 0]} material={mats.glass}>
            <boxGeometry args={[0.05, 0.3, 0.045]} />
          </mesh>
        ))}
        {/* Dorsal fin catches the light from directly behind */}
        <mesh position={[0, 0.46, -0.2]} rotation={[0.25, 0, 0]} material={mats.trim}>
          <boxGeometry args={[0.06, 0.26, 0.2]} />
        </mesh>

        {/* Shoulders and arms reaching down to the bars */}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.26, 0.42, 0.06]}>
            <mesh material={mats.plate} castShadow>
              <sphereGeometry args={[0.13, 12, 10]} />
            </mesh>
            {/* Glowing pauldron ring, readable from any angle */}
            <mesh rotation={[0, 0, Math.PI / 2]} material={mats.trim}>
              <torusGeometry args={[0.13, 0.028, 6, 14]} />
            </mesh>
            <mesh position={[s * 0.05, -0.13, 0.19]} rotation={[1.15, 0, -s * 0.22]} material={mats.suit}>
              <capsuleGeometry args={[0.075, 0.26, 4, 8]} />
            </mesh>
            <mesh position={[s * 0.09, -0.26, 0.45]} rotation={[1.42, 0, -s * 0.1]} material={mats.suit}>
              <capsuleGeometry args={[0.062, 0.24, 4, 8]} />
            </mesh>
            {/* Gauntlet on the grip */}
            <mesh position={[s * 0.11, -0.32, 0.6]} material={mats.plate}>
              <boxGeometry args={[0.13, 0.13, 0.16]} />
            </mesh>
            <mesh position={[s * 0.11, -0.32, 0.68]} material={mats.trim}>
              <boxGeometry args={[0.14, 0.035, 0.035]} />
            </mesh>
          </group>
        ))}

        {/* Head: helmet shell with a wrap-around visor */}
        <group ref={head} position={[0, 0.62, 0.1]}>
          <mesh material={mats.plate} castShadow>
            <sphereGeometry args={[0.17, 16, 14]} />
          </mesh>
          <mesh ref={visor} position={[0, -0.01, 0.1]} rotation={[0.1, 0, 0]} material={mats.glass}>
            <boxGeometry args={[0.26, 0.09, 0.15]} />
          </mesh>
          {/* Crest fin */}
          <mesh position={[0, 0.14, -0.02]} material={mats.trim}>
            <boxGeometry args={[0.06, 0.16, 0.32]} />
          </mesh>
          {/* Nape lamp — the bright point the chase cam locks onto */}
          <mesh position={[0, -0.02, -0.16]} material={mats.glass}>
            <boxGeometry args={[0.2, 0.09, 0.05]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
