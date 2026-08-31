import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Grid } from '@react-three/drei'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import {
  ARENA,
  BACK_SLOPE,
  BACK_SLOPE_CENTER_Y,
  BACK_SLOPE_CENTER_Z,
  BACK_SLOPE_LENGTH,
  BOOST,
  BOOST_PADS,
  RAMP,
  RAMP_CENTER_Y,
  TEAM,
} from '@/game/constants'
import { runtime } from '@/game/runtime'
import { Hoop } from './Hoop'
import { ModelSlot } from './ModelSlot'

interface WallPiece {
  position: [number, number, number]
  rotationY: number
  halfLength: number
}

/**
 * Builds the arena shell: four straight walls plus box-collider approximations
 * of the four curved corners. The curves exist so a drifting vehicle carries
 * its momentum around the ends instead of slamming into a 90-degree pocket.
 */
function useArenaWalls(): WallPiece[] {
  return useMemo(() => {
    const pieces: WallPiece[] = []
    const { halfX, halfZ, wallHeight, cornerRadius: R, cornerSegments } = ARENA
    const h = wallHeight / 2

    // Straight runs, shortened by the corner radius at each end.
    const straightZ = halfZ - R
    const straightX = halfX - R
    pieces.push({ position: [halfX, h, 0], rotationY: 0, halfLength: straightZ })
    pieces.push({ position: [-halfX, h, 0], rotationY: 0, halfLength: straightZ })
    pieces.push({ position: [0, h, halfZ], rotationY: Math.PI / 2, halfLength: straightX })
    pieces.push({ position: [0, h, -halfZ], rotationY: Math.PI / 2, halfLength: straightX })

    // Corner arcs. Each segment is a chord of the arc, slightly over-long so
    // consecutive panels overlap and leave no seam for a vehicle to squeeze through.
    const step = Math.PI / 2 / cornerSegments
    const segHalf = (R * Math.tan(step / 2)) * 1.08

    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        const cx = sx * (halfX - R)
        const cz = sz * (halfZ - R)
        for (let i = 0; i < cornerSegments; i++) {
          const t = (i + 0.5) * step
          const x = cx + sx * R * Math.cos(t)
          const z = cz + sz * R * Math.sin(t)
          // Tangent to the arc, mirrored per quadrant.
          const rotationY = Math.atan2(-sx * Math.sin(t), sz * Math.cos(t))
          pieces.push({ position: [x, h, z], rotationY, halfLength: segHalf })
        }
      }
    }
    return pieces
  }, [])
}

function BoostPad({ index, position }: { index: number; position: [number, number] }) {
  const ringRef = useRef<THREE.Mesh>(null)
  const coreRef = useRef<THREE.Mesh>(null)

  useFrame(({ clock }) => {
    const ready = (runtime.padReadyAt[index] ?? 0) <= performance.now()
    const t = clock.elapsedTime * 2 + index
    const pulse = ready ? 0.75 + Math.sin(t) * 0.25 : 0.08

    if (ringRef.current) {
      ringRef.current.rotation.z += ready ? 0.02 : 0.003
      const mat = ringRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = pulse
    }
    if (coreRef.current) {
      const mat = coreRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = pulse * 0.4
      coreRef.current.scale.setScalar(ready ? 1 + Math.sin(t) * 0.06 : 0.85)
    }
  })

  return (
    <ModelSlot assetKey="boostPad">
      <group position={[position[0], 0.03, position[1]]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh ref={coreRef}>
          <circleGeometry args={[BOOST.padRadius, 32]} />
          <meshBasicMaterial
            color="#7dff2a"
            transparent
            opacity={0.16}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={ringRef} position={[0, 0, 0.01]}>
          <ringGeometry args={[BOOST.padRadius * 0.84, BOOST.padRadius, 6]} />
          <meshBasicMaterial
            color="#9dff3a"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </ModelSlot>
  )
}

/** One of the two glass launch ramps feeding a hoop. */
function LaunchRamp({ sign, color }: { sign: 1 | -1; color: string }) {
  const railHalf = RAMP.width / 2 + 0.25
  return (
    <>
    {/* Back slope: the recovery side of the ridge. */}
    <mesh
      position={[0, BACK_SLOPE_CENTER_Y, sign * BACK_SLOPE_CENTER_Z]}
      rotation={[sign * BACK_SLOPE.angle, 0, 0]}
      receiveShadow
    >
      <boxGeometry args={[RAMP.width, RAMP.thickness, BACK_SLOPE_LENGTH]} />
      <meshStandardMaterial
        color="#0a1424"
        metalness={0.6}
        roughness={0.35}
        transparent
        opacity={0.7}
        emissive={new THREE.Color(color)}
        emissiveIntensity={0.1}
      />
    </mesh>
    <group position={[0, RAMP_CENTER_Y, sign * RAMP.centerZ]} rotation={[-sign * RAMP.angle, 0, 0]}>
      {/* Deck */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[RAMP.width, RAMP.thickness, RAMP.length]} />
        <meshStandardMaterial
          color="#0a1a2e"
          metalness={0.6}
          roughness={0.15}
          transparent
          opacity={0.72}
          emissive={new THREE.Color(color)}
          emissiveIntensity={0.18}
        />
      </mesh>
      {/* Glowing chevrons pointing up the ramp */}
      {[-0.3, 0, 0.3].map((f) => (
        <mesh key={f} position={[0, RAMP.thickness / 2 + 0.02, RAMP.length * f]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[RAMP.width * 0.7, 0.5]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.55}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
      {/* Side rails keep a drifting rig from sliding off mid-launch */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * railHalf, RAMP.thickness / 2 + 0.35, 0]}>
          <boxGeometry args={[0.35, 0.9, RAMP.length]} />
          <meshStandardMaterial
            color="#050a14"
            emissive={new THREE.Color(color)}
            emissiveIntensity={1.1}
            metalness={0.7}
            roughness={0.3}
          />
        </mesh>
      ))}
    </group>
    </>
  )
}

