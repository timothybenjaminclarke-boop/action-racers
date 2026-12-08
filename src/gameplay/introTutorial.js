// Track fraction past the start line that still counts as "just crossed it"
const INTRO_JUST_PAST_LINE_U = 0.06;

export const INTRO_STEPS = [
  {
    id: 'forward',
    num: 1,
    shortLabel: 'FORWARD',
    title: 'DRIVE FORWARD',
    badge: 'STEP 1/5',
    defaultHint: 'HOLD [W] OR [↑] TO ACCELERATE',
    doneCallout: 'NICE SPEED!',
  },
  {
    id: 'steer',
    num: 2,
    shortLabel: 'STEER',
    title: 'STEER LEFT & RIGHT',
    badge: 'STEP 2/5',
    defaultHint: 'USE [A]/[D] OR [←]/[→] TO STEER BOTH WAYS',
    doneCallout: 'SHARP STEERING!',
  },
  {
    id: 'nitro',
    num: 3,
    shortLabel: 'NITRO',
    title: 'NITRO BOOST',
    badge: 'STEP 3/5',
    defaultHint: 'HOLD [SHIFT] FOR A NITRO SPEED SURGE',
    doneCallout: 'NITRO BLAST!',
  },
  {
    id: 'cubes',
    num: 4,
    shortLabel: 'CUBES',
    title: 'GIFT CUBES',
    badge: 'STEP 4/5',
    defaultHint: 'DRIVE THROUGH A [?] CUBE AHEAD',
    doneCallout: 'POWERUP FIRED!',
  },
  {
    id: 'drift',
    num: 5,
    shortLabel: 'DRIFT',
    title: 'DRIFT TURNS',
    badge: 'STEP 5/5',
    defaultHint: 'HOLD [SPACE] + STEER TO DRIFT, THEN RELEASE',
    doneCallout: 'DRIFT MASTER!',
  },
];

export function createIntroState() {
  return {
    stepIdx: 0,
    forwardTime: 0,
    steerLeftTime: 0,
    steerRightTime: 0,
    nitroTime: 0,
    cubePickedUp: false,
    cubeUsed: false,
    driftWasCharging: false,
    driftHoldTime: 0,
    allDoneTimer: 0,
    doneJustPastLine: false,
    completedSteps: [false, false, false, false, false],
    finished: false,
  };
}

export function notifyIntroPowerupUsed(intro) {
  if (!intro || intro.finished) return;
  if (intro.stepIdx === 3) {
    intro.cubePickedUp = true;
    intro.cubeUsed = true;
  }
}

export function getIntroPromptState(intro, racer) {
  if (!intro) return null;
  if (intro.stepIdx >= INTRO_STEPS.length) {
    return {
      stepIdx: INTRO_STEPS.length,
      badge: 'FINAL SPRINT',
      title: 'CROSS THE FINISH LINE!',
      hint: 'ALL 5 SKILLS MASTERED — HEAD FOR THE CHECKERED GATE!',
      progress: 1,
      allDone: true,
    };
  }

  const step = INTRO_STEPS[intro.stepIdx];
  let hint = step.defaultHint;
  let progress = 0;

  if (intro.stepIdx === 0) {
    progress = Math.min(1, intro.forwardTime / 1.1);
  } else if (intro.stepIdx === 1) {
    const leftDone = intro.steerLeftTime >= 0.35;
    const rightDone = intro.steerRightTime >= 0.35;
    progress = Math.min(1, (intro.steerLeftTime + intro.steerRightTime) / 0.7);
    if (leftDone && !rightDone) {
      hint = 'LEFT ✓ — NOW STEER RIGHT [D] OR [→]';
    } else if (rightDone && !leftDone) {
      hint = 'RIGHT ✓ — NOW STEER LEFT [A] OR [←]';
    }
  } else if (intro.stepIdx === 2) {
    progress = Math.min(1, intro.nitroTime / 0.55);
  } else if (intro.stepIdx === 3) {
    if (racer && racer.heldPowerup) {
      progress = 0.65;
      hint = `GOT ${racer.heldPowerup.name}! PRESS [E] TO USE IT!`;
    } else if (racer && racer.rouletteTimer > 0) {
      progress = 0.45;
      hint = 'CUBE COLLECTED! GET READY TO PRESS [E]...';
    } else if (intro.cubePickedUp) {
      progress = 0.65;
      hint = 'PRESS [E] TO TRIGGER YOUR POWERUP!';
    } else {
      progress = 0;
    }
  } else if (intro.stepIdx === 4) {
    if (racer && racer.isDrifting) {
      progress = Math.min(0.95, Math.max((racer.driftCharge || 0) / 0.55, intro.driftHoldTime / 1.35));
      if ((racer.driftTier || 0) >= 1) {
        hint = 'CHARGED! RELEASE [SPACE] FOR MINI-TURBO!';
      } else {
        hint = 'KEEP HOLDING [SPACE] + STEERING TO CHARGE...';
      }
    } else {
      progress = Math.min(0.9, intro.driftHoldTime / 1.35);
    }
  }

  return {
    stepIdx: intro.stepIdx,
    badge: step.badge,
    title: step.title,
    hint,
    progress,
    allDone: false,
  };
}

