import { describe, it, expect } from 'vitest';
import { createInputController } from '../src/utils/inputState.js';

describe('Set-Based Input Controller (Local 2P Isolation & Blur Reset)', () => {
  it('prevents Local 2P keyup cross-contamination (releasing P2 Arrow keys keeps P1 WASD held)', () => {
    const ctrl = createInputController(() => true);

    // P1 holds W + ShiftLeft, P2 holds ArrowUp + ShiftRight
    ctrl.handleKeyDown('KeyW');
    ctrl.handleKeyDown('ShiftLeft');
    ctrl.handleKeyDown('ArrowUp');
    ctrl.handleKeyDown('ShiftRight');

    expect(ctrl.keys.up).toBe(true);
    expect(ctrl.keys.nitro).toBe(true);
    expect(ctrl.keysP2.up).toBe(true);
    expect(ctrl.keysP2.drift).toBe(true);

    // P2 releases ArrowUp & ShiftRight — P1 MUST stay accelerating & boosting!
    ctrl.handleKeyUp('ArrowUp');
    ctrl.handleKeyUp('ShiftRight');

    expect(ctrl.keys.up).toBe(true);
    expect(ctrl.keys.nitro).toBe(true);
    expect(ctrl.keysP2.up).toBe(false);
    expect(ctrl.keysP2.drift).toBe(false);
  });

  it('supports overlapping W + ArrowUp cleanly in 1P mode', () => {
    const ctrl = createInputController(() => false);
    ctrl.handleKeyDown('KeyW');
    ctrl.handleKeyDown('ArrowUp');
    ctrl.handleKeyUp('KeyW');
    expect(ctrl.keys.up).toBe(true);
    ctrl.handleKeyUp('ArrowUp');
    expect(ctrl.keys.up).toBe(false);
  });

  it('clears all stuck keys cleanly on window blur / pause', () => {
    const ctrl = createInputController(() => true);
    ctrl.handleKeyDown('KeyW');
    ctrl.handleKeyDown('ArrowLeft');
    ctrl.clearAll();
    expect(ctrl.keys.up).toBe(false);
    expect(ctrl.keysP2.left).toBe(false);
    expect(ctrl.pressedCodes.size).toBe(0);
  });
});
