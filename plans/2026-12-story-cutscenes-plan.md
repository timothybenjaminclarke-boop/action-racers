# Story mode and cutscenes: plan

Written 2026-12-08. Proposal only; nothing here is built yet.

## The idea in one line

Action Racers already looks like a comic book: tracks are "Issues", and there are speech bubbles and halftone art. So the story should be told as a comic series:
- Each **league** is a story arc.
- Each **track** is an issue.
- **Cutscenes** are either short camera shots in the 3D world or comic-panel pages.

Everything is skippable, like Mario Kart.

## Rules for every cutscene

- **Always skippable.** Press any key, click, or press a gamepad button to skip. A "Hold to skip" ring stops an accidental tap from skipping a scene the first time.
- **Full the first time, short after that.** The first time you see a scene it plays in full. After that it plays a 2–3 second version, or nothing, depending on a setting.
- **One setting:** Story scenes = On / First time only / Off. Off still keeps the race countdown.
- **Never in online races.** Players watch at different speeds, so a "ready" sync would be needed. Skip it for now.
- **Short.** Track intros take 6–8 s, car reveals 5–7 s, story pages are about 3 panels.

## The three kinds of scene

### 1. Track flyover (before a race)

**What it is:** the camera sweeps along the course, a title card slams in, then it lands behind your car for the countdown.

- The title card shows "ISSUE #07 · MIDNIGHT CARNIVAL" and the track's signature mechanic, for example "HIT PADS ON THE BEAT".
- The camera follows the track spline we already have, so every track gets a flyover with no hand animation.
- Each track gets 2–3 hand-picked "money shots" of its signature feature: the drawbridge, the black hole, the monorail, the canyon dive.
- **Cost:** small. The engine is a camera path plus captions; I already used a camera override like this for testing.

### 2. New car reveal (when a car unlocks)

**What it is:** a spotlight in the garage showroom. The car rolls in, spins on a turntable, and its name and class slam onto the screen in comic lettering.

- **Super-Powered cars** get a longer reveal that shows off their Q power: Spark Runner's nitro tank glows, Lantern Prism jumps.
- **New league:** the three basic cars arrive together in one lineup shot, so it doesn't turn into three separate scenes.
- **Hyperion Prime** gets the big finale reveal.
- **Cost:** small to medium. It reuses the garage showroom and the car models.

### 3. Story pages (between cups)

**What it is:** comic-book pages, 3 panels each.
- **Artwork:** each panel is a 2D-styled frame with a 3D render of the cars or track.
- **Text:** speech bubbles and captions in HTML/CSS.
- **Animation:** the panels slide and pop in.

**When they play:**
- **Prologue:** after the intro track. Introduces you and the Grand Prix.
- **League openers:** one before each cup. Introduces that arc's rival.
- **Cup wrap-ups:** one after winning each cup. The rival reacts, and the next league is teased.
- **Finale:** after all cups plus Hyperion.

**Cost:** medium. Most of the work is the writing and the panel layouts. The tech is light.

## A starter story (all original, easy to change)

- **Premise:** the Multiverse Grand Prix, where racers from four worlds compete for the Infinity Trophy. You're a rookie in a Krypton Comet.
- **The rivals:** each league has a rival who races the car type you're weakest against.

| League | Rival |
|---|---|
| Justice | "Brick" Bastion, a Bruiser and bully of the city circuit |
| Titan | Nyx Vale, a Drifter who never touches the brakes |
| Cosmic | Professor Quanta, a Super-Powered racer with gadget tricks |
| Infinity | the Void Racer, a mysterious figure in a Hyperion-like car |

- **In races:** the rival is a named AI car with a little more skill and a name tag in the HUD. Beat them at the cup to win the story beat.
- **Finale:** the Void Racer is revealed as the champion who first built Hyperion. Win, and the trophy is yours.

## How it fits the code

| Piece | Where it goes |
|---|---|
| Cutscene engine | New `src/story/cutscene.js`: a list of timed steps (camera path, caption, sound cue, panel). It runs in a new `gameState = 'cutscene'` and listens for skip input. |
| Track flyovers | New `src/story/flyover.js`: builds a camera path from the track's frames, plus optional `course.flyoverShots`. |
| Car reveals | New `src/story/reveal.js`: reuses `positionGarageShowroom()` and the car meshes. It's triggered by the unlock messages that are already shown. |
| Story pages | `src/story/pages.js` plus a little CSS. The script text lives in `src/data/story.js`, so the words can change without touching code. |
| Remembering what you've seen | `progress.seenScenes` in the existing save, plus the Story setting. |
| Rival AI | A `rival: true` flag on one AI racer per GP: a small skill boost and a HUD name tag. |

## Build order (each step is shippable on its own)

1. **Cutscene engine, skip and track flyovers.** Biggest payoff: every race start feels like an event.
2. **Car reveals** for the Super cars, new leagues and Hyperion.
3. **Story pages and rivals.** Prologue first, then the four arcs.
4. **Polish:** letterbox bars, music stingers, a "previously on…" recap when you resume a cup.

## Decisions for Tim

- The tone of the story: light and funny (Saturday-morning cartoon) or more epic?
- Whether the rivals should be named characters who show up in races, or exist only in the comic pages.
- Whether flyovers play before every Grand Prix race or only the first time you see a track. Mario Kart plays them every time and lets you skip.
