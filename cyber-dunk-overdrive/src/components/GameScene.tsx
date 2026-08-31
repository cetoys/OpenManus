import { Physics } from '@react-three/rapier'
import { ARENA, GRAVITY } from '@/game/constants'
import { Arena } from './Arena'
import { Ball } from './Ball'
import { PlayerVehicle } from './PlayerVehicle'
import { AIEnemy, type AIEnemyProps } from './AIEnemy'
import { GameLogic } from './GameLogic'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'

/**
 * Bot roster. Rivals defend the +Z hoop, the ally lines up alongside the
 * player in the -Z half.
 */
const BOTS: AIEnemyProps[] = [
  { id: 'ally-7', label: 'ALLY-7', team: 'player', spawn: [-12, 1.4, -20], yaw: 0, skill: 0.62 },
  { id: 'cyborg-x', label: 'CYBORG-X', team: 'rival', spawn: [9, 1.4, 18], yaw: Math.PI, skill: 0.82 },
  { id: 'cyborg-v', label: 'CYBORG-V', team: 'rival', spawn: [-9, 1.4, 22], yaw: Math.PI, skill: 0.66 },
  { id: 'cyborg-z', label: 'CYBORG-Z', team: 'rival', spawn: [0, 1.4, 29], yaw: Math.PI, skill: 0.74 },
]

export function GameScene() {
  return (
    <>
      <color attach="background" args={['#04060f']} />
      <fog attach="fog" args={['#04060f', 55, 195]} />

      <ambientLight intensity={0.35} color="#6f8bff" />
      <hemisphereLight intensity={0.5} color="#22e4ff" groundColor="#170a2e" />
      <directionalLight
        position={[28, 46, 22]}
        intensity={1.15}
        color="#cfe4ff"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-ARENA.halfX - 8}
        shadow-camera-right={ARENA.halfX + 8}
        shadow-camera-top={ARENA.halfZ + 8}
        shadow-camera-bottom={-ARENA.halfZ - 8}
        shadow-camera-near={1}
        shadow-camera-far={140}
        shadow-bias={-0.0006}
      />
      {/* Rim lights give the arena its two-tone neon read. */}
      <pointLight position={[-ARENA.halfX, 14, 0]} intensity={220} distance={90} color="#8b5cff" decay={2} />
      <pointLight position={[ARENA.halfX, 14, 0]} intensity={220} distance={90} color="#ff2fd0" decay={2} />

      <Physics gravity={GRAVITY} timeStep={1 / 60}>
        <Arena />
        <Ball />
        <PlayerVehicle />
        {BOTS.map((bot) => (
          <AIEnemy key={bot.id} {...bot} />
        ))}
      </Physics>

      <GameLogic />
      <CameraRig />
      <Effects />
    </>
  )
}
