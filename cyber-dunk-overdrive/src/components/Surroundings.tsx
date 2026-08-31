import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ARENA } from '@/game/constants'
import { useGameStore } from '@/store/gameStore'

/** Deterministic pseudo-random, so the park looks the same every match. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const OUTER = 132

/**
 * The park the arena sits in.
 *
 * The stadium used to float in an unlit void, which is a large part of why it
 * read as "nothing out there" and made it hard to judge where you were. Giving
 * it real surroundings — lawn, trees, lamps, terraces and a skyline — costs
 * almost nothing because every repeated object is a single InstancedMesh, and
 * it gives the eye fixed landmarks outside the pitch.
 */
export function Surroundings() {
  const canopyRef = useRef<THREE.InstancedMesh>(null)
  // Scenery is the first thing to cut on a weak machine. Measured: the full
  // park cost roughly two thirds of the frame budget on a software renderer,
  // and none of it is anything the player interacts with.
  const detailed = useGameStore((st) => st.quality) === 'high'

  const { trunks, canopies, lamps, lampGlobes, terraces } = useMemo(() => {
    const rand = mulberry32(0xc7be)
    const trunks: THREE.Matrix4[] = []
    const canopies: THREE.Matrix4[] = []
    const lamps: THREE.Matrix4[] = []
    const lampGlobes: THREE.Matrix4[] = []
    const terraces: THREE.Matrix4[] = []

    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const pos = new THREE.Vector3()
    const scl = new THREE.Vector3()

    // Trees in a broad band outside the barrier, thinned near the ends so they
    // never sit in front of a hoop.
    for (let i = 0; i < (detailed ? 150 : 44); i++) {
      const angle = rand() * Math.PI * 2
      const radius = 1 + rand() * 0.85
      const x = Math.cos(angle) * (ARENA.halfX + 16) * radius
      const z = Math.sin(angle) * (ARENA.halfZ + 14) * radius
      if (Math.abs(x) < ARENA.halfX + 9 && Math.abs(z) < ARENA.halfZ + 9) continue
      if (Math.hypot(x / 1.6, z) > OUTER) continue

      const h = 4 + rand() * 5
      const lean = (rand() - 0.5) * 0.08
      q.setFromEuler(new THREE.Euler(lean, rand() * Math.PI, lean))

      pos.set(x, h / 2, z)
      scl.set(1, h / 4, 1)
      trunks.push(m.clone().compose(pos, q, scl))

      const crown = 2.4 + rand() * 1.8
      pos.set(x, h + crown * 0.55, z)
      scl.set(crown, crown * 1.15, crown)
      canopies.push(m.clone().compose(pos, q, scl))
    }

    // Lamp posts on a ring, evenly spaced so they read as a path.
    for (let i = 0; i < 24; i++) {
      const t = (i / 24) * Math.PI * 2
      const x = Math.cos(t) * (ARENA.halfX + 13)
      const z = Math.sin(t) * (ARENA.halfZ + 11)
      q.identity()
      pos.set(x, 3.4, z)
      scl.set(1, 1, 1)
      lamps.push(m.clone().compose(pos, q, scl))
      pos.set(x, 7.1, z)
      lampGlobes.push(m.clone().compose(pos, q, scl))
    }

    // Stepped terraces facing the pitch on all four sides.
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      for (let step = 0; step < 4; step++) {
        const out = 4 + step * 3.2
        const h = 1.2 + step * 1.5
        q.identity()
        if (sx !== 0) {
          pos.set(sx * (ARENA.halfX + out), h / 2, 0)
          scl.set(3, h, ARENA.halfZ * 1.5)
        } else {
          pos.set(0, h / 2, sz * (ARENA.halfZ + out))
          scl.set(ARENA.halfX * 1.6, h, 3)
        }
        terraces.push(m.clone().compose(pos, q, scl))
      }
    }

    return { trunks, canopies, lamps, lampGlobes, terraces }
  }, [detailed])

  const apply = (mesh: THREE.InstancedMesh | null, list: THREE.Matrix4[]) => {
    if (!mesh) return
    list.forEach((mat, i) => mesh.setMatrixAt(i, mat))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }

  useFrame(({ clock }) => {
    // A touch of sway so the tree line isn't dead still.
    if (canopyRef.current) {
      canopyRef.current.rotation.z = Math.sin(clock.elapsedTime * 0.35) * 0.006
    }
  })

  return (
    <group>
      {/* Lawn the whole park sits on, tucked just under the arena slab. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.4, 0]}>
        <circleGeometry args={[OUTER * 1.35, 36]} />
        <meshBasicMaterial color="#122b1a" />
      </mesh>

      {/* Paved apron between the lawn and the barrier. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.32, 0]}>
        <ringGeometry args={[ARENA.halfZ + 2, ARENA.halfZ + 12, 64]} />
        <meshBasicMaterial color="#252b3b" />
      </mesh>

      <instancedMesh
        ref={(el) => apply(el, trunks)}
        args={[undefined, undefined, trunks.length]}
      >
        <cylinderGeometry args={[0.28, 0.42, 4, 6]} />
        <meshBasicMaterial color="#3d2d20" />
      </instancedMesh>

      <instancedMesh
        ref={(el) => {
          canopyRef.current = el
          apply(el, canopies)
        }}
        args={[undefined, undefined, canopies.length]}
      >
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#2b5f36" />
      </instancedMesh>

      {detailed && (
        <>
      <instancedMesh ref={(el) => apply(el, lamps)} args={[undefined, undefined, lamps.length]}>
        <cylinderGeometry args={[0.16, 0.22, 7, 6]} />
        <meshBasicMaterial color="#222a3c" />
      </instancedMesh>

      <instancedMesh
        ref={(el) => apply(el, lampGlobes)}
        args={[undefined, undefined, lampGlobes.length]}
      >
        <sphereGeometry args={[0.42, 10, 8]} />
        <meshBasicMaterial color="#ffe9b8" toneMapped={false} />
      </instancedMesh>

      <instancedMesh
        ref={(el) => apply(el, terraces)}
        args={[undefined, undefined, terraces.length]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#26304a" />
      </instancedMesh>
        </>
      )}

      <Skyline />
    </group>
  )
}

/** Distant blocks on the horizon, so the world has an edge you can read. */
function Skyline() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const towers = useMemo(() => {
    const rand = mulberry32(0x5a71)
    const out: THREE.Matrix4[] = []
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const pos = new THREE.Vector3()
    const scl = new THREE.Vector3()
    for (let i = 0; i < 44; i++) {
      const t = (i / 44) * Math.PI * 2 + rand() * 0.05
      const r = 210 + rand() * 90
      const h = 18 + rand() * 70
      const w = 9 + rand() * 14
      q.setFromEuler(new THREE.Euler(0, t, 0))
      pos.set(Math.cos(t) * r, h / 2 - 2, Math.sin(t) * r)
      scl.set(w, h, w)
      out.push(m.clone().compose(pos, q, scl))
    }
    return out
  }, [])

  return (
    <instancedMesh
      ref={(el) => {
        ref.current = el
        if (!el) return
        towers.forEach((mat, i) => el.setMatrixAt(i, mat))
        el.instanceMatrix.needsUpdate = true
        el.computeBoundingSphere()
      }}
      args={[undefined, undefined, towers.length]}
      frustumCulled={false}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#16233d" />
    </instancedMesh>
  )
}
