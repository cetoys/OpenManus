import { useEffect, type RefObject } from 'react'
import type { RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { useGameStore } from '@/store/gameStore'

const _quat = new THREE.Quaternion()

/**
 * Snaps a rigid body back to its spawn pose whenever a new match starts.
 * Velocities are zeroed too, otherwise a rig can carry momentum across the
 * countdown and be halfway downfield when play begins.
 */
export function useSpawnReset(
  bodyRef: RefObject<RapierRigidBody | null>,
  spawn: [number, number, number],
  yaw: number,
) {
  const phase = useGameStore((s) => s.phase)

  useEffect(() => {
    if (phase !== 'countdown') return
    const body = bodyRef.current
    if (!body) return
    body.setTranslation({ x: spawn[0], y: spawn[1], z: spawn[2] }, true)
    _quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    body.setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w }, true)
    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  }, [phase, bodyRef, spawn, yaw])
}
