import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { INTRO_COURSE } from '../src/data/courses.js';
import {
  INTRO_STEPS,
  createIntroState,
  stepIntroTutorial,
  notifyIntroPowerupUsed,
  getIntroPromptState,
} from '../src/gameplay/introTutorial.js';

describe('Brief Intro Track & 5-Step Onboarding Flow', () => {
  it('defines INTRO_COURSE with wide, safe geometry and generous gift cubes', () => {
    expect(INTRO_COURSE.id).toBe('intro');
    expect(INTRO_COURSE.isIntro).toBe(true);
    expect(INTRO_COURSE.width).toBeGreaterThanOrEqual(28);
    expect(INTRO_COURSE.splits).toEqual([]);
    expect(INTRO_COURSE.openDropZones).toEqual([]);
    expect(INTRO_COURSE.controlPoints.length).toBeGreaterThanOrEqual(8);
    expect(INTRO_COURSE.itemRows.length).toBeGreaterThanOrEqual(4);
    expect(INTRO_STEPS.map((s) => s.id)).toEqual(['forward', 'steer', 'nitro', 'cubes', 'drift']);
  });

  it('walks step-by-step through Forward -> Steering -> Nitro -> Gift Cubes -> Drifting -> Finish', () => {
    const intro = createIntroState();
    const racer = {
      speed: 45,
      nitro: 20,
      isBoosting: false,
      heldPowerup: null,
      rouletteTimer: 0,
      isDrifting: false,
      driftCharge: 0,
      driftTier: 0,
      lap: 1,
      u: 0.1,
    };
    const idleCtrl = { up: false, down: false, left: false, right: false, drift: false, nitro: false };

    // Step 1: Forward
    expect(intro.stepIdx).toBe(0);
    let ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 0.6);
    expect(ev.completedStepIdx).toBe(-1);
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 0.6);
    expect(ev.completedStepIdx).toBe(0);
    expect(ev.enteredStepIdx).toBe(1);
    expect(intro.stepIdx).toBe(1);

    // Step 2: Steering (requires both left and right)
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true, left: true }, 0.4);
    expect(ev.completedStepIdx).toBe(-1);
    expect(getIntroPromptState(intro, racer).hint).toContain('RIGHT');
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true, right: true }, 0.4);
    expect(ev.completedStepIdx).toBe(1);
    expect(ev.enteredStepIdx).toBe(2);
    expect(intro.stepIdx).toBe(2);

    // Step 3: Nitro (auto-refills low nitro when not boosting, completes once boosted)
    stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 0.5);
    expect(racer.nitro).toBeGreaterThan(20);
    racer.isBoosting = true;
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true, nitro: true }, 0.6);
    expect(ev.completedStepIdx).toBe(2);
    expect(ev.enteredStepIdx).toBe(3);
    racer.isBoosting = false;

    // Step 4: Gift Cubes (collect ? cube, then activate with [E])
    racer.heldPowerup = { id: 'SOLAR_SURGE', name: 'SOLAR SURGE' };
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 0.1);
    expect(intro.cubePickedUp).toBe(true);
    expect(ev.completedStepIdx).toBe(-1);
    expect(getIntroPromptState(intro, racer).hint).toContain('[E]');

    racer.heldPowerup = null;
    notifyIntroPowerupUsed(intro);
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 0.05);
    expect(ev.completedStepIdx).toBe(3);
    expect(ev.enteredStepIdx).toBe(4);

    // Step 5: Drifting (charge to tier >= 1 and release)
    racer.isDrifting = true;
    racer.driftCharge = 0.7;
    racer.driftTier = 1;
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true, drift: true, right: true }, 0.2);
    expect(ev.completedStepIdx).toBe(-1);
    expect(getIntroPromptState(intro, racer).hint).toContain('RELEASE');

    // Mastering the last skill just after crossing into Lap 2 arms the auto-finish safety net
    racer.isDrifting = false;
    racer.lap = 2;
    racer.u = 0.03;
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 0.05);
    expect(ev.completedStepIdx).toBe(4);
    expect(ev.allSkillsCompleted).toBe(true);
    expect(intro.completedSteps).toEqual([true, true, true, true, true]);
    expect(getIntroPromptState(intro, racer).allDone).toBe(true);

    racer.u = 0.12;
    ev = stepIntroTutorial(intro, racer, { ...idleCtrl, up: true }, 2.0);
    expect(ev.autoFinish).toBe(true);
    expect(intro.finished).toBe(true);
  });

  it('never auto-finishes mid-track: skills mastered away from the line must still cross it', () => {
    const intro = createIntroState();
    intro.stepIdx = 4;
    intro.completedSteps = [true, true, true, true, false];
    intro.driftWasCharging = true;
    const racer = { lap: 2, u: 0.2, speed: 40, isDrifting: false, nitro: 50, heldPowerup: null, rouletteTimer: 0 };
    let ev = stepIntroTutorial(intro, racer, { up: true }, 0.05);
    expect(ev.allSkillsCompleted).toBe(true);
    for (let i = 0; i < 20; i++) {
      racer.u += 0.01;
      ev = stepIntroTutorial(intro, racer, { up: true }, 0.5);
      expect(ev.autoFinish).toBe(false);
    }
    expect(intro.finished).toBe(false);
  });

  it('has no reset buttons anywhere in src/index.html', () => {
    const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
    expect(html).not.toContain('btn-restart-hud');
    expect(html).not.toContain('btn-reset-save');
    const buttonMatches = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/gi) || [];
    for (const btnHtml of buttonMatches) {
      expect(btnHtml.toUpperCase()).not.toMatch(/>\s*[^<]*RESET[^<]*</);
    }
  });
});
