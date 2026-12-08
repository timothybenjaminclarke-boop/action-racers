import { state } from '../state/gameState.js';

const TRACKS = [
  {
    stepSec: 0.119,
    bass: [130.81, 0, 130.81, 196.0, 174.61, 0, 146.83, 196.0, 130.81, 0, 130.81, 164.81, 196.0, 0, 220.0, 196.0],
    lead: [523.25, 0, 659.25, 783.99, 0, 659.25, 783.99, 1046.5, 880.0, 0, 783.99, 659.25, 587.33, 659.25, 783.99, 0],
    leadType: 'triangle',
    pad: [261.63, 329.63, 392.0],
  },
  {
    stepSec: 0.115,
    bass: [146.83, 146.83, 0, 220.0, 174.61, 174.61, 0, 261.63, 130.81, 130.81, 0, 196.0, 146.83, 0, 220.0, 261.63],
    lead: [587.33, 880.0, 698.46, 1046.5, 880.0, 0, 698.46, 659.25, 523.25, 783.99, 659.25, 880.0, 783.99, 0, 659.25, 587.33],
    leadType: 'sine',
    pad: [293.66, 349.23, 440.0],
  },
  {
    stepSec: 0.110,
    bass: [164.81, 0, 164.81, 246.94, 174.61, 0, 164.81, 146.83, 164.81, 196.0, 220.0, 0, 246.94, 220.0, 196.0, 146.83],
    lead: [659.25, 783.99, 698.46, 0, 987.77, 880.0, 783.99, 659.25, 587.33, 659.25, 783.99, 987.77, 1318.5, 0, 987.77, 783.99],
    leadType: 'triangle',
    pad: [329.63, 392.0, 493.88],
  },
  {
    stepSec: 0.113,
    bass: [174.61, 0, 174.61, 261.63, 196.0, 0, 220.0, 261.63, 174.61, 0, 220.0, 261.63, 293.66, 0, 261.63, 220.0],
    lead: [698.46, 880.0, 1046.5, 0, 1174.66, 1046.5, 880.0, 698.46, 783.99, 1046.5, 1174.66, 1396.91, 1318.5, 0, 1046.5, 880.0],
    leadType: 'triangle',
    pad: [349.23, 440.0, 523.25],
  },
  {
    stepSec: 0.112,
    bass: [110.0, 0, 110.0, 164.81, 130.81, 0, 146.83, 164.81, 110.0, 0, 130.81, 196.0, 174.61, 0, 164.81, 130.81],
    lead: [440.0, 659.25, 880.0, 1046.5, 880.0, 659.25, 783.99, 1174.66, 1046.5, 880.0, 659.25, 523.25, 659.25, 783.99, 987.77, 880.0],
    leadType: 'sine',
    pad: [220.0, 329.63, 440.0],
  },
  {
    stepSec: 0.119,
    bass: [98.0, 98.0, 0, 116.54, 130.81, 0, 98.0, 0, 92.5, 92.5, 0, 110.0, 116.54, 0, 146.83, 130.81],
    lead: [392.0, 0, 466.16, 523.25, 466.16, 392.0, 369.99, 0, 392.0, 587.33, 523.25, 466.16, 440.0, 0, 392.0, 0],
    leadType: 'triangle',
    pad: [196.0, 233.08, 293.66],
  },
  {
    // Midnight Carnival calliope (slot 6). 130 BPM: 4 steps per beat, oom-pah bass ON the beat so
    // the music and the beat-sync boost pads land together (scheduled on the race clock).
    stepSec: 60 / 130 / 4,
    bass: [130.81, 0, 0, 0, 196.0, 0, 0, 0, 174.61, 0, 0, 0, 196.0, 0, 146.83, 0],
    lead: [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 523.25, 698.46, 880.0, 1046.5, 880.0, 783.99, 659.25, 587.33, 0],
    leadType: 'square',
    pad: [261.63, 329.63, 392.0],
  },
  {
    stepSec: 0.105,
    bass: [110.0, 110.0, 130.81, 110.0, 146.83, 110.0, 164.81, 146.83, 110.0, 110.0, 130.81, 146.83, 164.81, 174.61, 164.81, 130.81],
    lead: [440.0, 523.25, 659.25, 880.0, 783.99, 659.25, 587.33, 659.25, 880.0, 987.77, 1046.5, 880.0, 783.99, 659.25, 523.25, 440.0],
    leadType: 'sawtooth',
    pad: [220.0, 261.63, 329.63],
  },
  {
    stepSec: 0.112,
    bass: [82.41, 0, 82.41, 123.47, 98.0, 0, 92.5, 82.41, 82.41, 0, 110.0, 123.47, 146.83, 0, 123.47, 98.0],
    lead: [329.63, 493.88, 392.0, 0, 659.25, 587.33, 493.88, 392.0, 369.99, 493.88, 659.25, 783.99, 659.25, 0, 493.88, 392.0],
    leadType: 'triangle',
    pad: [164.81, 246.94, 329.63],
  },
  {
    stepSec: 0.110,
    bass: [130.81, 0, 164.81, 196.0, 146.83, 0, 196.0, 220.0, 130.81, 164.81, 196.0, 0, 246.94, 220.0, 196.0, 164.81],
    lead: [523.25, 659.25, 783.99, 987.77, 880.0, 783.99, 659.25, 783.99, 1046.5, 987.77, 783.99, 659.25, 587.33, 783.99, 880.0, 659.25],
    leadType: 'sine',
    pad: [261.63, 329.63, 493.88],
  },
  {
    stepSec: 0.107,
    bass: [123.47, 123.47, 0, 185.0, 146.83, 146.83, 0, 220.0, 164.81, 0, 185.0, 220.0, 246.94, 0, 185.0, 146.83],
    lead: [493.88, 739.99, 987.77, 739.99, 587.33, 880.0, 1174.66, 880.0, 659.25, 987.77, 1318.5, 987.77, 739.99, 587.33, 493.88, 0],
    leadType: 'triangle',
    pad: [246.94, 293.66, 369.99],
  },
  {
    stepSec: 0.104,
    bass: [146.83, 146.83, 220.0, 146.83, 174.61, 174.61, 261.63, 220.0, 196.0, 196.0, 293.66, 220.0, 164.81, 174.61, 220.0, 196.0],
    lead: [587.33, 0, 880.0, 783.99, 698.46, 880.0, 1046.5, 1174.66, 1046.5, 880.0, 783.99, 698.46, 659.25, 783.99, 880.0, 0],
    leadType: 'sawtooth',
    pad: [293.66, 349.23, 440.0],
  },
];

