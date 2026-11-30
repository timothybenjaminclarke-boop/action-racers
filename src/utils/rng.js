/**
 * Deterministic Park-Miller LCG PRNG shared across all decor & procedural builders.
 * Replaces 6 duplicated inline implementations from the legacy monolith.
 */
export function makeSeededRand(seedInit) {
  let seed = (Math.floor(Math.abs(seedInit)) % 2147483646) + 1;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}