export function Arena() {
  const walls = useArenaWalls()
  const railHalf = RAMP.width / 2 + 0.25
  /** Rail centre height in the ramp's local frame, shared by mesh and collider. */
  const RAIL_LOCAL_Y = RAMP.thickness / 2 + 0.35

  return (
    <group>
      {/* ---- Visuals -------------------------------------------------- */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[ARENA.halfX * 2 + 6, ARENA.halfZ * 2 + 6]} />
        <meshStandardMaterial color="#03050c" metalness={0.4} roughness={0.75} />
      </mesh>

      <Grid
        position={[0, 0.015, 0]}
        args={[ARENA.halfX * 2, ARENA.halfZ * 2]}
        cellSize={2}
        cellThickness={0.6}
        cellColor="#123a55"
        sectionSize={10}
        sectionThickness={1.3}
        sectionColor="#22e4ff"
        fadeDistance={150}
        fadeStrength={1.1}
        followCamera={false}
        infiniteGrid={false}
      />

      {/* Centre circle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[7.4, 7.9, 64]} />
        <meshBasicMaterial color="#8b5cff" transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>

      {/* Team-coloured end zones */}
      {([1, -1] as const).map((sign) => (
        <mesh
          key={sign}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.018, sign * (ARENA.halfZ - 12)]}
        >
          <planeGeometry args={[ARENA.halfX * 2 - 8, 20]} />
          <meshBasicMaterial
            color={sign === TEAM.player.attackZ ? TEAM.player.color : TEAM.rival.color}
            transparent
            opacity={0.07}
          />
        </mesh>
      ))}

      {walls.map((w, i) => (
        <mesh key={`wallmesh-${i}`} position={w.position} rotation={[0, w.rotationY, 0]}>
          <boxGeometry args={[0.7, ARENA.wallHeight, w.halfLength * 2]} />
          <meshStandardMaterial
            color="#060b18"
            metalness={0.75}
            roughness={0.35}
            emissive={new THREE.Color('#0e2f4d')}
            emissiveIntensity={0.7}
            transparent
            opacity={0.88}
          />
        </mesh>
      ))}

      {/* Neon cap running along the top of the barrier */}
      {walls.map((w, i) => (
        <mesh
          key={`wallcap-${i}`}
          position={[w.position[0], ARENA.wallHeight, w.position[2]]}
          rotation={[0, w.rotationY, 0]}
        >
          <boxGeometry args={[0.75, 0.16, w.halfLength * 2]} />
          <meshBasicMaterial color="#22e4ff" toneMapped={false} />
        </mesh>
      ))}

      <LaunchRamp sign={1} color={TEAM.player.color} />
      <LaunchRamp sign={-1} color={TEAM.rival.color} />

      <Hoop team="player" />
      <Hoop team="rival" />

      {BOOST_PADS.map((p, i) => (
        <BoostPad key={i} index={i} position={p} />
      ))}

      {/* ---- Colliders ------------------------------------------------ */}
      <RigidBody type="fixed" colliders={false} friction={0.9} restitution={0.15}>
        {/* Floor: a thick slab so nothing can tunnel through it. */}
        <CuboidCollider args={[ARENA.halfX + 4, 1, ARENA.halfZ + 4]} position={[0, -1, 0]} />

        {walls.map((w, i) => (
          <CuboidCollider
            key={`wallcol-${i}`}
            args={[0.35, ARENA.wallHeight / 2 + 3, w.halfLength]}
            position={[w.position[0], ARENA.wallHeight / 2, w.position[2]]}
            rotation={[0, w.rotationY, 0]}
          />
        ))}

        {/* Ramp decks + rails, matching the visual transforms exactly. */}
        {([1, -1] as const).map((sign) => (
          <group key={`ramp-${sign}`}>
            <CuboidCollider
              args={[RAMP.width / 2, RAMP.thickness / 2, RAMP.length / 2]}
              position={[0, RAMP_CENTER_Y, sign * RAMP.centerZ]}
              rotation={[-sign * RAMP.angle, 0, 0]}
            />
            <CuboidCollider
              args={[RAMP.width / 2, RAMP.thickness / 2, BACK_SLOPE_LENGTH / 2]}
              position={[0, BACK_SLOPE_CENTER_Y, sign * BACK_SLOPE_CENTER_Z]}
              rotation={[sign * BACK_SLOPE.angle, 0, 0]}
            />
            {[-1, 1].map((s) => (
              <CuboidCollider
                key={s}
                args={[0.175, 0.45, RAMP.length / 2]}
                position={[
                  s * railHalf,
                  RAMP_CENTER_Y + RAIL_LOCAL_Y * Math.cos(RAMP.angle),
                  sign * RAMP.centerZ - sign * RAIL_LOCAL_Y * Math.sin(RAMP.angle),
                ]}
                rotation={[-sign * RAMP.angle, 0, 0]}
              />
            ))}
          </group>
        ))}
      </RigidBody>
    </group>
  )
}