/**
 * Pure per-frame step evaluator for the 5-step Intro Track.
 * Returns events describing any step transition or auto-finish trigger.
 */
export function stepIntroTutorial(intro, racer, ctrl, dt) {
  const events = {
    completedStepIdx: -1,
    enteredStepIdx: -1,
    allSkillsCompleted: false,
    autoFinish: false,
  };
  if (!intro || !racer || intro.finished || dt <= 0) return events;

  const completeCurrentStep = () => {
    const finishedIdx = intro.stepIdx;
    intro.completedSteps[finishedIdx] = true;
    events.completedStepIdx = finishedIdx;
    intro.stepIdx += 1;
    if (intro.stepIdx < INTRO_STEPS.length) {
      events.enteredStepIdx = intro.stepIdx;
    } else {
      events.allSkillsCompleted = true;
      // Remember whether the last skill landed just after crossing the line (lap 2+, u near 0)
      intro.doneJustPastLine = (racer.lap || 1) >= 2 && (racer.u || 0) < INTRO_JUST_PAST_LINE_U;
    }
  };

  if (intro.stepIdx === 0) {
    // Step 1: Forward acceleration
    if (ctrl.up && racer.speed > 12) {
      intro.forwardTime += dt;
    }
    if (intro.forwardTime >= 1.1) {
      completeCurrentStep();
    }
  } else if (intro.stepIdx === 1) {
    // Step 2: Steering left & right
    if (racer.speed > 10) {
      if (ctrl.left) intro.steerLeftTime = Math.min(0.35, intro.steerLeftTime + dt);
      if (ctrl.right) intro.steerRightTime = Math.min(0.35, intro.steerRightTime + dt);
    }
    if (intro.steerLeftTime >= 0.35 && intro.steerRightTime >= 0.35) {
      completeCurrentStep();
    }
  } else if (intro.stepIdx === 2) {
    // Step 3: Nitro boost (keep nitro topped up so player can never stall out)
    if (racer.nitro < 35 && !racer.isBoosting) {
      racer.nitro = Math.min(80, racer.nitro + 30 * dt);
    }
    if (racer.isBoosting) {
      intro.nitroTime += dt;
    }
    if (intro.nitroTime >= 0.55) {
      completeCurrentStep();
    }
  } else if (intro.stepIdx === 3) {
    // Step 4: Gift Cubes (collect a ? cube and press E to use it)
    if (racer.heldPowerup || (racer.rouletteTimer || 0) > 0) {
      intro.cubePickedUp = true;
    }
    if (intro.cubePickedUp && intro.cubeUsed) {
      completeCurrentStep();
    }
  } else if (intro.stepIdx === 4) {
    // Step 5: Drifting (hold Space + steer to charge Mini-Turbo, then release — or sustain a full drift)
    if (racer.isDrifting) {
      intro.driftHoldTime += dt;
      if ((racer.driftTier || 0) >= 1) {
        intro.driftWasCharging = true;
      }
    }
    const releasedChargedDrift = intro.driftWasCharging && !racer.isDrifting;
    const sustainedLongDrift = intro.driftHoldTime >= 1.35;
    if (releasedChargedDrift || sustainedLongDrift) {
      completeCurrentStep();
    }
  } else {
    // All 5 skills complete! Wait for finish line crossing, or auto-finish if they just crossed on Lap 2+
    // Safety net ONLY for a player who crossed the line moments before mastering the last skill, so they
    // don't have to drive a whole extra lap. Anyone else must actually cross the finish line.
    intro.allDoneTimer += dt;
    if (intro.doneJustPastLine && intro.allDoneTimer >= 1.0) {
      intro.finished = true;
      events.autoFinish = true;
    }
  }

  return events;
}
