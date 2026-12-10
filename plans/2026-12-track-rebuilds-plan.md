# Action Racers: four track rebuilds

Written 2026-12-08. Proposals only; nothing here is built yet.

## Why

On four tracks the mechanic is a hazard placed on top of an ordinary loop (beams, geysers, strikes), so they all drive the same way. Speed Force stays as it is.

| Rebuild | Replaces | Cup slot |
|---|---|---|
| Crossfire Foundry | Apokolips Forge | Titan, race 4 |
| Maelstrom | Galactic Warpway | Cosmic, race 1 |
| Dreadnought Run | Star-Fleet Clash | Infinity, race 4 |
| Metropolis Rooftops | Metropolis Midnight | Justice, race 1 |

**Rule for every rebuild:** the new mechanics are things on the track (moving pieces, special road surfaces, jumps, rails), not new HUD meters. Each one should make you take a different line, brake or speed up somewhere new, or pick between two routes.

---

## 1. Crossfire Foundry (replaces Apokolips Forge)

**Shape:** A braided figure-8. The track crosses itself three times. At each crossing one direction jumps over on a ramp while the other runs underneath in a trench. You see rivals below you mid-air.

**Track features:**
- **Crossover jumps.** Steering in the air is limited, so you have to line up straight before the ramp.
- **Crusher pistons** on two of the three landing zones. They cover half the road on a visible cycle, with a glow before they slam. A hit is a spin-out, never a crash-out.
- **Conveyor floors** in the foundry hall push cars sideways. You either fight them or ride them to set up the next corner.
- **Slag strips** on the outside of tight corners have low grip and punish running wide.

**Skin:** A forge at night with molten rivers under every jump, spark bursts on landing, drifting ash and a hammering soundscape timed to the pistons.

**Drives differently because:** you plan the landing before you take off, pick a piston lane, and keep a tight line in corners.

**Removed:** lava geysers. New label: `⚙ CROSSFIRE JUMPS`.

---

## 2. Maelstrom (replaces Galactic Warpway)

**Shape:** A normal start with fast sweepers. Then the track spirals about three banked turns down a cosmic whirlpool, dropping roughly 60 m. At the bottom it slingshots into a steep climb up the funnel wall, then over a crest with big airtime back onto the rim and home.

**Track features:**
- **Funnel banking.** The bank gets steeper and the radius tighter as you go down. The high outer line is faster but longer, and the inner line is shorter but low-grip.
- **Vortex pull.** A sideways pull toward the centre grows as you descend. Hold an outward line, or drift with it and risk the drain lip, a slow strip on the inside.
- **The climb uses real physics.** Gravity bleeds your speed. Bring speed out of the spiral or save a boost for the wall. A car that stalls rolls back to a safe point.
- **Boost pads only on the outer line** at the bottom, which rewards the brave line.
- **A crest at the top** hides the landing for a beat, then shows the whole galaxy.

**Skin:** Debris rings orbit downward alongside you. The sky slowly rotates during the descent, and colours shift from purple to white-hot at the bottom. Engine sound drops in pitch going down and rises on the climb.

**Drives differently because:** you constantly counter-steer the pull, choose between the high and low lines, and manage your speed for the climb.

**Removed:** gravity portals and the inverted segment. New label: `🌀 MAELSTROM`.

**Tooling:** The spiral turns stack on top of each other, so the layout checker must measure 3D clearance (at least ~12 m vertically between turns) instead of only flat distance. The climb goes past the 12% grade rule (up to ~18%) on purpose. The AI needs a throttle and boost rule for it.

---

## 3. Dreadnought Run (replaces Star-Fleet Clash)

**Shape:** The start stays exactly as it is now: the same grid, start straight and first sector, up to about 15% of the lap. After that the track dives into a capital ship, through its corridors and engine bay, and leaves by an escape jump before the final straight.

