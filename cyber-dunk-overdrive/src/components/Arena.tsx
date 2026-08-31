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
import { chevronStrip, floorPanel } from '@/lib/textures'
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
  const chevrons = useMemo(() => {
    const t = chevronStrip(color)
    t.repeat.set(1, 3)
    return t
  }, [color])

  useFrame((_, delta) => {
    // Scroll toward the crest. Direction is per-side so both ramps point
    // "up and away" from the middle of the arena.
    chevrons.offset.y -= delta * 0.55 * sign
  })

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
        color="#16263f"
        metalness={0.6}
        roughness={0.4}
        emissive={new THREE.Color(color)}
        emissiveIntensity={0.35}
      />
    </mesh>
    {/* Rails down the recovery slope too — its edges were an unguarded drop. */}
    {[-1, 1].map((sx) => (
      <mesh
        key={`backrail-${sx}`}
        position={[
          sx * (RAMP.width / 2 + 0.25),
          BACK_SLOPE_CENTER_Y + 0.8 * Math.cos(BACK_SLOPE.angle),
          sign * (BACK_SLOPE_CENTER_Z + 0.8 * Math.sin(BACK_SLOPE.angle)),
        ]}
        rotation={[sign * BACK_SLOPE.angle, 0, 0]}
      >
        <boxGeometry args={[0.35, 0.9, BACK_SLOPE_LENGTH]} />
        <meshStandardMaterial
          color="#050a14"
          emissive={new THREE.Color(color)}
          emissiveIntensity={1.4}
          metalness={0.7}
          roughness={0.3}
        />
      </mesh>
    ))}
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
      {/* Chevrons that scroll up the deck, so the ramp reads as a direction
          rather than a slab, and shows which way to take it at a glance. */}
      <mesh position={[0, RAMP.thickness / 2 + 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[RAMP.width * 0.8, RAMP.length * 0.94]} />
        <meshBasicMaterial
          map={chevrons}
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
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
  const floorTex = useMemo(() => {
    const t = floorPanel()
    t.repeat.set(ARENA.halfX / 4, ARENA.halfZ / 4)
    return t
  }, [])
  const railHalf = RAMP.width / 2 + 0.25
  /** Rail centre height in the ramp's local frame, shared by mesh and collider. */
  const RAIL_LOCAL_Y = RAMP.thickness / 2 + 0.35

  return (
    <group>
      {/* ---- Visuals -------------------------------------------------- */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[ARENA.halfX * 2 + 6, ARENA.halfZ * 2 + 6]} />
        <meshStandardMaterial
          map={floorTex}
          color="#7f9dc4"
          metalness={0.55}
          roughness={0.45}
          emissive={new THREE.Color('#13425f')}
          emissiveIntensity={1.1}
        />
      </mesh>

      <Grid
        position={[0, 0.015, 0]}
        args={[ARENA.halfX * 2, ARENA.halfZ * 2]}
        cellSize={2}
        cellThickness={0.5}
        cellColor="#0d2637"
        sectionSize={10}
        sectionThickness={1}
        sectionColor="#12798f"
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
            opacity={0.14}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Bright goal line across each end: the clearest "this way" cue there is. */}
      {([1, -1] as const).map((sign) => (
        <mesh
          key={`goalline-${sign}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.05, sign * (ARENA.halfZ - 22)]}
        >
          <planeGeometry args={[ARENA.halfX * 2 - 8, 0.6]} />
          <meshBasicMaterial
            color={sign === TEAM.player.attackZ ? TEAM.player.color : TEAM.rival.color}
            transparent
            opacity={0.5}
            toneMapped={false}
          />
        </mesh>
      ))}

      {walls.map((w, i) => (
        <mesh key={`wallmesh-${i}`} position={w.position} rotation={[0, w.rotationY, 0]}>
          <boxGeometry args={[0.7, ARENA.wallHeight, w.halfLength * 2]} />
          <meshStandardMaterial
            color="#16253d"
            metalness={0.7}
            roughness={0.45}
            emissive={new THREE.Color('#123f63')}
            emissiveIntensity={0.5}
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
            {[-1, 1].map((sx) => (
              <CuboidCollider
                key={`backrail-col-${sx}`}
                args={[0.175, 0.45, BACK_SLOPE_LENGTH / 2]}
                position={[
                  sx * (RAMP.width / 2 + 0.25),
                  BACK_SLOPE_CENTER_Y + 0.8 * Math.cos(BACK_SLOPE.angle),
                  sign * (BACK_SLOPE_CENTER_Z + 0.8 * Math.sin(BACK_SLOPE.angle)),
                ]}
                rotation={[sign * BACK_SLOPE.angle, 0, 0]}
              />
            ))}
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
