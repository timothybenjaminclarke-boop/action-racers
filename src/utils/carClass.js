// Car types inside each league. Leagues (one per Grand Prix) step up in power; every league has one
// car of each type. Unlock level shows as stars (league number).
export const DRIVE_CLASSES = {
  allround: { icon: '⚖', label: 'ALL-ROUNDER', desc: 'Easy to drive, no weak spots' },
  heavy: { icon: '🛡', label: 'BRUISER', desc: 'Heavy: shrugs off bumps, slow off the line' },
  drift: { icon: '🌀', label: 'DRIFTER', desc: 'Best grip and drift, lower top speed' },
  super: { icon: '✦', label: 'SUPER-POWERED', desc: 'A touch stronger, plus a Q special power' },
};
// Garage column order inside each league
export const LEAGUE_SLOTS = ['allround', 'heavy', 'drift', 'super'];

export const ABILITY_VERBS = {
  nitro_refill: 'Refill nitro',
  boost_hop: 'Jump',
  auto_item: 'Grab a free item',
  laser_eye: 'Stun rivals ahead',
  hyper_phase: 'Shielded surge',
};

// Pip ranges cover the whole roster, so the bars on each card match how the car really drives
const RANGES = {
  spd: ['topSpeedMult', 0.85, 1.5],
  acc: ['accelMult', 0.7, 1.7],
  hnd: ['steerMult', 0.75, 1.7],
  drf: ['driftChargeMult', 0.75, 1.85],
};

export function pipsFromStats(stats = {}) {
  const out = {};
  for (const [key, [field, lo, hi]] of Object.entries(RANGES)) {
    const v = Number.isFinite(stats[field]) ? stats[field] : 1;
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    out[key] = Math.max(1, Math.min(6, Math.round(1 + t * 5)));
  }
  return out;
}

export function starsForTier(tier) {
  return Math.max(1, Math.min(5, (tier | 0) + 1));
}
