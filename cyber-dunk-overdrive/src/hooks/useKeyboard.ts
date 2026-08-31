import { useEffect } from 'react'
import { playerInput, releaseAll } from '@/game/input'

type Digital = 'forward' | 'back' | 'left' | 'right' | 'boost' | 'jump' | 'handbrake'

/**
 * Physical key positions. `event.code` is layout-independent, so WASD keeps
 * working on AZERTY, QWERTZ and Turkish-Q without remapping.
 */
const BY_CODE: Record<string, Digital> = {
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
  KeyX: 'handbrake',
  ControlLeft: 'handbrake',
  ControlRight: 'handbrake',
}

/**
 * Printed labels, as a fallback. On layouts where the letters sit somewhere
 * else entirely — Turkish-F, Dvorak — `code` reports the QWERTY position of a
 * key the player sees a different letter on, so honour what is written on it
 * too. Whichever the player reaches for, the rig moves.
 */
const BY_KEY: Record<string, Digital> = {
  w: 'forward',
  s: 'back',
  a: 'left',
  d: 'right',
  shift: 'boost',
  ' ': 'jump',
  x: 'handbrake',
}

const actionFor = (e: KeyboardEvent): Digital | undefined =>
  BY_CODE[e.code] ?? BY_KEY[e.key?.toLowerCase()]

const isShoot = (e: KeyboardEvent) => e.code === 'KeyE' || e.key?.toLowerCase() === 'e'
const isEmp = (e: KeyboardEvent) => e.code === 'KeyF' || e.key?.toLowerCase() === 'f'

/** Binds keyboard and mouse to the shared input struct. */
export function useKeyboard() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      playerInput.everReceived = true

      const action = actionFor(e)
      if (action) {
        playerInput[action] = true
        // Latched, so a tap whose press and release both land between two
        // frames is never swallowed on a slow machine.
        if (action === 'jump') playerInput.jumpPressed = true
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
        return
      }
      if (isShoot(e)) playerInput.shootPressed = true
      if (isEmp(e)) playerInput.empPressed = true
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const action = actionFor(e)
      if (action) playerInput[action] = false
    }

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      playerInput.everReceived = true
      playerInput.shootPressed = true
    }

    // Alt-tabbing mid-boost would otherwise leave the throttle stuck open.
    const onBlur = () => releaseAll()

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
}
