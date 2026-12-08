# Action Racers: elevation, car classes and track makeover plan

Written 2026-12-08. Proposals only; nothing here is built yet.

## 1. Height and drops

**Why:** Half the tracks are almost flat. Measured as the height difference between each track's highest and lowest points:

| Track | Height range |
|---|---|
| Midnight Carnival | 3 m |
| Monorail Junction | 8 m |
| Clocktower Harbour | 10 m |
| Updraft Canyon | 16 m |
| Storm Coast | 16 m |
| Metropolis Midnight | 19 m |

Drops add speed, a stomach-lurch and clear "moments" on a lap.

**Rules:**
- Grades stay under about 12% so the AI and the camera cope.
- Every big drop has a crest beforehand that hides the landing for a beat, then shows the view.
- Each drop ends in a gentle run-out, never a corner.
- The existing tools still apply: the layout check script and the AI sim must pass.

| Track | Elevation idea |
|---|---|
| Updraft Canyon | Canyon-rim start, then a 35 m switchback descent to the river bed. The updrafts then lift you back up the far wall. |
| Storm Coast | A cliff-top road with a long sweeping drop to the beach and the puddles. A climb back up through the lighthouse hairpin. |
| Midnight Carnival | A roller-coaster section: two camel-back humps on the beat. Land on the beat for a bonus. |
| Clocktower Harbour | A climb up to the drawbridge so the gap feels high. Then a drop down the quay ramp into the old-town streets. |
| Monorail Junction | Dive under the monorail beam in a dip, then climb a viaduct alongside the train. |
| Metropolis Midnight | A rooftop section: up a parking-garage spiral, then a drop down a ramp between skyscrapers. |

**Build order:** Canyon, then Storm Coast, then Carnival. Those three gain the most. One track per pass, with the same test loop as before.

## 2. Car classes: what's confusing and what to change

**Problems:**
- **The tabs measure progress, not driving style.** STARTER / PRO / LEGEND / COSMIC / SUPER only say how far into unlocking you are. They don't tell a player how a car drives.
- **Roles are jargon:** "F1 Apex Drifter", "Hover Nitro Tech", "Singularity Drift Ace".
- **Stats don't follow the tiers.** Central Streak, a Starter, out-handles most Pro cars. Several late cars are 6/6/6/6, so there's no trade-off to choose between.

**Proposal:**
1. **Four driving classes, the same in every tier:**

   | Class | Icon | How it drives |
   |---|---|---|
   | All-Rounder | ⚖ | Easy to drive |
   | Speedster | ⚡ | Fastest on straights, wide in corners |
   | Drifter | 🌀 | Best grip and drift, slower top speed |
   | Bruiser | 🛡 | Heavy; shrugs off hits, slow to start |

   Each card shows the class and that one-line plain description.
2. **Unlock level becomes stars (★ to ★★★★) on the card,** not tabs. The garage tabs filter by class instead.
3. **Fixed stat budget per star level,** for example ★ = 12 pips and ★★★★ = 20. Every car keeps a real weakness, and 6/6/6/6 is reserved for Hyperion Prime only.
4. **Specials get a short verb tag:** "Q: Refill nitro" and "Q: Jump", instead of a name.

Each tier's three cars become All-Rounder, Speedster and Drifter. The fourth slot, Bruiser, goes to the heavy ones: Gotham Wedge, Omega War-Rig and Titan Vanguard.

## 3. All 16 tracks: making each one a unique experience

Each line gives **look**, then **moment** (the thing people remember), then **polish** (small finishing touches).

| # | Track | Look | Moment | Polish |
|---|---|---|---|---|
| 1 | Metropolis Midnight | Wet neon street reflections, steam vents | Rooftop ramp drop through searchlights | Solar beams sweep with lens flares; skyline billboards animate |
| 2 | Fortress of Solitude | Crystal ice spires with refraction shimmer | Half-pipe through a glowing crystal cathedral | Breath-frost on the camera; snow kicked up by tyres |
| 3 | Monorail Junction | Retro-future pastel city | Racing the train side by side on the viaduct | Station announcement sound; train headlight sweep |
| 4 | Sky-Spire | Above the clouds at sunset | Corkscrew down the outside of the tower | Visible wind ribbons for the crosswinds; birds |
| 5 | Galactic Warpway | Nebula colour bands | Portal exit spits you out over a planet | Star-streak FOV kick through portals |
| 6 | Gotham Loop | Gothic rain, gargoyles | Bat-grapple swing across a gap at night | Lightning flashes silhouette the skyline |
| 7 | Midnight Carnival | Fairground lights to the beat | Roller-coaster humps (see section 1) | Ferris wheel and lights pulse with the music |
| 8 | Updraft Canyon | Red-rock strata, a river | Switchback descent, then an updraft climb | Dust devils mark where the updrafts are |
| 9 | Apokolips Forge | Molten industry, ember rain | Driving under a pouring lava foundry | Heat-shimmer shader; geysers glow before erupting |
| 10 | Speed Force Ring | Lightning-yellow energy | The "flow" builds into a visual time-slip | Afterimage trail of your car at max flow |
| 11 | Storm Coast | Rolling storm, lighthouse | Cliff drop to the beach (see section 1) | Waves crash on the rocks; lighthouse beam sweeps |
| 12 | Clocktower Harbour | Brass and cobbles, golden hour | Jumping the rising drawbridge | Clock chimes on lap 3; gulls; boat traffic |
| 13 | Event Horizon | New black hole (done in this change) | Slingshot spiral around the singularity | Time-dilation slow-mo with a colour shift; light bending near the core |
| 14 | Asteroid Slalom | Rock field with sunlit rims | Threading two rocks that tumble past | Dust puffs on near-misses; small rocks orbit big ones |
| 15 | Wormhole Corkscrew | Rib tunnel with plasma walls | Barrel twist with the world flipping outside | Replace the flat purple tube shells with swirling tunnel walls; exit flash |
| 16 | Star-Fleet Clash | Capital ships trading fire | A turbolaser strike lands just behind you | Fighters strafe in formation; shield bubbles glow on hits |

**Suggested order:**
1. Wormhole (it shares the black-hole work)
2. The three flat tracks that gain elevation
3. Gotham, Apokolips and Speed Force: big visual payoff for little code
4. The rest

The two leftover replacements are still queued: Ink & Panels and Pinball Boardwalk.