**Track features:**
- **Blast doors.** There are two of them, each at a fork. The inner lane is shorter, but its door opens and shuts on a cycle, with countdown lights above it. Hitting a shut door bounces you to a stop. The outer lane is always open but longer.
- **Closing trench walls.** Wall panels slide in and narrow the road to about 1.5 car widths for a few seconds. Nobody can pass side by side, so timing an overtake matters.
- **Zero-G engine bay.** The artificial gravity is off, so grip is low and drifts run long. Small steering inputs only.
- **Turret sweeps** (the existing `battleSweeps`) with clear, readable safe lanes.
- **The escape jump** leaves through a breaking hull section.

**Skin:** Red-alert corridors, hull-breach sparks, a hangar of parked fighters, and the fleet battle visible through the windows. **The ship takes more damage every lap:** lap 2 adds sparks and smoke, and on lap 3 hull plates are missing and the lights flicker.

**Drives differently because:** you read timers, choose between a risky and a safe lane, and commit to single-file sections.

**Kept:** orbital strikes on the outside sections.

---

## 4. Metropolis Rooftops (reworks Metropolis Midnight)

This is the first race of the first cup, so the street route stays easy and the rooftop route is optional.

**Shape:** The current street loop, plus a fork up a parking-garage spiral onto the rooftops. The rooftop route jumps across building gaps, then drops down a skyscraper face back to the street.

**Track features:**
- **Grind cables** between two towers. Your car locks onto the cable, and it wobbles if you steer hard; you can see the wobble on the car. Steer gently to stay on. Fall off and you land on the street route.
- **Rooftop gap jumps** with crest airtime (the existing `allowCrestAirtime`).
- **Billboards you smash through** as a shortcut, with a short slowdown on impact.
- **Solar beams** move to the rooftops only.

**Skin:** It stays midnight, with neon billboards, sweeping searchlights, water towers, a helicopter circling the rooftop section, and glass shattering at the billboards.

**Drives differently because:** you choose between the risky roof and the safe street, steer gently on the cables, and line up for the gaps.

---

## Shared systems (build once, reuse)

| System | Used by |
|---|---|
| Timed obstacles with a visible warning (pistons, doors, walls) | Foundry, Dreadnought |
| Surface zones (conveyor, slag, low-grip, zero-G) | Foundry, Maelstrom, Dreadnought |
| Allowed crossings and 3D clearance in the layout checker | Foundry, Maelstrom |
| Sideways pull zone | Maelstrom |
| Rail grind | Rooftops |
| Track art that changes by lap | Dreadnought (later, others) |

- **Online:** every timed obstacle runs off the race clock, never a random number, so the host and guests always see the same door state.
- **AI:** it needs to know about obstacle timing (take the outer lane when a door is about to shut), jumps, the climb and rails. The AI should sometimes take the rooftop route and the cables, and sometimes fall off.

## Build order

1. **Maelstrom.** It's the spiral Tim asked for and the biggest visual change, and it forces the 3D checker work.
2. **Crossfire Foundry.** It reuses the 3D checker, and it adds timed obstacles and surfaces.
3. **Dreadnought Run.** It reuses timed obstacles and surfaces, and it adds lap damage.
4. **Metropolis Rooftops.** Rail grind is the only new system.

One track per pull request, with the same loop as before.

## Testing for each track

- **Layout check script:** tightest radius at least ~40 m. Clearance at least ~80 m flat, or at least ~12 m vertical at the declared crossings and spiral turns.
- **Headless AI sim:** 150–300 s with 6 racers. Count falls, stalls on the Maelstrom climb, door crashes and stuck cars.
- **Tests:** update the ones that read removed fields (`lavaGeysers`, gravity portals, and so on) and the feature track-fraction values.
- **Checks:** the flyover still works on each track, the minimap can draw the stacked spiral, and a 2-player online race shows the same door and piston timing for both players.

## Open questions

- Keep the old track names in the cup screens, or use the new ones?
- Should Maelstrom keep one gravity portal as a nod to Galactic Warpway?
