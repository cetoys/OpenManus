import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import { forwardFromYaw, yawFromQuaternion } from '@/game/math'
import { getEntity, runtime } from '@/game/runtime'
import { useGameStore } from '@/store/gameStore'

const _desired = new THREE.Vector3()
const _look = new THREE.Vector3()
const _toCamera = new THREE.Vector3()
const _anchor = new THREE.Vector3()

/** Never let the camera end up closer than this, even when jammed in a corner. */
const MIN_DISTANCE = 3.4
/** Stand-off from whatever the ray hit, so the near plane doesn't clip it. */
const WALL_MARGIN = 0.55

/**
 * Chase camera. Pulls back and rises with speed so a boosted run feels fast,
 * and adds a decaying positional shake driven by `runtime.shake`.
 * Outside a live match it slowly orbits the arena as a menu backdrop.
 */
export function CameraRig() {
  const { camera } = useThree()
  const rapier = useRapier()
  const smoothed = useRef(new THREE.Vector3(0, 12, -30))
  const lookAt = useRef(new THREE.Vector3(0, 2, 0))
  const phase = useGameStore((s) => s.phase)

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30)
    const player = getEntity('player')

    if (phase === 'menu' || !player?.body) {
      const t = clock.elapsedTime * 0.16
      _desired.set(Math.sin(t) * 96, 44, Math.cos(t) * 96)
      _look.set(0, 5, 0)
    } else {
      const p = player.body.translation()
      const v = player.body.linvel()
      const yaw = yawFromQuaternion(player.body.rotation())
      const [fx, fz] = forwardFromYaw(yaw)
      const speed = Math.hypot(v.x, v.z)

      const distance = 11.2 + speed * 0.15
      const height = 5.6 + speed * 0.045 + Math.max(0, p.y) * 0.35

      _desired.set(p.x - fx * distance, p.y + height, p.z - fz * distance)
      // Aim ahead of the rig so the player sees where they're going, not where they are.
      _look.set(p.x + fx * 6, p.y + 2.1, p.z + fz * 6)
    }

    // Pull the camera in if the arena is between it and the rig. Without this
    // the boom pushes straight through a wall or into the ramp whenever the
    // player drives near one, and the view fills with the inside of a solid.
    if (phase !== 'menu' && player?.body) {
      // Anchor the ray on the rig, not on the look-ahead point. The thing that
      // must never be occluded is the vehicle itself; casting from a point six
      // metres in front of it let the boom collapse past the rig.
      const rig = player.body.translation()
      _anchor.set(rig.x, rig.y + 1.4, rig.z)
      _toCamera.subVectors(_desired, _anchor)
      const reach = _toCamera.length()
      if (reach > 0.001) {
        _toCamera.divideScalar(reach)
        const ray = new rapier.rapier.Ray(
          { x: _anchor.x, y: _anchor.y, z: _anchor.z },
          { x: _toCamera.x, y: _toCamera.y, z: _toCamera.z },
        )
        const hit = rapier.world.castRay(
          ray,
          reach,
          true,
          undefined,
          undefined,
          undefined,
          player.body,
        )
        if (hit) {
          const allowed = Math.max(MIN_DISTANCE, hit.timeOfImpact - WALL_MARGIN)
          _desired.copy(_anchor).addScaledVector(_toCamera, allowed)
        }
      }
      // And never underground, whatever the ray said.
      _desired.y = Math.max(_desired.y, 1.2)
    }

    // Exponential smoothing keeps the follow frame-rate independent.
    // Snapping in is fast so a wall never shows through for a frame; easing
    // back out is slower so clearing an obstacle doesn't lurch.
    const posRate = phase === 'menu' ? 1.2 : 6.5
    smoothed.current.lerp(_desired, 1 - Math.exp(-posRate * delta))
    lookAt.current.lerp(_look, 1 - Math.exp(-9 * delta))

    camera.position.copy(smoothed.current)

    if (runtime.shake > 0.001) {
      const s = runtime.shake
      camera.position.x += (Math.random() - 0.5) * s
      camera.position.y += (Math.random() - 0.5) * s * 0.8
      camera.position.z += (Math.random() - 0.5) * s
    }

    camera.lookAt(lookAt.current)
    if (runtime.shake > 0.001) {
      camera.rotateZ((Math.random() - 0.5) * runtime.shake * 0.05)
    }
  })

  return null
}
