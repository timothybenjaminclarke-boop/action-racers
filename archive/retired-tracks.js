// =====================================================================================
// RETIRED TRACKS ARCHIVE (Action Racers)
// -------------------------------------------------------------------------------------
// These course definitions were retired in favour of new tracks. They are kept here
// verbatim so nothing is lost. This file is NOT imported or bundled.
//
// To bring one back: paste its object into the COURSES array in src/data/courses.js and add
// its index to a Grand Prix in GRAND_PRIXS. All of their gameplay/scenery code (themes,
// decor, courseFeatures, physics hooks) is still in src/, driven by these data fields.
//
// Original slots:  #03 phantom (Titan Cup)   #07 atlantis (Justice Cup)   #08 themyscira (Titan Cup)
//                  #11 oa (Cosmic Cup)       #12 watchtower (Cosmic Cup)  #13 blackhole (Infinity Cup)
//                  #15 wormhole (Infinity Cup)   #05 space / Galactic Warpway (Cosmic Cup, 2026-12: replaced by Maelstrom)
//                  #09 apokolips / Apokolips Forge (Titan Cup, 2026-12: replaced by Crossfire Foundry)
//                  #16 starbattle / Star-Fleet Clash (Infinity Cup, 2026-12: replaced by Dreadnought Run)
// Why retired (see play-test notes): watchtower had a glide-pad respawn loop (73 AI falls in
// 150s); oa's slalom gates / hard-light zones were decoration only; wormhole & blackhole were
// generic space tracks; atlantis, themyscira & phantom were replaced by request.
// =====================================================================================
/* eslint-disable */
import * as THREE from 'three';
import { makeVerticalLoopPoints } from '../src/data/courses.js';

