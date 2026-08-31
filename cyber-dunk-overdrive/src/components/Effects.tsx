import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { EMP } from '@/game/constants'
import { runtime } from '@/game/runtime'
import { glowSprite } from '@/lib/textures'

const PARTICLE_COUNT = 420
const PER_BURST = 70
const PARTICLE_LIFE = 1.35

/**
 * A single pooled particle system serving every score, tackle and EMP burst.
 * One draw call, no allocation during play — bursts just claim dead slots.
 */
function BurstParticles() {
  const pointsRef = useRef<THREE.Points>(null)

  const { geometry, positions, velocities, lives, colors } = useMemo(() => {
    const positions = new Float32Array(PARTICLE_COUNT * 3)
    const colors = new Float32Array(PARTICLE_COUNT * 3)
    const velocities = new Float32Array(PARTICLE_COUNT * 3)
    const lives = new Float32Array(PARTICLE_COUNT)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    // Everything starts dead and parked far below the arena.
    for (let i = 0; i < PARTICLE_COUNT; i++) positions[i * 3 + 1] = -999
    return { geometry, positions, velocities, lives, colors }
  }, [])

  const cursor = useRef(0)
  const scratchColor = useMemo(() => new THREE.Color(), [])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30)

    // Spawn any burst the simulation queued since the last frame.
    for (const burst of runtime.bursts) {
      if (burst.spawned) continue
      burst.spawned = true
      scratchColor.set(burst.color)
      const count = Math.round(PER_BURST * Math.min(burst.power, 2.5))

      for (let n = 0; n < count; n++) {
        const i = cursor.current
        cursor.current = (cursor.current + 1) % PARTICLE_COUNT
        const i3 = i * 3

        positions[i3] = burst.x
        positions[i3 + 1] = burst.y
        positions[i3 + 2] = burst.z

        // Random direction on a sphere, biased upward.
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)
        const speed = (4 + Math.random() * 12) * burst.power
        velocities[i3] = Math.sin(phi) * Math.cos(theta) * speed
        velocities[i3 + 1] = Math.abs(Math.cos(phi)) * speed * 0.9 + 3
        velocities[i3 + 2] = Math.sin(phi) * Math.sin(theta) * speed

        colors[i3] = scratchColor.r
        colors[i3 + 1] = scratchColor.g
        colors[i3 + 2] = scratchColor.b
        lives[i] = PARTICLE_LIFE
      }
    }
    runtime.bursts.length = 0

    let alive = false
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (lives[i] <= 0) continue
      alive = true
      lives[i] -= delta
      const i3 = i * 3
      velocities[i3 + 1] -= 22 * delta
      positions[i3] += velocities[i3] * delta
      positions[i3 + 1] += velocities[i3 + 1] * delta
      positions[i3 + 2] += velocities[i3 + 2] * delta
      if (lives[i] <= 0) positions[i3 + 1] = -999
    }

    if (alive) {
      geometry.attributes.position.needsUpdate = true
      geometry.attributes.color.needsUpdate = true
    }
    if (pointsRef.current) pointsRef.current.visible = alive
  })

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        map={glowSprite()}
        alphaTest={0.01}
        size={0.85}
        vertexColors
        transparent
        opacity={0.95}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  )
}

const SHOCKWAVE_SLOTS = 4
const SHOCKWAVE_DURATION = 620

/** Expanding rings for EMP discharges, drawn from a small fixed pool. */
function Shockwaves() {
  const refs = useRef<(THREE.Mesh | null)[]>([])

  useFrame(() => {
    const now = performance.now()
    // Retire finished events so the pool stays aligned with live ones.
    while (runtime.shockwaves.length && now - runtime.shockwaves[0].startedAt > SHOCKWAVE_DURATION) {
      runtime.shockwaves.shift()
    }

    for (let i = 0; i < SHOCKWAVE_SLOTS; i++) {
      const mesh = refs.current[i]
      if (!mesh) continue
      const event = runtime.shockwaves[i]
      if (!event) {
        mesh.visible = false
        continue
      }
      const progress = (now - event.startedAt) / SHOCKWAVE_DURATION
      mesh.visible = true
      mesh.position.set(event.x, event.y - 0.4, event.z)
      mesh.scale.setScalar(0.2 + progress * EMP.radius)
      const mat = mesh.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, 0.85 * (1 - progress))
    }
  })

  return (
    <>
      {Array.from({ length: SHOCKWAVE_SLOTS }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <ringGeometry args={[0.82, 1, 48]} />
          <meshBasicMaterial
            color="#8b5cff"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  )
}

export function Effects() {
  return (
    <>
      <BurstParticles />
      <Shockwaves />
    </>
  )
}
