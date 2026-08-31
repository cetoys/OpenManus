import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TEAM } from '@/game/constants'
import { runtime } from '@/game/runtime'
import { forwardFromYaw, rightFromYaw, yawFromQuaternion } from '@/game/math'
import { glowSprite } from '@/lib/textures'

const SMOKE_COUNT = 260
const SMOKE_LIFE = 1.15
const MARK_COUNT = 220
const MARK_LIFE = 2.6

/** Rear axle offsets in the rig's local frame: back a bit, out to each side. */
const WHEELS: Array<[number, number]> = [
  [-0.62, -1.05],
  [0.62, -1.05],
]

const _color = new THREE.Color()
const _mat = new THREE.Matrix4()
const _pos = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _scale = new THREE.Vector3()

/**
 * Tyre smoke and skid streaks.
 *
 * Both fade by dimming toward black under additive blending rather than by
 * per-particle alpha, which a points material cannot express — and it suits the
 * arena, where a scrubbing tyre reads as a lit streak rather than black rubber.
 * Fading this way costs one colour write per instance instead of a texture
 * upload per frame.
 */
export function TireEffects() {
  const smokeRef = useRef<THREE.Points>(null)
  const marksRef = useRef<THREE.InstancedMesh>(null)

  const smoke = useMemo(() => {
    const positions = new Float32Array(SMOKE_COUNT * 3)
    const colors = new Float32Array(SMOKE_COUNT * 3)
    const velocities = new Float32Array(SMOKE_COUNT * 3)
    const lives = new Float32Array(SMOKE_COUNT)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    for (let i = 0; i < SMOKE_COUNT; i++) positions[i * 3 + 1] = -999
    return { geometry, positions, colors, velocities, lives, cursor: { i: 0 } }
  }, [])

  const marks = useMemo(
    () => ({
      lives: new Float32Array(MARK_COUNT),
      tint: new Float32Array(MARK_COUNT * 3),
      cursor: { i: 0 },
    }),
    [],
  )

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20)
    const now = performance.now()
    void now

    // --- Emit from every rig that is scrubbing ---------------------------
    runtime.entities.forEach((e) => {
      if (!e.body || !e.grounded) return
      if (!e.sliding && !e.burningOut) return

      const p = e.body.translation()
      const yaw = yawFromQuaternion(e.body.rotation())
      const [fx, fz] = forwardFromYaw(yaw)
      const [rx, rz] = rightFromYaw(yaw)
      const teamColor = TEAM[e.team].color
      const intensity = e.burningOut ? 1 : Math.min(1, Math.abs(e.slip) / 0.9)

      for (const [lx, lz] of WHEELS) {
        const wx = p.x + rx * lx + fx * lz
        const wz = p.z + rz * lx + fz * lz

        // Smoke: a couple of puffs per wheel per frame while scrubbing hard.
        const puffs = e.burningOut ? 3 : 2
        for (let n = 0; n < puffs; n++) {
          const i = smoke.cursor.i
          smoke.cursor.i = (i + 1) % SMOKE_COUNT
          const i3 = i * 3
          smoke.positions[i3] = wx + (Math.random() - 0.5) * 0.5
          smoke.positions[i3 + 1] = 0.18 + Math.random() * 0.2
          smoke.positions[i3 + 2] = wz + (Math.random() - 0.5) * 0.5
          smoke.velocities[i3] = (Math.random() - 0.5) * 1.8 - fx * 2.2
          smoke.velocities[i3 + 1] = 1.1 + Math.random() * 1.4
          smoke.velocities[i3 + 2] = (Math.random() - 0.5) * 1.8 - fz * 2.2
          const grey = 0.55 + Math.random() * 0.35
          smoke.colors[i3] = grey
          smoke.colors[i3 + 1] = grey
          smoke.colors[i3 + 2] = grey * 1.08
          smoke.lives[i] = SMOKE_LIFE
        }

        // Skid streak laid flat, aligned with the rig's heading.
        const m = marks.cursor.i
        marks.cursor.i = (m + 1) % MARK_COUNT
        _pos.set(wx, 0.045, wz)
        _quat.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, -yaw, 'XYZ'))
        _scale.set(0.28, 1.1, 1)
        _mat.compose(_pos, _quat, _scale)
        marksRef.current?.setMatrixAt(m, _mat)
        _color.set(teamColor).multiplyScalar(0.35 + intensity * 0.65)
        marks.tint[m * 3] = _color.r
        marks.tint[m * 3 + 1] = _color.g
        marks.tint[m * 3 + 2] = _color.b
        marks.lives[m] = MARK_LIFE
      }
    })

    // --- Age the smoke ----------------------------------------------------
    let smokeAlive = false
    for (let i = 0; i < SMOKE_COUNT; i++) {
      if (smoke.lives[i] <= 0) continue
      smokeAlive = true
      smoke.lives[i] -= delta
      const i3 = i * 3
      smoke.velocities[i3] *= 0.94
      smoke.velocities[i3 + 2] *= 0.94
      smoke.positions[i3] += smoke.velocities[i3] * delta
      smoke.positions[i3 + 1] += smoke.velocities[i3 + 1] * delta
      smoke.positions[i3 + 2] += smoke.velocities[i3 + 2] * delta
      const k = Math.max(0, smoke.lives[i] / SMOKE_LIFE)
      // Additive, so dimming to black is the fade.
      smoke.colors[i3] *= 0.965
      smoke.colors[i3 + 1] *= 0.965
      smoke.colors[i3 + 2] *= 0.965
      if (k <= 0) smoke.positions[i3 + 1] = -999
    }
    if (smokeAlive) {
      smoke.geometry.attributes.position.needsUpdate = true
      smoke.geometry.attributes.color.needsUpdate = true
    }
    if (smokeRef.current) smokeRef.current.visible = smokeAlive

    // --- Age the streaks --------------------------------------------------
    const mesh = marksRef.current
    if (mesh) {
      let marksAlive = false
      for (let i = 0; i < MARK_COUNT; i++) {
        if (marks.lives[i] <= 0) continue
        marksAlive = true
        marks.lives[i] -= delta
        const fade = Math.max(0, marks.lives[i] / MARK_LIFE)
        const i3 = i * 3
        _color.setRGB(marks.tint[i3] * fade, marks.tint[i3 + 1] * fade, marks.tint[i3 + 2] * fade)
        mesh.setColorAt(i, _color)
        if (marks.lives[i] <= 0) {
          // Collapse the quad rather than leaving a stale one in the pool.
          _mat.makeScale(0, 0, 0)
          mesh.setMatrixAt(i, _mat)
        }
      }
      if (marksAlive) {
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      mesh.visible = marksAlive
    }
  })

  return (
    <>
      <points ref={smokeRef} geometry={smoke.geometry} frustumCulled={false} visible={false}>
        <pointsMaterial
          map={glowSprite()}
          size={1.25}
          vertexColors
          transparent
          opacity={0.5}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>

      <instancedMesh
        ref={marksRef}
        args={[undefined, undefined, MARK_COUNT]}
        frustumCulled={false}
        visible={false}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          transparent
          opacity={0.38}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>
    </>
  )
}