export const RETIRED_COURSES = [
  {
    id: 'phantom',
    issueNum: 3,
    coverTitle: 'PHANTOM NEXUS',
    coverSub: 'VOID PITS & RIFT FLIP',
    bannerTitle: 'PHANTOM ZONE NEXUS GP',
    mapTitle: 'PHANTOM NEXUS',
    theme: 'phantom',
    mechanicLabel: '◈ VOID PITS',
    mechanicHint: 'DODGE PITS • LAP 2 REVERSES',
    width: 28,
    samples: 620,
    fogColor: 0x0b041c,
    fogDensity: 0.00095,
    abyssColor: 0x090218,
    hasRiftFlip: true, // Lap 2 reverses the ENTIRE track direction through the Dimensional Rift!
    // Sleek open Dimensional Void Pits framed by crystalline energy curbs (always plenty of lane room beside them!)
    voidPits: [
      { u: 0.11, lat: -5.8, halfU: 0.0075, halfW: 4.2 },
      { u: 0.33, lat:  5.8, halfU: 0.0075, halfW: 4.2 },
      { u: 0.63, lat: -5.6, halfU: 0.0075, halfW: 4.2 },
      { u: 0.71, lat:  5.6, halfU: 0.0075, halfW: 4.2 },
      { u: 0.91, lat:  0.0, halfU: 0.0070, halfW: 4.4 }
    ],
    // Portal-Linked Skinny Shortcut Track: Drive into either glowing Portal Gate to warp cleanly onto/off the shortcut!
    shortcut: {
      entryU: 0.456,
      exitU: 0.582,
      portalLat: 7.5,
      offset: 34
    },
    // Two dramatic multi-elevation cosmic splits!
    splits: [
      { start: 0.17, end: 0.28, maxGap: 5.8, extraOut: 12.2, leftElev: 4.2, rightElev: -3.2 },
      { start: 0.76, end: 0.87, maxGap: 5.6, extraOut: 12.0, leftElev: -2.8, rightElev: 3.8 }
    ],
    openDropZones: [
      { start: 0.16, end: 0.29 }, // Split 1 open void
      { start: 0.44, end: 0.60 }, // Hairpin open edge for flush side-mounted shortcut!
      { start: 0.75, end: 0.88 }  // Split 2 high void rails
    ],
    // 3-Tier Stacked 3D Overpass Figure-8 Circuit (29m, 35m, 49m vertical clearances!)
    controlPoints: [
      new THREE.Vector3(0,    22,  150),  // 0: Dimensional Rift Start Gate (mid-tier y=22)
      new THREE.Vector3(0,    22,  -70),  // 1: Rift Straight North
      new THREE.Vector3(55,   26, -230),  // 2: Sweeping Cosmic Curve Entry
      new THREE.Vector3(200,  36, -340),  // 3: Climbing toward Split 1
      new THREE.Vector3(375,  50, -305),  // 4: SPLIT 1 (Twin Multi-Height Bridges!)
      new THREE.Vector3(470,  58, -160),  // 5: High Overpass Approach
      new THREE.Vector3(365,  58,  -20),  // 6: OVERPASS #2 UPPER DECK (y=58 above y=8!)
      new THREE.Vector3(195,  56,   40),  // 7: Flying high over central Nexus!
      new THREE.Vector3(45,   56,  135),  // 8: OVERPASS #1 SKYBRIDGE above Start Straight!
      new THREE.Vector3(-135, 36,  165),  // 9: SHORTCUT ENTRY (u~0.47)!
      new THREE.Vector3(-275, 16,   65),  // 10: Wide outer cliff hairpin around chasm!
      new THREE.Vector3(-225, -4,  -95),  // 11: SHORTCUT EXIT (u~0.57) plunging into Trench!
      new THREE.Vector3(-95, -14, -155),  // 12: PHANTOM TRENCH UNDERPASS (y=-14 under y=23!)
      new THREE.Vector3(125, -10,  -95),  // 13: Rising beneath Overpass #2!
      new THREE.Vector3(310,  12,   40),  // 14: Passing cleanly UNDER Overpass #2!
      new THREE.Vector3(415,  24,  210),  // 15: SPLIT 2 (Twin Void Rails!)
      new THREE.Vector3(295,  38,  375),  // 16: High Phantom Rim Sweeper
      new THREE.Vector3(105,  34,  380),  // 17: Sweeping Descent
      new THREE.Vector3(-25,  24,  275)   // 18: Final Chicane into Dimensional Rift Gate!
    ],
    boostPads: [
      { u: 0.04,  lat: 0 },
      { u: 0.13,  lat: 4.0 },
      { u: 0.215, lat: -13.5 }, // Split 1 upper deck boost!
      { u: 0.240, lat: 13.5 },  // Split 1 lower deck boost!
      { u: 0.34,  lat: 0 },     // High Overpass boost!
      { u: 0.42,  lat: 5.5 },   // Leading cleanly toward Right-Side Shortcut!
      { u: 0.655, lat: 0 },     // Phantom Trench Underpass boost!
      { u: 0.72,  lat: 4.5 },
      { u: 0.81,  lat: -13.5 }, // Split 2 left boost!
      { u: 0.83,  lat: 13.5 },  // Split 2 right boost!
      { u: 0.94,  lat: 0 }
    ],
    itemRows: [0.08, 0.22, 0.36, 0.50, 0.65, 0.80, 0.92]
  },
  {
    id: 'atlantis',
    issueNum: 7,
    coverTitle: 'ATLANTIS HYDRO-TUBE',
    coverSub: 'RIPTIDE CURRENTS',
    bannerTitle: 'ATLANTIS HYDRO-TUBE GP',
    mapTitle: 'ATLANTIS',
    theme: 'atlantis',
    mechanicLabel: '🌊 RIPTIDE',
    mechanicHint: 'SURF THE WATER CURRENTS',
    width: 28,
    samples: 600,
    fogColor: 0x03223b,
    fogDensity: 0.00095,
    abyssColor: 0x021426,
    hydroTunnels: [
      { start: 0.10, end: 0.34, riptideDir: 1, strength: 3.6 },
      { start: 0.58, end: 0.78, riptideDir: -1, strength: 3.8 }
    ],
    waterCurrents: [
      { u: 0.14, lat: 0 },
      { u: 0.21, lat: -5.5 },
      { u: 0.28, lat: 5.5 },
      { u: 0.62, lat: -4.5 },
      { u: 0.69, lat: 4.5 },
      { u: 0.74, lat: 0 }
    ],
    splits: [
      { start: 0.41, end: 0.53, maxGap: 5.4, extraOut: 11.5, leftElev: 2.5, rightElev: -2.0 }
    ],
    openDropZones: [
      { start: 0.40, end: 0.54 }
    ],
    controlPoints: [
      new THREE.Vector3(0, 20, 120),
      new THREE.Vector3(0, 20, -70),
      new THREE.Vector3(45, 10, -240),
      new THREE.Vector3(160, -8, -360),
      new THREE.Vector3(330, -16, -365),
      new THREE.Vector3(470, -14, -245),
      new THREE.Vector3(495, -8, -70),
      new THREE.Vector3(355, -4, 20),
      new THREE.Vector3(455, 6, 175),
      new THREE.Vector3(395, 18, 325),
      new THREE.Vector3(240, 24, 405),
      new THREE.Vector3(65, 14, 420),
      new THREE.Vector3(-115, 0, 385),
      new THREE.Vector3(-245, -10, 285),
      new THREE.Vector3(-265, -4, 145),
      new THREE.Vector3(-170, 10, 105),
      new THREE.Vector3(-150, 18, 235),
      new THREE.Vector3(-65, 20, 275),
      new THREE.Vector3(-8, 20, 225)
    ],
    boostPads: [
      { u: 0.05, lat: 0 },
      { u: 0.37, lat: 0 },
      { u: 0.46, lat: -13.2 },
      { u: 0.48, lat: 13.2 },
      { u: 0.84, lat: 0 },
      { u: 0.94, lat: 0 }
    ],
    itemRows: [0.08, 0.25, 0.47, 0.65, 0.81, 0.92]
  },
  {
    id: 'themyscira',
    issueNum: 8,
    coverTitle: 'THEMYSCIRA SKY-ARENA',
    coverSub: 'UPPER SHORTCUTS',
    bannerTitle: 'THEMYSCIRA SKY-ARENA GP',
    mapTitle: 'THEMYSCIRA',
    theme: 'themyscira',
    mechanicLabel: '🏛 UPPER RAMPS',
    mechanicHint: 'TAKE GOLD RAMPS TO CUT AHEAD',
    width: 28,
    samples: 600,
    allowCrestAirtime: false,
    fogColor: 0x164478,
    fogDensity: 0.00062,
    abyssColor: 0x0b2c54,
    // 3 Seamless Twisting Elevated Shorter Upper Roads (flush entry & exit ramps aligned directly with main track!)
    jumpDecks: [
      { entryU: 0.088, exitU: 0.235, elev: 11.5, width: 15.5, twistAmp: 19, twistSign:  1 },
      { entryU: 0.415, exitU: 0.545, elev: 11.5, width: 15.5, twistAmp: 18, twistSign: -1 },
      { entryU: 0.760, exitU: 0.895, elev: 11.5, width: 15.5, twistAmp: 19, twistSign:  1 }
    ],
    splits: [
      { start: 0.285, end: 0.365, maxGap: 5.6, extraOut: 12.0, leftElev: 4.5, rightElev: -3.5 },
      { start: 0.610, end: 0.705, maxGap: 5.6, extraOut: 12.0, leftElev: -3.0, rightElev: 4.5 }
    ],
    openDropZones: [
      { start: 0.28, end: 0.37 },
      { start: 0.60, end: 0.71 }
    ],
    controlPoints: [
      new THREE.Vector3(0, 42, 130),
      new THREE.Vector3(0, 42, -75),
      new THREE.Vector3(50, 48, -255),
      new THREE.Vector3(200, 54, -370),
      new THREE.Vector3(385, 48, -350),
      new THREE.Vector3(510, 32, -210),
      new THREE.Vector3(520, 24, -20),
      new THREE.Vector3(385, 28, 100),
      new THREE.Vector3(480, 40, 265),
      new THREE.Vector3(365, 50, 415),
      new THREE.Vector3(180, 42, 465),
      new THREE.Vector3(-20, 30, 445),
      new THREE.Vector3(-195, 34, 380),
      new THREE.Vector3(-280, 44, 265),
      new THREE.Vector3(-175, 46, 215),
      new THREE.Vector3(-50, 42, 215)
    ],
    // Lower tracks beneath EACH of the 3 jumps have a thrilling series of 3 consecutive speed-up boost pads!
    boostPads: [
      { u: 0.040, lat: 0 },
      // Lower Track Speed-Up Chain #1 (under Jump Deck #1)
      { u: 0.128, lat: 0 },
      { u: 0.168, lat: -3.2 },
      { u: 0.208, lat: 3.2 },
      // Mid Split #1
      { u: 0.322, lat: -13.5 },
      { u: 0.328, lat: 13.5 },
      // Lower Track Speed-Up Chain #2 (under Jump Deck #2)
      { u: 0.455, lat: 0 },
      { u: 0.490, lat: 3.2 },
      { u: 0.525, lat: -3.2 },
      // Mid Split #2
      { u: 0.655, lat: -13.5 },
      { u: 0.662, lat: 13.5 },
      // Lower Track Speed-Up Chain #3 (under Jump Deck #3)
      { u: 0.800, lat: 0 },
      { u: 0.838, lat: -3.2 },
      { u: 0.875, lat: 3.2 },
      { u: 0.950, lat: 0 }
    ],
    itemRows: [0.06, 0.26, 0.39, 0.58, 0.73, 0.93]
  },
  {
    id: 'oa',
    issueNum: 11,
    coverTitle: 'OA LANTERN CITADEL',
    coverSub: '20-TURN SLALOM',
    bannerTitle: 'OA CITADEL GP',
    mapTitle: 'OA CITADEL',
    theme: 'oa',
    mechanicLabel: '⛷ 20-TURN SLALOM',
    mechanicHint: 'DRIFT THE 20 SHARP TURNS',
    slalomGates: true,
    width: 28,
    samples: 760,
    allowCrestAirtime: false,
    fogColor: 0x031a0f,
    fogDensity: 0.00072,
    abyssColor: 0x010d07,
    hardLightZones: [
      { start: 0.14, end: 0.34 },
      { start: 0.55, end: 0.78 }
    ],
    splits: [],
    openDropZones: [],
    // 20-Turn Crisp Alternating Ski-Slalom Circuit (10 Northbound + 10 Southbound turns with 180m+ leg separation!)
    controlPoints: (() => {
      const pts = [
        new THREE.Vector3(0, 62, 170), // Start Straight
        new THREE.Vector3(0, 62,  65)
      ];
      // Outward Northbound Slalom: 10 sharp alternating left/right ski turns descending gently (y=60 -> y=30)
      for (let k = 0; k < 10; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        const z = -15 - k * 76;
        const y = 60 - k * 3.0;
        pts.push(new THREE.Vector3(side * 48, y, z));
      }
      // Wide North U-Turn Sweeper over to Return Slalom Lane (x = +290)
      pts.push(
        new THREE.Vector3(45,  28, -795),
        new THREE.Vector3(165, 28, -830),
        new THREE.Vector3(275, 28, -795)
      );
      // Return Southbound Slalom: 10 MORE sharp alternating ski turns climbing back up (y=30 -> y=60)
      for (let k = 0; k < 10; k++) {
        const side = k % 2 === 0 ? 1 : -1;
        const z = -700 + k * 76;
        const y = 30 + k * 3.0;
        pts.push(new THREE.Vector3(290 + side * 48, y, z));
      }
      // Wide South U-Turn Sweeper returning cleanly onto Start Straight
      pts.push(
        new THREE.Vector3(265, 62, 165),
        new THREE.Vector3(145, 62, 235),
        new THREE.Vector3(22,  62, 220)
      );
      return pts;
    })(),
    boostPads: [
      { u: 0.03, lat: 0 },
      { u: 0.14, lat: 0 },
      { u: 0.28, lat: 0 },
      { u: 0.44, lat: 0 },
      { u: 0.56, lat: 0 },
      { u: 0.72, lat: 0 },
      { u: 0.86, lat: 0 },
      { u: 0.95, lat: 0 }
    ],
    itemRows: [0.08, 0.22, 0.38, 0.52, 0.68, 0.84, 0.94]
  },
  {
    id: 'watchtower',
    issueNum: 12,
    coverTitle: 'WATCHTOWER FINALE',
    coverSub: 'LOOPS & GLIDE PADS',
    bannerTitle: 'WATCHTOWER FINALE GP',
    mapTitle: 'WATCHTOWER',
    theme: 'watchtower',
    mechanicLabel: '⟰ GLIDE PADS',
    mechanicHint: 'HIT ▲ PADS TO GLIDE',
    width: 28,
    samples: 700,
    useParallelTransport: true,
    fogColor: 0x03081a,
    fogDensity: 0.00052,
    abyssColor: 0x01040d,
    // Clearly marked animated Up-Arrow Launch & Glide Patches!
    glideLaunchPads: [
      { u: 0.04, lat:  0.0 },
      { u: 0.31, lat:  0.0 },
      { u: 0.39, lat:  0.0 },
      { u: 0.69, lat:  0.0 },
      { u: 0.87, lat:  0.0 }
    ],
    splits: [
      { start: 0.72, end: 0.84, maxGap: 5.8, extraOut: 12.2, leftElev: 4.5, rightElev: -4.5 }
    ],
    openDropZones: [
      { start: 0.71, end: 0.85 }
    ],
    controlPoints: [
      new THREE.Vector3(0, 40, 140),
      new THREE.Vector3(0, 40, -35),
      new THREE.Vector3(0, 40, -185),
      ...makeVerticalLoopPoints(0, 40, -260, 54, 48, 17, -1),
      new THREE.Vector3(48, 40, -395),
      new THREE.Vector3(155, 52, -475),
      new THREE.Vector3(305, 60, -440),
      new THREE.Vector3(410, 50, -310),
      new THREE.Vector3(415, 40, -145),
      new THREE.Vector3(415, 40, -35),
      ...makeVerticalLoopPoints(415, 40, 45, 54, -48, 17, 1),
      new THREE.Vector3(367, 40, 190),
      new THREE.Vector3(275, 48, 315),
      new THREE.Vector3(110, 42, 365),
      new THREE.Vector3(-75, 36, 355),
      new THREE.Vector3(-140, 40, 280),
      new THREE.Vector3(-60, 40, 215)
    ],
    boostPads: [
      { u: 0.07, lat: 0 },   // Loop #1 Launch
      { u: 0.14, lat: 0 },
      { u: 0.28, lat: 0 },
      { u: 0.45, lat: 0 },   // Loop #2 Launch
      { u: 0.52, lat: 0 },
      { u: 0.65, lat: 0 },
      { u: 0.77, lat: -13.5 },
      { u: 0.79, lat: 13.5 },
      { u: 0.93, lat: 0 }
    ],
    itemRows: [0.05, 0.31, 0.43, 0.68, 0.78, 0.91]
  },
  // ==================== GRAND PRIX 4: INFINITY CUP (4 CREATIVE COSMIC TRACKS ~2,850-3,050m!) ====================
  {
    id: 'blackhole',
    issueNum: 13,
    coverTitle: 'EVENT HORIZON',
    coverSub: 'BLACK HOLE SPIRAL',
    bannerTitle: 'EVENT HORIZON GP',
    mapTitle: 'BLACK HOLE',
    theme: 'blackhole',
    mechanicLabel: '🌀 BLACK HOLE',
    mechanicHint: 'WATCH FOR TIME DILATION',
    width: 28,
    samples: 700,
    fogColor: 0x090418,
    fogDensity: 0.00052,
    abyssColor: 0x04020c,
    splits: [
      { start: 0.74, end: 0.86, maxGap: 6.2, extraOut: 12.5, leftElev: 3.5, rightElev: -2.5 }
    ],
    openDropZones: [],
    // Colossal Singularity Core right inside the downward corkscrew spiral!
    spiralBlackHole: { x: 250, y: -2, z: -40, coreRadius: 34 },
    // Universal Time-Dilation Slowdown on the other side of the upward ejection (affects EVERYONE equally!)
    timeDilationZones: [
      { start: 0.56, end: 0.65, speedMult: 0.66 }
    ],
    blackHoles: [],
    controlPoints: (() => {
      const pts = [
        new THREE.Vector3(0,   48,  160), // 0: Start Straight
        new THREE.Vector3(0,   48,  -40), // 1: North Launch
        new THREE.Vector3(55,  48, -185), // 2: Approach Sweep
        new THREE.Vector3(165, 48, -220)  // 3: Entry into Black Hole Downward Spiral
      ];
      // 1.5-Turn Downward Spiraling Corkscrew plunging around the Black Hole at (250, -2, -40) (R=96m, y=48 -> -48!)
      const cx = 250, cz = -40, R = 96;
      const nSpiral = 16;
      for (let k = 0; k < nSpiral; k++) {
        const frac = k / (nSpiral - 1);
        const th = -Math.PI * 0.5 + frac * (3.0 * Math.PI);
        pts.push(new THREE.Vector3(
          cx + R * Math.cos(th),
          48 - frac * 96,
          cz + R * Math.sin(th)
        ));
      }
      // Sharp Shoot Upward out of the Gravity Well -> Time-Dilation Slowdown Crest -> Sweeping Return!
      pts.push(
        new THREE.Vector3(248, -42,  165), // Bottom slingshot pull-out
        new THREE.Vector3(240,   8,  270), // SHARP UPWARD LAUNCH!
        new THREE.Vector3(195,  54,  375), // Ejection Crest -> Time-Dilation Zone!
        new THREE.Vector3(75,   54,  435), // Time-Dilation Exit
        new THREE.Vector3(-90,  50,  405), // Split Approach
        new THREE.Vector3(-195, 48,  300), // West Rim
        new THREE.Vector3(-120, 48,  215), // Return Chicane
        new THREE.Vector3(-15,  48,  220)  // Align onto Start Straight
      );
      return pts;
    })(),
    boostPads: [
      { u: 0.04,  lat: 0 },
      { u: 0.14,  lat: 0 },
      { u: 0.26,  lat: 3.5 },
      { u: 0.40,  lat: -3.5 },
      { u: 0.50,  lat: 0 },     // Upward Ejection Blast!
      { u: 0.68,  lat: 0 },
      { u: 0.80,  lat: -13.5 },
      { u: 0.81,  lat:  13.5 },
      { u: 0.94,  lat: 0 }
    ],
    itemRows: [0.09, 0.24, 0.44, 0.66, 0.80, 0.91]
  },
  {
    id: 'wormhole',
    issueNum: 15,
    coverTitle: 'WORMHOLE CORKSCREW',
    coverSub: 'HELIX & FORKS',
    bannerTitle: 'WORMHOLE CORKSCREW GP',
    mapTitle: 'WORMHOLE',
    theme: 'wormhole',
    mechanicLabel: '∞ WORMHOLE',
    mechanicHint: 'PICK A FORK • RIDE THE HELIX',
    width: 28,
    samples: 660,
    // 4 Seamless Connected Track Branches (acting directly as regular track forks — zero mode switches!)
    splits: [
      { start: 0.27, end: 0.38, maxGap: 5.0, extraOut: 11.4, leftElev: 0.0, rightElev: 1.8 },
      { start: 0.41, end: 0.51, maxGap: 5.0, extraOut: 11.4, leftElev: 1.8, rightElev: 0.0 },
      { start: 0.74, end: 0.83, maxGap: 5.0, extraOut: 11.4, leftElev: 0.0, rightElev: 1.8 },
      { start: 0.86, end: 0.94, maxGap: 4.8, extraOut: 11.0, leftElev: 1.8, rightElev: 0.0 }
    ],
    openDropZones: [],
    // Two smooth 360° Forward Corkscrew Barrel-Twists inside the Wormhole!
    corkscrewTwistZones: [
      { start: 0.07, end: 0.24, turns: 1 },
      { start: 0.55, end: 0.72, turns: -1 }
    ],
    controlPoints: [
      new THREE.Vector3(0,    34,  170),  // 0: Wormhole Mouth Start
      new THREE.Vector3(0,    34,  -15),  // 1: Forward Corkscrew #1 Entry
      new THREE.Vector3(28,   54, -165),  // 2: Corkscrew #1 Coil A (3D Helix!)
      new THREE.Vector3(-28,  48, -315),  // 3: Corkscrew #1 Coil B
      new THREE.Vector3(14,   34, -455),  // 4: Corkscrew #1 Exit (upright!)
      new THREE.Vector3(160,  38, -525),  // 5: NE Bend (Side-Road Shortcut #1!)
      new THREE.Vector3(345,  44, -475),  // 6: NE Apex
      new THREE.Vector3(465,  36, -335),  // 7: East Channel
      new THREE.Vector3(495,  26, -155),  // 8: SE Bend (Side-Road Shortcut #2!)
      new THREE.Vector3(445,  22,   30),  // 9: SE Apex
      new THREE.Vector3(340,  30,  170),  // 10: Forward Corkscrew #2 Entry
      new THREE.Vector3(270,  50,  290),  // 11: Corkscrew #2 Coil A
      new THREE.Vector3(175,  44,  395),  // 12: Corkscrew #2 Coil B
      new THREE.Vector3(40,   32,  450),  // 13: Corkscrew #2 Exit (upright!)
      new THREE.Vector3(-145, 36,  435),  // 14: SW Bend (Side-Road Shortcut #3!)
      new THREE.Vector3(-210, 34,  310),  // 15: West Bend (Side-Road Shortcut #4!)
      new THREE.Vector3(-85,  34,  275)   // 16: Final Merge to Wormhole Mouth
    ],
    boostPads: [
      { u: 0.04, lat: 0 },
      { u: 0.14, lat: 0 }, // Mid-Corkscrew #1 boost!
      { u: 0.21, lat: 0 },
      { u: 0.33, lat: -13.0 },
      { u: 0.33, lat:  13.0 },
      { u: 0.46, lat: -13.0 },
      { u: 0.46, lat:  13.0 },
      { u: 0.62, lat: 0 }, // Mid-Corkscrew #2 boost!
      { u: 0.69, lat: 0 },
      { u: 0.79, lat: -13.0 },
      { u: 0.79, lat:  13.0 },
      { u: 0.90, lat: -12.8 },
      { u: 0.90, lat:  12.8 },
      { u: 0.96, lat: 0 }
    ],
    itemRows: [0.06, 0.32, 0.46, 0.53, 0.78, 0.90, 0.96]
  },
  {
    id: 'space',
    issueNum: 5,
    coverTitle: 'GALACTIC WARPWAY',
    coverSub: 'GRAVITY PORTALS',
    bannerTitle: 'GALACTIC WARPWAY GP',
    mapTitle: 'GALACTIC WARPWAY',
    theme: 'space',
    mechanicLabel: '✦ GRAVITY PORTALS',
    mechanicHint: 'PORTALS FLIP GRAVITY',
    invertedSegments: [1],
    width: 28,
    samples: 640, // 4 floating disconnected cosmic streets x 160 samples each!
    finishU: 0.095, // Checkered Finish Line sits down Street 0 runway AFTER exiting the Homegate Portal!
    fogColor: 0x05071a,
    fogDensity: 0.00048,
    abyssColor: 0x02030b,
    // 4 FLOATING COSMIC STREETS LINKED BY CHOICE PORTALS — Homegate warps to start of Street 0, then sprint across Checkered Finish Line!
    segments: [
      // Street 0 (u: 0.00 -> 0.25): ARRIVAL PORTAL -> STARPORT FINISH RUNWAY -> Twin Choice Portal #1
      [
        new THREE.Vector3(0,    30,  220),
        new THREE.Vector3(0,    30,    5),
        new THREE.Vector3(18,   34, -175),
        new THREE.Vector3(125,  42, -295)
      ],
      // Street 1 (u: 0.25 -> 0.50): NEBULA EXPRESS (Left +12m) vs ASTEROID BELT (Right -10m)
      [
        new THREE.Vector3(420, 118, -210),
        new THREE.Vector3(475, 112,  -10),
        new THREE.Vector3(415, 106,  185),
        new THREE.Vector3(270, 110,  305)
      ],
      // Street 2 (u: 0.50 -> 0.75): WORMHOLE CANYON (Left -8m) vs HYPERLANE (Right +11m)
      [
        new THREE.Vector3(-240, 158,  250),
        new THREE.Vector3(-340, 134,   70),
        new THREE.Vector3(-320,  92, -125),
        new THREE.Vector3(-205,  76, -285)
      ],
      // Street 3 (u: 0.75 -> 1.00): SUPERNOVA RETURNWAY -> Homegate Warp back to Street 0 Start!
      [
        new THREE.Vector3(-95,  88,  415),
        new THREE.Vector3(85,   74,  485),
        new THREE.Vector3(175,  52,  365),
        new THREE.Vector3(85,   40,  235)
      ]
    ],
    sectorNames: [
      ['STARPORT FINISH RUNWAY', 'STARPORT FINISH RUNWAY'],
      ['NEBULA EXPRESS (UPPER)', 'ASTEROID BELT (LOWER)'],
      ['WORMHOLE CANYON (LOW)', 'COSMIC HYPERLANE (HIGH)'],
      ['SUPERNOVA RUN (LEFT)', 'SUPERNOVA RUN (RIGHT)']
    ],
    splits: [
      { start: 0.252, end: 0.496, maxGap: 13.0, extraOut: 21.0, leftElev: 12.0, rightElev: -10.0 },
      { start: 0.502, end: 0.746, maxGap: 12.5, extraOut: 20.0, leftElev: -8.0, rightElev: 11.0 },
      { start: 0.785, end: 0.945, maxGap: 6.5,  extraOut: 13.0, leftElev: 5.0,  rightElev: -4.5 }
    ],
    openDropZones: [
      { start: 0.25, end: 0.50 },
      { start: 0.50, end: 0.75 },
      { start: 0.78, end: 0.95 }
    ],
    controlPoints: [],
    boostPads: [
      { u: 0.045, lat: 0 },     // Final Homegate Sprint Boost right into the Finish Line!
      { u: 0.145, lat: 0 },
      { u: 0.205, lat: -5.5 },  // Aim Left Cyan Portal
      { u: 0.205, lat:  5.5 },  // Aim Right Gold Portal
      { u: 0.33,  lat: -21.0 },
      { u: 0.34,  lat:  21.0 },
      { u: 0.43,  lat:  21.0 },
      { u: 0.58,  lat: -20.5 },
      { u: 0.67,  lat: -20.5 },
      { u: 0.62,  lat:  20.5 },
      { u: 0.84,  lat: -14.0 },
      { u: 0.86,  lat:  14.0 },
      { u: 0.96,  lat: 0 }
    ],
    itemRows: [0.15, 0.31, 0.41, 0.57, 0.68, 0.82, 0.91]
  },
  {
    id: 'apokolips',
    issueNum: 9,
    coverTitle: 'APOKOLIPS FORGE',
    coverSub: 'LAVA SPIRAL & GEYSERS',
    bannerTitle: 'APOKOLIPS FORGE GP',
    mapTitle: 'APOKOLIPS',
    theme: 'apokolips',
    mechanicLabel: '🌋 LAVA GEYSERS',
    mechanicHint: 'DODGE LAVA GEYSERS',
    width: 28,
    samples: 660,
    fogColor: 0x210607,
    fogDensity: 0.00095,
    abyssColor: 0x3b0900,
    lavaGeysers: [
      { u: 0.13, lat: -6.5, phase: 0.0 },
      { u: 0.18, lat:  6.5, phase: 1.6 },
      { u: 0.34, lat:  0.0, phase: 0.8 },
      { u: 0.46, lat: -6.0, phase: 2.2 },
      { u: 0.52, lat:  6.0, phase: 0.4 },
      { u: 0.67, lat: -5.5, phase: 1.4 },
      { u: 0.78, lat:  5.5, phase: 2.6 },
      { u: 0.86, lat: -5.5, phase: 1.0 }
    ],
    splits: [
      { start: 0.22, end: 0.31, maxGap: 5.4, extraOut: 11.5, leftElev: 3.0, rightElev: -2.0 }
    ],
    // Keep the 1.75-turn volcano spiral guardrailed so cars never get flung off the curved helix!
    openDropZones: [
      { start: 0.21, end: 0.32 }
    ],
    controlPoints: (() => {
      const pts = [
        new THREE.Vector3(0, 26, 120),
        new THREE.Vector3(0, 26, -60),
        new THREE.Vector3(50, 32, -215),
        new THREE.Vector3(180, 42, -305),
        new THREE.Vector3(335, 48, -275),
        new THREE.Vector3(435, 38, -150),
        new THREE.Vector3(410, 22, 10),
        new THREE.Vector3(285, 18, 75),
        new THREE.Vector3(375, 24, 215),
        new THREE.Vector3(295, 32, 345),
        new THREE.Vector3(125, 34, 385),
        new THREE.Vector3(-55, 22, 365)
      ];
      // 1.75-Turn Rising Volcanic Magma Spiral (37m+ clearance, smooth guarded exit!)
      for (let k = 0; k < 15; k++) {
        const frac = k / 14;
        const th = 0.5 * Math.PI + frac * (3.5 * Math.PI);
        pts.push(new THREE.Vector3(
          -175 + 88 * Math.cos(th),
          16 + frac * 68,
          225 + 88 * Math.sin(th)
        ));
      }
      pts.push(
        new THREE.Vector3(-74, 72, 310),
        new THREE.Vector3(12, 48, 305),
        new THREE.Vector3(10, 30, 220)
      );
      return pts;
    })(),
    boostPads: [
      { u: 0.05, lat: 0 },
      { u: 0.26, lat: -13.0 },
      { u: 0.27, lat: 13.0 },
      { u: 0.40, lat: 0 },
      { u: 0.59, lat: 0 },
      { u: 0.74, lat: 3.5 },
      { u: 0.85, lat: -3.5 },
      { u: 0.95, lat: 0 }
    ],
    itemRows: [0.09, 0.26, 0.43, 0.61, 0.78, 0.93]
  },
  {
    id: 'starbattle',
    issueNum: 16,
    coverTitle: 'STAR-FLEET CLASH',
    coverSub: 'LASERS & DRONES',
    bannerTitle: 'STAR-FLEET CLASH GP',
    mapTitle: 'STAR-FLEET',
    theme: 'starbattle',
    mechanicLabel: '🚀 STAR-FLEET',
    mechanicHint: 'DODGE LASERS • RAM DRONES',
    width: 28,
    samples: 620,
    fogColor: 0x0a071c,
    fogDensity: 0.00050,
    abyssColor: 0x040510,
    splits: [
      { start: 0.21, end: 0.34, maxGap: 6.2, extraOut: 12.5, leftElev: 4.5, rightElev: -4.0 }
    ],
    openDropZones: [
      { start: 0.20, end: 0.35 }
    ],
    // Dodgeable Active Space Interruptions #1: Telegraphed Orbital Turbolaser Strikes (single lane only!)
    orbitalStrikes: [
      { u: 0.11, lat: -6.5, phase: 0.0, color: 0xff1744 },
      { u: 0.16, lat:  6.5, phase: 1.8, color: 0x00e5ff },
      { u: 0.38, lat:  0.0, phase: 0.7, color: 0xff1744 },
      { u: 0.45, lat: -7.0, phase: 2.3, color: 0x00e5ff },
      { u: 0.55, lat:  7.0, phase: 1.1, color: 0xff1744 },
      { u: 0.66, lat:  0.0, phase: 2.9, color: 0xffab00 },
      { u: 0.76, lat: -6.5, phase: 0.5, color: 0x00e5ff },
      { u: 0.85, lat:  6.5, phase: 2.0, color: 0xff1744 },
      { u: 0.92, lat:  0.0, phase: 1.3, color: 0x00e5ff }
    ],
    // Dodgeable Active Space Interruptions #2: Gliding Cross-Track Starfighter Plasma Drones!
    battleSweeps: [
      { u: 0.075, speed: 1.55, amp: 9.2, phase: 0.0 },
      { u: 0.415, speed: 1.75, amp: 9.5, phase: 1.9 },
      { u: 0.505, speed: 1.65, amp: 9.2, phase: 3.4 },
      { u: 0.615, speed: 1.85, amp: 9.5, phase: 0.8 },
      { u: 0.715, speed: 1.60, amp: 9.0, phase: 2.6 },
      { u: 0.890, speed: 1.80, amp: 9.5, phase: 4.5 }
    ],
    controlPoints: [
      new THREE.Vector3(0,    44,  140),  // 0: Flagship Launch Deck
      new THREE.Vector3(0,    44,  -50),  // 1: Fighter Trench Run
      new THREE.Vector3(55,   48, -210),  // 2: Cruiser Bow Sweep
      new THREE.Vector3(200,  54, -310),  // 3: Dreadnought Split Entry
      new THREE.Vector3(365,  60, -285),  // 4: DREADNOUGHT TWIN BOARDING BRIDGES
      new THREE.Vector3(465,  68, -155),  // 5: Climb to Flagship Overpass
      new THREE.Vector3(440,  78,   10),  // 6: High Broadside Corridor
      new THREE.Vector3(305,  84,  110),  // 7: FLAGSHIP OVERPASS UPPER (y=84 over y=14!)
      new THREE.Vector3(135,  82,  145),  // 8: High Cruiser Crossing (y=82 over y=44!)
      new THREE.Vector3(-60,  76,  215),  // 9: High Starfighter Flyover
      new THREE.Vector3(-200, 42,  260),  // 10: Outer Flank Descent
      new THREE.Vector3(-235, 16,  135),  // 11: Low Flank Sweep
      new THREE.Vector3(-125, 14,   20),  // 12: Underpass Approach
      new THREE.Vector3(50,   14,   15),  // 13: Low Shield-Gate Run (y=14 under y=44!)
      new THREE.Vector3(210,  16,   75),  // 14: FLAGSHIP UNDERPASS LOWER (y=16 under y=84!)
      new THREE.Vector3(300,  26,  210),  // 15: Underpass Exit Sweep
      new THREE.Vector3(170,  38,  330),  // 16: Aft Dreadnought Arc
      new THREE.Vector3(15,   44,  295)   // 17: Final Laser Gauntlet to Launch Deck
    ],
    boostPads: [
      { u: 0.04, lat: 0 },
      { u: 0.18, lat: 0 },
      { u: 0.27, lat: -14.0 },
      { u: 0.28, lat:  14.0 },
      { u: 0.43, lat: 4.5 },
      { u: 0.58, lat: -4.5 },
      { u: 0.74, lat: 0 },
      { u: 0.88, lat: 0 },
      { u: 0.96, lat: 0 }
    ],
    itemRows: [0.09, 0.27, 0.47, 0.64, 0.80, 0.94]
  },
];
