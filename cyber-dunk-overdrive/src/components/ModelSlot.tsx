import { Component, Suspense, type ReactNode } from 'react'
import { Gltf } from '@react-three/drei'
import { ASSET_MANIFEST, type AssetKey } from '@/lib/assets'

interface BoundaryProps {
  fallback: ReactNode
  children: ReactNode
}

/**
 * A missing or malformed .glb must never take the whole match down, so model
 * loading is wrapped in a boundary that silently reverts to the primitive.
 */
class ModelBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.warn('[cyber-dunk] model failed to load, using placeholder geometry', error)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

interface ModelSlotProps {
  assetKey: AssetKey
  /** Procedural geometry used when no model is configured. */
  children: ReactNode
}

/**
 * Renders the configured `.glb` for a slot, or the procedural placeholder
 * passed as children when the manifest has no URL for it.
 */
export function ModelSlot({ assetKey, children }: ModelSlotProps) {
  const config = ASSET_MANIFEST[assetKey]
  if (!config.url) return <>{children}</>

  return (
    <ModelBoundary fallback={children}>
      <Suspense fallback={children}>
        <Gltf
          src={config.url}
          scale={config.scale}
          position={config.offset}
          rotation={config.rotation}
        />
      </Suspense>
    </ModelBoundary>
  )
}
