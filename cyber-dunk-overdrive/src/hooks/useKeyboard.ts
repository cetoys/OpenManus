import { useEffect, useRef } from 'react'

export interface ControlState {
  forward: boolean
  back: boolean
  left: boolean
  right: boolean
  boost: boolean
  jump: boolean
  /** Edge-triggered: set on press, cleared once the sim consumes it. */
  shootPressed: boolean
  empPressed: boolean
  /**
   * Latched jump. `jump` alone would drop a quick tap whose keydown and keyup
   * both land between two frames — which is exactly what happens on a slow
   * machine, where frames can be 300ms apart.
   */
  jumpPressed: boolean
}

const emptyControls = (): ControlState => ({
  forward: false,
  back: false,
  left: false,
  right: false,
  boost: false,
  jump: false,
  shootPressed: false,
  empPressed: false,
  jumpPressed: false,
})

const KEY_MAP: Record<string, keyof ControlState> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  Space: 'jump',
}

/**
 * Global keyboard + mouse binding for the player rig.
 *
 * Returns a stable ref so the physics loop can read input without triggering a
 * React re-render on every keystroke.
 */
export function useKeyboard() {
  const controls = useRef<ControlState>(emptyControls())

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      const mapped = KEY_MAP[e.code]
      if (mapped) {
        controls.current[mapped] = true
        if (mapped === 'jump') controls.current.jumpPressed = true
        // Space and the arrows would otherwise scroll the page.
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
        return
      }
      if (e.code === 'KeyE') controls.current.shootPressed = true
      if (e.code === 'KeyF') controls.current.empPressed = true
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = KEY_MAP[e.code]
      if (mapped) controls.current[mapped] = false
    }

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) controls.current.shootPressed = true
    }

    // Dropping every held key on blur avoids a "stuck throttle" when the
    // player alt-tabs mid-boost.
    const onBlur = () => {
      controls.current = emptyControls()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  return controls
}