function disconnectOnEnded(sourceNode, ...nodes) {
  sourceNode.onended = () => {
    try {
      sourceNode.disconnect();
      for (const n of nodes) {
        if (n) n.disconnect();
      }
    } catch {
      // Node already disconnected
    }
  };
}

export class ComicSoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;       // Independent SFX mute
    this.musicMuted = false;  // Independent BGM mute
    this.initialized = false;
    this.masterCompressor = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.jetNoise = null;
    this.jetNoiseGain = null;
    this.jetFilter = null;
    this.screechNoise = null;
    this.screechGain = null;
    this.screechFilter = null;
    this.sfxBus = null;
    this.sfxWarmFilter = null;
    this.musicBus = null;
    this.noiseBuffer = null;

    this.musicStep = 0;
    this.musicTimer = null;
    this.nextNoteTime = 0;
    this.musicCourseIdx = 0;
    this.musicPlaying = false;
    this.pendingMusicCourseIdx = null;
    this._continuousSilenced = false;
    this._lastContinuousAt = 0;

    this._installUnlockAndVisibilityHandlers();
  }

  _installUnlockAndVisibilityHandlers() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const unlockOnGesture = () => {
      this.init();
      if (this.pendingMusicCourseIdx !== null && !this.musicPlaying) {
        const idx = this.pendingMusicCourseIdx;
        this.pendingMusicCourseIdx = null;
        this.startMusic(idx, this.musicOpts || {});
      }
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlockOnGesture);
        window.removeEventListener('keydown', unlockOnGesture);
      }
    };
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      } else if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().then(() => {
          if (this.musicPlaying && this.ctx) {
            this.nextNoteTime = this.ctx.currentTime + 0.05;
          }
        }).catch(() => {});
      }
    });
  }

  _canPlayAudio() {
    return Boolean(this.initialized && this.ctx && this.ctx.state === 'running');
  }

  init() {
    if (this.initialized) {
      if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        this.ctx.resume().then(() => {
          if (this.pendingMusicCourseIdx !== null && !this.musicPlaying) {
            const idx = this.pendingMusicCourseIdx;
            this.pendingMusicCourseIdx = null;
            this.startMusic(idx, this.musicOpts || {});
          }
        }).catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
    } catch {
      return;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    // Master DynamicsCompressor prevents hard clipping when music + boost + overdrive stack
    this.masterCompressor = this.ctx.createDynamicsCompressor();
    this.masterCompressor.threshold.value = -12;
    this.masterCompressor.knee.value = 18;
    this.masterCompressor.ratio.value = 6;
    this.masterCompressor.attack.value = 0.004;
    this.masterCompressor.release.value = 0.16;
    this.masterCompressor.connect(this.ctx.destination);

    this.sfxWarmFilter = this.ctx.createBiquadFilter();
    this.sfxWarmFilter.type = 'lowpass';
    this.sfxWarmFilter.frequency.value = 3100;
    this.sfxWarmFilter.Q.value = 0.7;

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.muted ? 0 : 0.24;
    this.sfxWarmFilter.connect(this.sfxBus);
    this.sfxBus.connect(this.masterCompressor);

    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicMuted ? 0 : 0.28;
    this.musicBus.connect(this.masterCompressor);

    const bufferSize = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous retro-futuristic jet engine hum
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0001;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 220;
    this.engineFilter.Q.value = 1.6;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'triangle';
    this.engineOsc1.frequency.value = 62;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'sine';
    this.engineOsc2.frequency.value = 124.5;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxWarmFilter);
    this.engineOsc1.start();
    this.engineOsc2.start();

    this.jetNoise = this.ctx.createBufferSource();
    this.jetNoise.buffer = this.noiseBuffer;
    this.jetNoise.loop = true;
    this.jetFilter = this.ctx.createBiquadFilter();
    this.jetFilter.type = 'bandpass';
    this.jetFilter.frequency.value = 460;
    this.jetFilter.Q.value = 1.0;
    this.jetNoiseGain = this.ctx.createGain();
    this.jetNoiseGain.gain.value = 0.0001;
    this.jetNoise.connect(this.jetFilter);
    this.jetFilter.connect(this.jetNoiseGain);
    this.jetNoiseGain.connect(this.sfxWarmFilter);
    this.jetNoise.start();

    this.screechNoise = this.ctx.createBufferSource();
    this.screechNoise.buffer = this.noiseBuffer;
    this.screechNoise.loop = true;
    this.screechFilter = this.ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1150;
    this.screechFilter.Q.value = 4.2;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0.0001;
    this.screechNoise.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.sfxWarmFilter);
    this.screechNoise.start();

    this.initialized = true;

    if (this.pendingMusicCourseIdx !== null) {
      const idx = this.pendingMusicCourseIdx;
      this.pendingMusicCourseIdx = null;
      this.startMusic(idx, this.musicOpts || {});
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx && this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(m ? 0 : 0.24, this.ctx.currentTime, 0.03);
    }
  }

  setMusicMuted(m) {
    this.musicMuted = m;
    if (this.ctx && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(m ? 0 : 0.28, this.ctx.currentTime, 0.04);
    }
  }

  _scheduleMusicStep(trk, stepIdx, t) {
    const s = stepIdx % 16;
    const pitchMult = state.trackDir === -1 ? 1.05946 : 1.0;

    const bFreq = trk.bass[s];
    if (bFreq > 0) {
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bFreq * pitchMult, t);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(520, t);
      filt.frequency.exponentialRampToValueAtTime(190, t + 0.14);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.musicBus);
      disconnectOnEnded(osc, filt, g);
      osc.start(t);
      osc.stop(t + 0.19);
    }

    const lFreq = trk.lead[s];
    if (lFreq > 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = trk.leadType;
      osc.frequency.setValueAtTime(lFreq * pitchMult, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
      osc.connect(g);
      g.connect(this.musicBus);
      disconnectOnEnded(osc, g);
      osc.start(t);
      osc.stop(t + 0.22);
    }

    if (s % 4 === 0) {
      const kOsc = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(125, t);
      kOsc.frequency.exponentialRampToValueAtTime(42, t + 0.10);
      kg.gain.setValueAtTime(0.0001, t);
      kg.gain.linearRampToValueAtTime(0.28, t + 0.003);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      kOsc.connect(kg);
      kg.connect(this.musicBus);
      disconnectOnEnded(kOsc, kg);
      kOsc.start(t);
      kOsc.stop(t + 0.13);
    }

    if (s % 2 === 1 && this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hf = this.ctx.createBiquadFilter();
      hf.type = 'highpass';
      hf.frequency.value = 5800;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.0001, t);
      hg.gain.linearRampToValueAtTime(0.04, t + 0.003);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      n.connect(hf);
      hf.connect(hg);
      hg.connect(this.musicBus);
      disconnectOnEnded(n, hf, hg);
      n.start(t);
      n.stop(t + 0.05);
    }

    if (s === 0) {
      trk.pad.forEach((pf) => {
        const pOsc = this.ctx.createOscillator();
        const pg = this.ctx.createGain();
        pOsc.type = 'sine';
        pOsc.frequency.setValueAtTime(pf * pitchMult, t);
        pg.gain.setValueAtTime(0.0001, t);
        pg.gain.linearRampToValueAtTime(0.045, t + 0.18);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
        pOsc.connect(pg);
        pg.connect(this.musicBus);
        disconnectOnEnded(pOsc, pg);
        pOsc.start(t);
        pOsc.stop(t + 1.55);
      });
    }
  }

  /**
   * Lookahead Web Audio scheduler (~110ms ahead on ctx.currentTime):
   * eliminates setInterval rhythmic drift and prevents suspended-context note bursts.
   */
  startMusic(courseIdx = 0, opts = {}) {
    this.musicCourseIdx = courseIdx;
    this.musicOpts = opts;
    this.stopMusic();
    if (!this.initialized || !this.ctx) {
      this.pendingMusicCourseIdx = courseIdx;
      return;
    }
    this.pendingMusicCourseIdx = null;
    this.musicPlaying = true;
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.04;

    const trk = TRACKS[courseIdx % TRACKS.length];
    const LOOKAHEAD_SEC = 0.11;

    if (opts.raceClockSync) {
      this._startRaceClockMusic(trk, LOOKAHEAD_SEC);
      return;
    }

    this.musicTimer = setInterval(() => {
      if (!this.musicPlaying || !this.ctx || this.ctx.state !== 'running') return;
      if (this.musicMuted || (state.gameState !== 'racing' && state.gameState !== 'countdown')) {
        this.nextNoteTime = this.ctx.currentTime + 0.04;
        return;
      }
      // Catch up cleanly if timer lagged after wake/unpause instead of bursting
      if (this.nextNoteTime < this.ctx.currentTime - 0.15) {
        this.nextNoteTime = this.ctx.currentTime + 0.02;
      }
      while (this.nextNoteTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
        this._scheduleMusicStep(trk, this.musicStep, this.nextNoteTime);
        this.nextNoteTime += trk.stepSec;
        this.musicStep++;
      }
    }, 30);
  }

  // Beat-locked music: step k plays at race time k * stepSec, mapped onto the audio clock through a
  // smoothed (audio time - race time) offset. Silent during the countdown; snaps back into phase
  // after a pause or restart. Gameplay never depends on audio, only the other way round.
  _startRaceClockMusic(trk, lookahead) {
    let offset = null;
    let step = 0;
    this.musicTimer = setInterval(() => {
      if (!this.musicPlaying || !this.ctx || this.ctx.state !== 'running') return;
      if (this.musicMuted || state.gameState !== 'racing') {
        offset = null;
        return;
      }
      const raceT = state.raceElapsed || 0;
      const instant = this.ctx.currentTime - raceT;
      if (offset === null || Math.abs(instant - offset) > 0.12) {
        offset = instant;
        step = Math.ceil((raceT + 0.02) / trk.stepSec);
      } else {
        offset += (instant - offset) * 0.08;
      }
      const now = this.ctx.currentTime;
      let when = offset + step * trk.stepSec;
      while (when < now + lookahead) {
        if (when >= now - 0.01) this._scheduleMusicStep(trk, step, Math.max(now, when));
        step++;
        when = offset + step * trk.stepSec;
      }
    }, 25);
  }

  stopMusic() {
    this.musicPlaying = false;
    this.pendingMusicCourseIdx = null;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  updateContinuous(speedRatio, isDrifting, isBoosting, isPlaying, pitchScale = 1.0) {
    if (!this._canPlayAudio()) return;
    const now = this.ctx.currentTime;
    if (!isPlaying || this.muted) {
      if (!this._continuousSilenced) {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this.jetNoiseGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this.screechGain.gain.setTargetAtTime(0.0001, now, 0.05);
        this._continuousSilenced = true;
      }
      return;
    }
    this._continuousSilenced = false;
    // Throttle continuous AudioParam updates to ~30Hz to avoid 60Hz param-queue churn
    if (now - this._lastContinuousAt < 0.03) return;
    this._lastContinuousAt = now;

    const safeRatio = Number.isFinite(speedRatio) ? speedRatio : 0;
    const clamped = Math.max(0, Math.min(1.65, safeRatio));
    const baseFreq = (56 + clamped * 112 + (isBoosting ? 32 : 0)) * (pitchScale || 1.0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.0, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(200 + clamped * 560 + (isBoosting ? 360 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.055 + clamped * 0.045, now, 0.06);

    this.jetFilter.frequency.setTargetAtTime(380 + clamped * 950 + (isBoosting ? 550 : 0), now, 0.06);
    this.jetNoiseGain.gain.setTargetAtTime(0.012 + clamped * 0.028 + (isBoosting ? 0.065 : 0), now, 0.06);

    const screechVol = isDrifting && clamped > 0.25 ? 0.065 : 0.0001;
    this.screechFilter.frequency.setTargetAtTime(1080 + Math.sin(now * 24) * 90, now, 0.03);
    this.screechGain.gain.setTargetAtTime(screechVol, now, 0.04);
  }

  playBoostBlast(isPad = false) {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = isPad ? [261.63, 392.0, 523.25] : [293.66, 440.0, 587.33];

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 0.97, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.01, now + 0.14);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(700, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + 0.1);
      filter.frequency.exponentialRampToValueAtTime(750, now + 0.45);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.085 / (idx * 0.25 + 1), now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.48);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxWarmFilter);
      disconnectOnEnded(osc, filter, gain);
      osc.start(now);
      osc.stop(now + 0.5);
    });

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.22);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.16, now + 0.004);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(subGain);
    subGain.connect(this.sfxWarmFilter);
    disconnectOnEnded(sub, subGain);
    sub.start(now);
    sub.stop(now + 0.28);
  }

  playImpact(strength = 1.0) {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1, Math.max(0.3, strength));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.16);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22 * vol, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.2);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 720;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.13 * vol, now + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    noise.connect(filt);
    filt.connect(ng);
    ng.connect(this.sfxWarmFilter);
    disconnectOnEnded(noise, filt, ng);
    noise.start(now);
    noise.stop(now + 0.15);
  }

  playTone(freq, duration = 0.2, type = 'triangle', vol = 0.11, delaySec = 0) {
    if (!this._canPlayAudio() || this.muted) return;
    const t0 = this.ctx.currentTime + Math.max(0, delaySec);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type === 'square' ? 'triangle' : type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol * 0.78, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playHeroicFanfare() {
    if (!this._canPlayAudio() || this.muted) return;
    const notes = [
      { f: 392.0, t: 0.0, d: 0.14 },
      { f: 392.0, t: 0.14, d: 0.14 },
      { f: 523.25, t: 0.28, d: 0.26 },
      { f: 659.25, t: 0.54, d: 0.18 },
      { f: 783.99, t: 0.72, d: 0.55 },
    ];
    notes.forEach((n) => this.playTone(n.f, n.d, 'triangle', 0.14, n.t));
  }

  playWarp() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    [
      { f0: 320, f1: 1180, type: 'sine', vol: 0.14 },
      { f0: 540, f1: 1760, type: 'triangle', vol: 0.08 },
    ].forEach(({ f0, f1, type, vol }) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.4, now + 0.34);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(g);
      g.connect(this.sfxWarmFilter);
      disconnectOnEnded(osc, g);
      osc.start(now);
      osc.stop(now + 0.38);
    });
  }

  playHop() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.10);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playDriftTier(tier) {
    if (!this._canPlayAudio() || this.muted) return;
    const freqs = [523.25, 698.46, 987.77];
    const f = freqs[Math.min(2, Math.max(0, tier - 1))];
    this.playTone(f, 0.14, 'sine', 0.13, 0);
    this.playTone(f * 1.25, 0.16, 'sine', 0.10, 0.055);
  }

  // Gift box pickup: a soft "thup" plus a quick sparkling rising arpeggio
  playItemPickup() {
    this.playTone(196, 0.09, 'sine', 0.13, 0);
    [1046.5, 1318.5, 1568, 2093].forEach((f, k) => {
      this.playTone(f, 0.11, 'triangle', 0.075, 0.03 + k * 0.042);
    });
    this.playTone(2637, 0.18, 'sine', 0.045, 0.2);
  }

  // Ice block shattering: bright falling chirps
  playIceShatter() {
    [2349, 1976, 1568, 1175].forEach((f, k) => {
      this.playTone(f + Math.random() * 60, 0.07, 'triangle', 0.07, k * 0.035);
    });
  }

  // Small "pop" for things appearing (mines landing, boxes respawning nearby)
  playPop() {
    this.playTone(523.25, 0.05, 'square', 0.05, 0);
    this.playTone(784, 0.07, 'triangle', 0.06, 0.03);
  }

  playItemTick() {
    this.playTone(680 + Math.random() * 140, 0.04, 'sine', 0.075, 0);
  }

  playItemLock() {
    this.playTone(587.33, 0.1, 'triangle', 0.12, 0);
    this.playTone(880, 0.22, 'sine', 0.14, 0.075);
  }

  playLaser() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.36);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playFreeze() {
    if (!this._canPlayAudio() || this.muted) return;
    [880, 1174.66, 1396.91, 1760].forEach((f, idx) => {
      this.playTone(f, 0.2, 'sine', 0.09, idx * 0.045);
    });
  }

  playShockwave() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.45);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.5);
    this.playBoostBlast(false);
  }

  playFall() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.68);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.74);
  }

  playRescue() {
    if (!this._canPlayAudio() || this.muted) return;
    [329.63, 440.0, 554.37, 659.25].forEach((f, idx) => {
      this.playTone(f, 0.22, 'sine', 0.11, idx * 0.075);
    });
  }

  playRiftFlip() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.45);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.9);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.15, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.98);
  }

  playMagnet() {
    if (!this._canPlayAudio() || this.muted) return;
    [330, 495, 660, 880].forEach((f, i) => {
      this.playTone(f, 0.24, 'sine', 0.10, i * 0.065);
    });
  }

  playMeteor() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.48);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.54);
  }

  playSuperOverdrive() {
    if (!this._canPlayAudio() || this.muted) return;
    [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.playTone(f, 0.34, 'triangle', 0.14, i * 0.048);
    });
    this.playShockwave();
  }

  playLaserStrike() {
    if (!this._canPlayAudio() || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.32);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.13, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(g);
    g.connect(this.sfxWarmFilter);
    disconnectOnEnded(osc, g);
    osc.start(now);
    osc.stop(now + 0.36);
  }
}

export const sound = new ComicSoundEngine();
