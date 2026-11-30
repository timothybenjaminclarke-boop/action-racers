/**
 * Set-based keyboard state controller.
 * Fixes Local 2P keyup cross-contamination (releasing P2 Arrow keys no longer
 * cancels P1 WASD/Shift keys) and cleanly resets all held inputs on blur/pause.
 */
export function createInputController(isLocal2PFn) {
  const pressedCodes = new Set();

  const keys = {
    up: false,
    down: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
  };

  const keysP2 = {
    up: false,
    down: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
  };

  function syncDerivedKeys() {
    const split = Boolean(isLocal2PFn());
    if (split) {
      keys.up = pressedCodes.has('KeyW');
      keys.down = pressedCodes.has('KeyS');
      keys.left = pressedCodes.has('KeyA');
      keys.right = pressedCodes.has('KeyD');
      keys.drift = pressedCodes.has('Space');
      keys.nitro = pressedCodes.has('ShiftLeft');

      keysP2.up = pressedCodes.has('ArrowUp');
      keysP2.down = pressedCodes.has('ArrowDown');
      keysP2.left = pressedCodes.has('ArrowLeft');
      keysP2.right = pressedCodes.has('ArrowRight');
      keysP2.drift = pressedCodes.has('ShiftRight') || pressedCodes.has('Slash');
      keysP2.nitro = pressedCodes.has('Enter') || pressedCodes.has('Period') || pressedCodes.has('Numpad0');
    } else {
      keys.up = pressedCodes.has('KeyW') || pressedCodes.has('ArrowUp');
      keys.down = pressedCodes.has('KeyS') || pressedCodes.has('ArrowDown');
      keys.left = pressedCodes.has('KeyA') || pressedCodes.has('ArrowLeft');
      keys.right = pressedCodes.has('KeyD') || pressedCodes.has('ArrowRight');
      keys.drift = pressedCodes.has('Space');
      keys.nitro = pressedCodes.has('ShiftLeft') || pressedCodes.has('ShiftRight');

      keysP2.up = false;
      keysP2.down = false;
      keysP2.left = false;
      keysP2.right = false;
      keysP2.drift = false;
      keysP2.nitro = false;
    }
  }

  function handleKeyDown(code) {
    pressedCodes.add(code);
    syncDerivedKeys();
  }

  function handleKeyUp(code) {
    pressedCodes.delete(code);
    syncDerivedKeys();
  }

  function clearAll() {
    pressedCodes.clear();
    syncDerivedKeys();
  }

  return {
    pressedCodes,
    keys,
    keysP2,
    syncDerivedKeys,
    handleKeyDown,
    handleKeyUp,
    clearAll,
  };
}
