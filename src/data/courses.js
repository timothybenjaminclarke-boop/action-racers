import * as THREE from 'three';
import { buildRingLayout } from '../utils/asteroidRingMath.js';

export function makeVerticalLoopPoints(x0, y0, z0, radius = 54, latShift = 48, steps = 17, headingZ = -1) {
  const pts = [];
  for (let k = 0; k < steps; k++) {
    const th = (k / (steps - 1)) * Math.PI * 2;
    const s = k / (steps - 1);
    const sx = x0 + latShift * (s - Math.sin(2 * Math.PI * s) / (2 * Math.PI));
    const sy = y0 + radius * (1 - Math.cos(th));
    const sz = z0 + headingZ * (radius * Math.sin(th));
    pts.push(new THREE.Vector3(sx, sy, sz));
  }
  return pts;
}

export const COURSES = [
  {
    id: 'metropolis',
    issueNum: 1,
    cupIndex: 0,
    coverTitle: 'METROPOLIS ROOFTOPS',
    coverSub: 'STREET OR ROOF?',
    bannerTitle: 'METROPOLIS ROOFTOPS GP',
    mapTitle: 'METROPOLIS',
    theme: 'metropolis',
    mechanicLabel: '🏙 ROOFTOPS',
    mechanicHint: 'TAKE THE ROOF FOR SOLAR NITRO • JUMP THROUGH THE RING',
    width: 28,
    samples: 440,
    fogColor: 0x090d1e,
    fogDensity: 0.0013,
    abyssColor: 0x060918,
    allowCrestAirtime: false,
    // Fork: left lane climbs a parking-garage ramp to the rooftops (+12 m); right lane is the street.
    // Track fractions are checked in tests/rooftops.test.js.
    splits: [
      { start: 0.58, end: 0.80, maxGap: 5.0, extraOut: 12.5, leftElev: 12, rightElev: 0 }
    ],
    openDropZones: [],
    rooftops: {
      splitIdx: 0,
      side: -1,
      elev: 12,
      billboards: [0.704, 0.736]
    },
    // Jumps between rooftops (left lane only, real gravity: too slow and you drop into the alley).
    // The middle one is the big tower-to-tower jump with a Nitro ring to fly through.
    crossoverJumps: [
      { takeoffU: 0.634, landU: 0.651, height: 3.4, gapStart: 0.639, gapEnd: 0.646, side: -1 },
      { takeoffU: 0.657, landU: 0.695, height: 6, gapStart: 0.662, gapEnd: 0.690, side: -1, ring: true },
      { takeoffU: 0.711, landU: 0.728, height: 3.4, gapStart: 0.716, gapEnd: 0.723, side: -1 }
    ],
    // Solar beams now only sweep the rooftops
    solarBeams: [
      { u: 0.656, speed: 1.15, amp: 5.5, phase: 0.0, center: -15.75, elev: 12 },
      { u: 0.697, speed: 1.30, amp: 5.5, phase: 1.6, center: -15.75, elev: 12 },
      { u: 0.745, speed: 1.10, amp: 5.5, phase: 3.1, center: -15.75, elev: 12 }
    ],
    // Fixed hairpin (cp 10-12 widened so minR > 24m & zero rail folding or wall pass-through!)
    controlPoints: [
      new THREE.Vector3(0, 16, 80),
      new THREE.Vector3(0, 16, -75),
      new THREE.Vector3(32, 23, -195),
      new THREE.Vector3(135, 33, -265),
      new THREE.Vector3(250, 26, -210),
      new THREE.Vector3(292, 14, -85),
      new THREE.Vector3(240, 19, 45),
      new THREE.Vector3(268, 28, 165),
      new THREE.Vector3(175, 24, 262),
      new THREE.Vector3(45, 14, 282),
      new THREE.Vector3(-95, 17, 255),
      new THREE.Vector3(-148, 20, 170),
      new THREE.Vector3(-82, 17, 118)
    ],
    boostPads: [
      { u: 0.055, lat: 0 },
      { u: 0.175, lat: -4.5 },
      { u: 0.310, lat: 4.2 },
      { u: 0.440, lat: 0 },
      { u: 0.625, lat: -15.5 },
      { u: 0.70, lat: 15.5 },
      { u: 0.860, lat: 0 },
      { u: 0.945, lat: -3.2 }
    ],
    itemRows: [0.11, 0.28, 0.49, 0.555, 0.85]
  },
  {
    id: 'fortress',
    issueNum: 2,
    cupIndex: 0,
    coverTitle: 'KRYPTON HALF-PIPE',
    coverSub: 'GLACIER HALF-PIPE',
    bannerTitle: 'KRYPTON HALF-PIPE GP',
    mapTitle: 'KRYPTON HALF-PIPE',
    theme: 'fortress',
    mechanicLabel: '❄ HALF-PIPE',
    mechanicHint: 'CARVE HIGH WALLS FOR SPEED',
    physics: { driftChargeMult: 1.48, driftSlipMult: 1.32, steerMult: 1.08, iceSlide: true },
    width: 28,
    samples: 560,
    fogColor: 0x061329,
    fogDensity: 0.00105,
    abyssColor: 0x04181e,
    // Concave Snowboard Glacier Half-Pipe Chutes on canyon & sharp hairpin stretches!
    halfPipeZones: [
      { start: 0.04, end: 0.15, depth: 4.8 },
      { start: 0.33, end: 0.55, depth: 6.4 }, // Glacier Straight + Sharp Hairpin 1 + Switchback!
      { start: 0.73, end: 0.94, depth: 6.4 }  // West Spire + Sharp Hairpin 2 + Final S-Carve!
    ],
    // Glowing Kryptonite fissures in the flat center trough — carve high up the half-pipe walls to dodge!
    kryptoniteFissures: [
      { u: 0.095, lat: 0.0, radius: 4.2 },
      { u: 0.415, lat: 0.0, radius: 4.4 },
      { u: 0.490, lat: 0.0, radius: 4.2 },
      { u: 0.815, lat: 0.0, radius: 4.4 },
      { u: 0.885, lat: 0.0, radius: 4.2 }
    ],
    // Two true Splitting-Track Twin Skybridges over open glowing Kryptonite Chasms!
    splits: [
      { start: 0.17, end: 0.31, maxGap: 5.4, extraOut: 11.5, leftElev: 2.2, rightElev: -1.4 },
      { start: 0.57, end: 0.71, maxGap: 5.8, extraOut: 12.0, leftElev: -1.6, rightElev: 2.5 }
    ],
    // Keep the twin chasm splits open while half-pipe walls safely catch aggressive snowboard carving!
    openDropZones: [
      { start: 0.16, end: 0.32 }, // Crystal Bridge Split (open abyss!)
      { start: 0.56, end: 0.72 }  // Kryptonite Chasm Split (open abyss!)
    ],
    controlPoints: [
      new THREE.Vector3(0, 18, 120),      // 0: Fortress Gate Straight
      new THREE.Vector3(0, 18, -70),      // 1: Great Crystal Archway
      new THREE.Vector3(50, 24, -235),    // 2: Long Sweeping Aurora Arc Entry
      new THREE.Vector3(185, 34, -355),   // 3: Long Sweeping Aurora Arc Apex
      new THREE.Vector3(355, 38, -370),   // 4: SPLIT 1: Crystal Bridge Fork
      new THREE.Vector3(495, 30, -270),   // 5: Split 1 Exit Plunge
      new THREE.Vector3(530, 16, -110),   // 6: Glacier Straight
      new THREE.Vector3(420, 14, -20),    // 7: SHARP HAIRPIN 1 (Switchback Left)
      new THREE.Vector3(505, 24, 110),    // 8: Switchback Exit Right
      new THREE.Vector3(460, 34, 265),    // 9: Long Sweeping Krypton Canyon Curve
      new THREE.Vector3(310, 28, 385),    // 10: Canyon Crest
      new THREE.Vector3(135, 18, 415),    // 11: SPLIT 2: Kryptonite Chasm Fork
      new THREE.Vector3(-55, 22, 380),    // 12: Split 2 Exit
      new THREE.Vector3(-225, 30, 305),   // 13: Long West Spire Arc
      new THREE.Vector3(-285, 22, 175),   // 14: SHARP HAIRPIN 2 (Cliff Hairpin!)
      new THREE.Vector3(-155, 16, 140),   // 15: Chicane Inner Apex
      new THREE.Vector3(-115, 20, 245),   // 16: Final Sweeping Curve
      new THREE.Vector3(-25, 18, 215)     // 17: Align into Start Straight
    ],
    boostPads: [
      { u: 0.045, lat: 0 },
      { u: 0.125, lat: -4.2 },
      { u: 0.225, lat: -13.2 }, // Split 1 LEFT high-reward boost!
      { u: 0.255, lat: 13.2 },  // Split 1 RIGHT boost!
      { u: 0.365, lat: 0 },
      { u: 0.520, lat: 4.5 },
      { u: 0.620, lat: -13.5 }, // Split 2 LEFT boost!
      { u: 0.665, lat: 13.5 },  // Split 2 RIGHT high-reward boost!
      { u: 0.760, lat: 0 },
      { u: 0.935, lat: 0 }
    ],
    itemRows: [0.09, 0.24, 0.39, 0.53, 0.64, 0.77, 0.91]
  },
  {
    // MONORAIL JUNCTION (replaced Phantom Nexus; original archived in archive/retired-tracks.js)
    // A sunny retro-future city. Signature: catch the train. A monorail leaves the station on a
    // schedule and runs on an elevated beam above the left lanes of the start straight, faster
    // than you. When it passes, tuck in under or behind it: its slipstream tows you along like a
    // boost pad and refills nitro. The train is always overhead, so there is nothing to hit.
    id: 'monorail',
    issueNum: 3,
    coverTitle: 'MONORAIL JUNCTION',
    coverSub: 'CATCH THE TRAIN',
    bannerTitle: 'MONORAIL JUNCTION GP',
    mapTitle: 'MONORAIL',
    theme: 'retro',
    mechanicLabel: '🚝 MONORAIL',
    mechanicHint: 'RIDE THE TRAIN\'S SLIPSTREAM',
    width: 28,
    samples: 560,
    fogColor: 0x8fcbe6,
    fogDensity: 0.00028,
    // Daylight: gentler glow and exposure than the neon night tracks (defaults 0.42 / 0.74 / 1.08)
    look: { bloomStrength: 0.16, bloomThreshold: 0.93, exposure: 0.96 },
    abyssColor: 0xcfd8dc,
    splits: [],
    openDropZones: [],
    // Train timetable on the shared race clock: departs every `period` s from the station at
    // startU, runs at `speed` m/s to the tunnel at endU. Beam sits above lat `beamLat`.
    monorail: {
      startU: 0.0104,
      endU: 0.1431,
      beamLat: -8.5,
      height: 11,          // beam bottom ~8.5 m, portals ~9.5 m: clear of the ~6-7 m chase camera
      laneHalfW: 5,
      speed: 84,
      trainLen: 58,
      wakeLen: 55,
      period: 15,
      firstDeparture: 4.5,
    },
    controlPoints: [
      new THREE.Vector3(-110, 16, 260),
      new THREE.Vector3(-90, 16, -60),
      new THREE.Vector3(-20, 18, -260),
      new THREE.Vector3(80, 22, -300),
      new THREE.Vector3(140, 28, -380),
      new THREE.Vector3(250, 34, -340),
      new THREE.Vector3(340, 38, -390),
      new THREE.Vector3(430, 36, -260),
      new THREE.Vector3(350, 30, -130),
      new THREE.Vector3(430, 23, -20),
      new THREE.Vector3(350, 18, 90),
      new THREE.Vector3(420, 16, 200),
      new THREE.Vector3(370, 18, 320),
      new THREE.Vector3(390, 22, 440),
      new THREE.Vector3(270, 26, 480),
      new THREE.Vector3(180, 24, 420),
      new THREE.Vector3(60, 20, 480),
      new THREE.Vector3(-30, 18, 430),
      new THREE.Vector3(-120, 17, 370)
    ],
    boostPads: [
      { u: 0.1992, lat: 0 },
      { u: 0.3242, lat: 4 },
      { u: 0.5586, lat: 0 },
      { u: 0.6139, lat: -4 },
      { u: 0.7811, lat: 3 },
      { u: 0.8982, lat: 0 }
    ],
    itemRows: [0.1647, 0.2684, 0.4619, 0.6689, 0.8512, 0.9563]
  },
  {
    id: 'skyscraper',
    issueNum: 4,
    coverTitle: 'SKY-SPIRE',
    coverSub: 'CROSSWINDS & UPDRAFTS',
    bannerTitle: 'SKY-SPIRE GP',
    mapTitle: 'SKY-SPIRE',
    theme: 'skyscraper',
    mechanicLabel: '💨 CROSSWINDS',
    mechanicHint: 'HIT UPDRAFTS FOR AIR NITRO',
    allowCrestAirtime: true,
    width: 28,
    samples: 720,
    fogColor: 0x10193c,
    fogDensity: 0.00068,
    abyssColor: 0x070a1d,
    corkscrewCenter: { x: -125, z: 115 },
    windZones: [
      { start: 0.03, end: 0.14, strength: 3.8, dirSign: 1, phase: 0.0 },
      { start: 0.20, end: 0.31, strength: 4.0, dirSign: -1, phase: 1.5 },
      { start: 0.78, end: 0.96, strength: 4.2, dirSign: 1, phase: 2.8 }
    ],
    updrafts: [
      { u: 0.118, lat: 0.0 },
      { u: 0.365, lat: 0.0 },
      { u: 0.855, lat: 0.0 }
    ],
    // 3 Dramatic Multi-Height Skyscraper Splitting Paths (placed cleanly AFTER steep drop pull-outs!)
    splits: [
      { start: 0.045, end: 0.105, maxGap: 5.4, extraOut: 11.8, leftElev: 6.5, rightElev: -5.0 },
      { start: 0.225, end: 0.295, maxGap: 5.6, extraOut: 12.2, leftElev: 8.0, rightElev: -4.5 },
      { start: 0.922, end: 0.975, maxGap: 5.4, extraOut: 11.8, leftElev: -4.0, rightElev: 6.0 }
    ],
    openDropZones: [
      { start: 0.04, end: 0.11 }, // Split 1 high skyline skybridges
      { start: 0.22, end: 0.30 }, // Split 2 tower canyon skyways (clean landing zone after Drop #1!)
      { start: 0.92, end: 0.98 }  // Split 3 summit plunge express lanes (clean landing zone after Drop #2!)
    ],
    // Skyscraper Canyon + Massive Elevation Drops (Real Crest Airtime!) + 2.5-Loop Corkscrew Climbing Mega-Spire!
    controlPoints: (() => {
      const pts = [
        new THREE.Vector3(0,    96,  130),  // 0: High Skybridge Start/Finish Plaza
        new THREE.Vector3(0,    96,  -35),  // 1: Skybridge Straight
        new THREE.Vector3(45,  104, -185),  // 2: Split 1 Entry
        new THREE.Vector3(165, 114, -265),  // 3: High Skyline Peak
        new THREE.Vector3(255, 112, -235),  // 4: STEEP DROP #1 LAUNCH CREST!
        new THREE.Vector3(305,  50, -165),  // 5: Plunging down the Skyscraper Facade!
        new THREE.Vector3(315,  22,  -45),  // 6: Lower Canyon Pull-Out
        new THREE.Vector3(265,  22,  100),  // 7: Split 2 Entry
        new THREE.Vector3(175,  24,  200),  // 8: Split 2 Multi-Height Twin Skyways
        new THREE.Vector3(65,   22,  218)   // 9: Corkscrew Entry!
      ];
      // 2.5 Full 360° Corkscrew Loops climbing UP the Central Daily Planet Mega-Spire (y=22 -> y=154, 47m+ clearance!)
      const cx = -125, cz = 115, R = 88;
      const nHelix = 21;
      for (let k = 0; k < nHelix; k++) {
        const frac = k / (nHelix - 1);
        const th = Math.PI * 0.5 + frac * (2.5 * Math.PI * 2);
        pts.push(new THREE.Vector3(
          cx + R * Math.cos(th),
          22 + frac * 132,
          cz + R * Math.sin(th)
        ));
      }
      // Summit Launch Ramp -> Steep Skyscraper Plunge -> Split 3 -> Back to Start Skybridge!
      pts.push(
        new THREE.Vector3(-25, 156,  27),   // Summit Launch Pad (y=156!)
        new THREE.Vector3(55,  154,  45),   // STEEP SUMMIT DROP #2 CREST (AIRTIME!)
        new THREE.Vector3(112, 102, 112),   // Sky-Plunge Down!
        new THREE.Vector3(110,  94, 205),   // Split 3 Express Sky-Ramps
        new THREE.Vector3(38,   96, 230)    // Sweeping back onto Start Skybridge!
      );
      return pts;
    })(),
    boostPads: [
      { u: 0.025, lat: 0 },
      { u: 0.075, lat: -13.5 }, // Split 1 upper skybridge boost
      { u: 0.082, lat: 13.5 },  // Split 1 lower skybridge boost
      { u: 0.135, lat: 0 },     // Pre-Drop #1 Launch Boost
      { u: 0.195, lat: 0 },     // Canyon floor exit boost
      { u: 0.258, lat: -13.5 }, // Split 2 upper skyway boost
      { u: 0.268, lat: 13.5 },  // Split 2 lower skyway boost
      { u: 0.340, lat: 0 },     // Corkscrew Loop 1 climb boost!
      { u: 0.495, lat: 3.5 },   // Corkscrew Loop 2 climb boost!
      { u: 0.650, lat: -3.5 },  // Corkscrew Loop 2.5 climb boost!
      { u: 0.800, lat: 0 },     // Corkscrew Summit Sprint!
      { u: 0.865, lat: 0 },     // Pre-Summit Drop #2 Launch Boost
      { u: 0.946, lat: -13.5 }, // Split 3 left boost
      { u: 0.952, lat: 13.5 }   // Split 3 right boost
    ],
    itemRows: [0.058, 0.16, 0.245, 0.38, 0.54, 0.70, 0.85, 0.935]
  },
  {
    id: 'maelstrom',
    issueNum: 5,
    coverTitle: 'MAELSTROM',
    coverSub: 'THE STAR-SEA WHIRLPOOL',
    bannerTitle: 'MAELSTROM GP',
    mapTitle: 'MAELSTROM',
    theme: 'maelstrom',
    mechanicLabel: '🌀 VORTEX PULL',
    mechanicHint: 'HOLD THE HIGH LINE • SAVE BOOST FOR THE CLIMB',
    allowCrestAirtime: true,
    width: 28,
    samples: 760,
    fogColor: 0x041a24,
    fogDensity: 0.00042,
    abyssColor: 0x020c12,
    // Whirlpool tuning (track fractions re-derived from the layout; tests/maelstrom.test.js checks them).
    // funnel: the 2.25-turn spiral down; climb: the steep wall back up to the rim.
    maelstrom: {
      center: { x: 0, z: 0 },
      rimY: 62,
      bottomY: -6,
      funnel: { start: 0.205, end: 0.665 },
      climb: { start: 0.688, end: 0.84 },
      pullMin: 2.6,
      pullMax: 8.6,
      bankMin: 0.16,
      bankMax: 0.38,
      drainWidth: 4.5,
      highLineWidth: 6.0,
      highLineBonus: 9.0,
      drainDrag: 0.9,
      gradeGravity: 40,
      climbCapLoss: 1.6,
      descentBonus: 90,
      climbDrag: 4.5
    },
    splits: [],
    openDropZones: [],
    flyoverShots: [
      { kind: 'orbit', center: { x: 0, y: 18, z: 0 }, radius: 225, height: 78, sweep: 1.25 },
      { kind: 'chase', u: 0.69 }
    ],
    // Rim straight -> sweepers -> 2.25-turn tightening spiral down the whirlpool (R 120 -> 60 m,
    // y 62 -> -6) -> slingshot out under the funnel -> ~20% climb up the wall -> crest -> rim.
    controlPoints: (() => {
      const pts = [
        new THREE.Vector3(-300, 60, 150), // 0: Start / finish on the rim
        new THREE.Vector3(-300, 60, 0),
        new THREE.Vector3(-282, 60, -95),
        new THREE.Vector3(-215, 62, -142),
        new THREE.Vector3(-120, 62, -128) // Lining up on the whirlpool's edge
      ];
      const R0 = 120, R1 = 60, turns = 2.25, yTop = 62, yBot = -6, n = 34;
      for (let k = 0; k < n; k++) {
        const f = k / (n - 1);
        const th = -Math.PI / 2 + f * turns * Math.PI * 2;
        const R = R0 + (R1 - R0) * f;
        const y = yTop + (yBot - yTop) * (f * f * (3 - 2 * f) * 0.35 + f * 0.65);
        pts.push(new THREE.Vector3(R * Math.cos(th), y, R * Math.sin(th)));
      }
      pts.push(
        new THREE.Vector3(61, -6, 32),    // Slingshot out of the eye...
        new THREE.Vector3(64, -5, 72),    // ...under the funnel
        new THREE.Vector3(73, 8, 160),    // THE CLIMB
        new THREE.Vector3(68, 24, 258),
        new THREE.Vector3(30, 42, 345),
        new THREE.Vector3(-22, 56, 392),
        new THREE.Vector3(-62, 63, 410),  // Crest (airtime if you bring the speed)
        new THREE.Vector3(-100, 60, 418),
        new THREE.Vector3(-170, 58, 415),
        new THREE.Vector3(-255, 59, 362),
        new THREE.Vector3(-296, 60, 270)
      );
      return pts;
    })(),
    // Funnel pads sit ONLY on the outer high line (negative lat = outside of the whirlpool)
    boostPads: [
      { u: 0.04,  lat: 0 },
      { u: 0.17,  lat: 0 },
      { u: 0.33,  lat: -9.5 },
      { u: 0.47,  lat: -9.5 },
      { u: 0.59,  lat: -9.5 },
      { u: 0.635, lat: -9.5 },
      { u: 0.90,  lat: 0 }
    ],
    itemRows: [0.12, 0.27, 0.41, 0.53, 0.75, 0.92]
  },
  // ==================== 7 NEW SUPERHERO TRACKS (~2,800-3,200m EACH!) ====================
  {
    id: 'gotham',
    issueNum: 6,
    coverTitle: 'GOTHAM LOOP',
    coverSub: 'BAT-GRAPPLE CORNERS',
    bannerTitle: 'GOTHAM LOOP GP',
    mapTitle: 'GOTHAM LOOP',
    theme: 'gotham',
    mechanicLabel: '🦇 BAT-GRAPPLE',
    mechanicHint: 'DRIFT BY PYLONS TO GRAPPLE',
    physics: { steerMult: 0.92 },
    width: 28,
    samples: 640,
    useParallelTransport: true,
    fogColor: 0x090a14,
    fogDensity: 0.00105,
    abyssColor: 0x05060b,
    grappleAnchors: [
      { start: 0.31, end: 0.42, side: 1 },
      { start: 0.46, end: 0.56, side: 1 },
      { start: 0.74, end: 0.85, side: 1 },
      { start: 0.87, end: 0.95, side: 1 }
    ],
    splits: [
      { start: 0.60, end: 0.72, maxGap: 5.2, extraOut: 11.5, leftElev: 3.0, rightElev: -2.5 }
    ],
    openDropZones: [
      { start: 0.59, end: 0.73 }
    ],
    controlPoints: [
      new THREE.Vector3(0, 24, 130),
      new THREE.Vector3(0, 24, -45),
      new THREE.Vector3(0, 24, -195),
      ...makeVerticalLoopPoints(0, 24, -270, 54, 48, 17, -1),
      new THREE.Vector3(48, 24, -405),
      new THREE.Vector3(150, 32, -480),
      new THREE.Vector3(295, 42, -445),
      new THREE.Vector3(395, 36, -315),
      new THREE.Vector3(400, 22, -155),
      new THREE.Vector3(275, 18, -75),
      new THREE.Vector3(365, 26, 70),
      new THREE.Vector3(325, 38, 225),
      new THREE.Vector3(195, 32, 340),
      new THREE.Vector3(30, 24, 385),
      new THREE.Vector3(-110, 28, 345),
      new THREE.Vector3(-110, 26, 240),
      new THREE.Vector3(-20, 24, 215)
    ],
    boostPads: [
      { u: 0.08, lat: 0 },     // Launch into 360° Vertical Loop!
      { u: 0.14, lat: 0 },     // Loop climb boost!
      { u: 0.29, lat: 0 },     // Loop exit blast!
      { u: 0.44, lat: -4.0 },
      { u: 0.55, lat: 4.0 },
      { u: 0.65, lat: -13.0 },
      { u: 0.67, lat: 13.0 },
      { u: 0.80, lat: 0 },
      { u: 0.93, lat: 0 }
    ],
    itemRows: [0.06, 0.34, 0.50, 0.66, 0.82, 0.94]
  },
  {
    // MIDNIGHT CARNIVAL (replaced Atlantis Hydro-Tube; original archived in archive/retired-tracks.js)
    // A fairground at night. Signature: everything pulses to the beat. Boost pads show a shrinking
    // ring that lands exactly on the beat; hit a pad on the beat for a bigger boost and chain
    // on-beat pads down the midway for combos. Off-beat pads still give a normal boost.
    id: 'carnival',
    flyoverShots: [{ kind: 'chase', u: 0.03 }, { kind: 'side', u: 0.69, side: 1 }], // pre-race flyover signature shots
    issueNum: 7,
    coverTitle: 'MIDNIGHT CARNIVAL',
    coverSub: 'BEAT-SYNC BOOSTS',
    bannerTitle: 'MIDNIGHT CARNIVAL GP',
    mapTitle: 'CARNIVAL',
    theme: 'carnival',
    mechanicLabel: '🎡 ON THE BEAT',
    mechanicHint: 'HIT PADS ON THE BEAT • CHAIN COMBOS',
    width: 28,
    samples: 560,
    fogColor: 0x140a2a,
    fogDensity: 0.0008,
    abyssColor: 0x0b0718,
    splits: [],
    openDropZones: [],
    // Beat grid from the shared race clock (130 BPM). The carnival music is scheduled on this clock.
    beat: { bpm: 130, windowSec: 0.1, comboGapSec: 1.6 },
    infieldCenter: [178, 85],
    controlPoints: [
      new THREE.Vector3(0, 16, 253),
      new THREE.Vector3(0, 16, 190),
      new THREE.Vector3(0, 20, 130),
      new THREE.Vector3(0, 16, 70),
      new THREE.Vector3(0, 20, 10),
      new THREE.Vector3(0, 16, -55),
      new THREE.Vector3(46, 17, -253),
      new THREE.Vector3(125, 18, -310),
      new THREE.Vector3(210, 18, -265),
      new THREE.Vector3(285, 18, -335),
      new THREE.Vector3(368, 18, -299),
      new THREE.Vector3(425, 17, -210),
      new THREE.Vector3(385, 17, -125),
      new THREE.Vector3(450, 17, -50),
      new THREE.Vector3(403, 16, 40),
      new THREE.Vector3(300, 16, 60),
      new THREE.Vector3(285, 16, 140),
      new THREE.Vector3(215, 19, 205),
      new THREE.Vector3(265, 24, 290),
      new THREE.Vector3(299, 30, 380),
      new THREE.Vector3(255, 31, 465),
      new THREE.Vector3(165, 26, 450),
      new THREE.Vector3(80, 20, 515),
      new THREE.Vector3(-20, 17, 500),
      new THREE.Vector3(-69, 16, 414)
    ],
    boostPads: [
      // Midway rhythm chain A (one beat apart at boosted speed)
      { u: 0.0478, lat: 0 },
      { u: 0.0617, lat: 0 },
      { u: 0.0754, lat: 0 },
      // Midway rhythm chain B, on the other lane
      { u: 0.1099, lat: -6 },
      { u: 0.1237, lat: -6 },
      { u: 0.1375, lat: -6 },
      { u: 0.3276, lat: 3 },
      { u: 0.4769, lat: -3 },
      { u: 0.8204, lat: 0 },
      { u: 0.866, lat: 4 }
    ],
    itemRows: [0.0287, 0.199, 0.3842, 0.5852, 0.728, 0.9344]
  },
  {
    // UPDRAFT CANYON (replaced Themyscira Sky-Arena; original archived in archive/retired-tracks.js)
    // Sunset red-rock canyon. Signature: thermal updraft columns. Drive into a column and your car
    // rides a smooth arc up into the air (tethered to the road, so you can never fly off it) and
    // back down; steer through the floating gold rings on the way for nitro.
    id: 'canyon',
    flyoverShots: [{ kind: 'chase', u: 0.115 }, { kind: 'side', u: 0.262, side: -1 }], // pre-race flyover signature shots
    issueNum: 8,
    coverTitle: 'UPDRAFT CANYON',
    coverSub: 'THERMAL GLIDES',
    bannerTitle: 'UPDRAFT CANYON GP',
    mapTitle: 'CANYON',
    theme: 'canyon',
    mechanicLabel: '🌪 UPDRAFTS',
    mechanicHint: 'RIDE THE WIND • FLY THROUGH RINGS',
    width: 28,
    samples: 600,
    fogColor: 0x3a1e2a,
    fogDensity: 0.0009,
    abyssColor: 0x3b2418,
    splits: [],
    openDropZones: [],
    // Thermal columns: enter within halfW of lat at u, ride an arc of spanU (track fraction) peaking
    // at height metres. Rings sit on the arc at the given fractions / lateral offsets.
    thermals: [
      { u: 0.0354, lat: 0, halfW: 6, spanU: 0.0486, height: 13, rings: [[0.3, 0], [0.5, 6], [0.72, -3]] },
      { u: 0.2731, lat: -5, halfW: 6, spanU: 0.0605, height: 12, rings: [[0.3, -5], [0.5, 1], [0.72, 5]] },
      { u: 0.5564, lat: 4, halfW: 6, spanU: 0.0439, height: 12, rings: [[0.3, 4], [0.5, -2], [0.72, -6]] },
      { u: 0.7389, lat: 0, halfW: 6, spanU: 0.0407, height: 14, rings: [[0.3, 0], [0.5, -6], [0.72, 2]] }
    ],
    controlPoints: [
      new THREE.Vector3(0, 46, 250),
      new THREE.Vector3(0, 46, -40),
      new THREE.Vector3(50, 40, -130),
      new THREE.Vector3(0, 33, -210),
      new THREE.Vector3(-50, 25, -280),
      new THREE.Vector3(-190, 14, -380),
      new THREE.Vector3(-290, 10, -330),
      new THREE.Vector3(-380, 12, -410),
      new THREE.Vector3(-500, 22, -300),
      new THREE.Vector3(-440, 32, -200),
      new THREE.Vector3(-520, 40, -110),
      new THREE.Vector3(-470, 42, -30),
      new THREE.Vector3(-330, 30, 40),
      new THREE.Vector3(-260, 17, 190),
      new THREE.Vector3(-340, 14, 280),
      new THREE.Vector3(-300, 20, 370),
      new THREE.Vector3(-190, 32, 480),
      new THREE.Vector3(-100, 38, 450),
      new THREE.Vector3(-10, 42, 520),
      new THREE.Vector3(120, 46, 470),
      new THREE.Vector3(160, 46, 380),
      new THREE.Vector3(110, 46, 320)
    ],
    boostPads: [
      { u: 0.1227, lat: 0 },
      { u: 0.2161, lat: 4 },
      { u: 0.467, lat: -4 },
      { u: 0.6539, lat: 0 },
      { u: 0.8771, lat: 0 }
    ],
    itemRows: [0.1132, 0.247, 0.4167, 0.6396, 0.8499, 0.9649]
  },
  {
    id: 'foundry',
    issueNum: 9,
    coverTitle: 'CROSSFIRE FOUNDRY',
    coverSub: 'BRAIDED JUMPS & CRUSHERS',
    bannerTitle: 'CROSSFIRE FOUNDRY GP',
    mapTitle: 'FOUNDRY',
    theme: 'foundry',
    mechanicLabel: '⚙ CROSSFIRE JUMPS',
    mechanicHint: 'LINE UP STRAIGHT • PICK THE SAFE PISTON SIDE',
    allowCrestAirtime: false,
    width: 28,
    samples: 700,
    fogColor: 0x1a0907,
    fogDensity: 0.00085,
    abyssColor: 0x2a0a04,
    splits: [],
    openDropZones: [],
    // Track fractions below are re-derived from the trefoil layout (tests/foundry.test.js checks them).
    // Each jump: the road is missing over the lower strand between gapStart and gapEnd; every car
    // rides a tethered arc from takeoffU to landU.
    crossoverJumps: [
      { takeoffU: 0.136, landU: 0.183, height: 7.5, gapStart: 0.148, gapEnd: 0.170 },
      { takeoffU: 0.470, landU: 0.516, height: 7.5, gapStart: 0.482, gapEnd: 0.503 },
      { takeoffU: 0.803, landU: 0.850, height: 7.5, gapStart: 0.815, gapEnd: 0.837 }
    ],
    // Crushers on the 2nd and 3rd landings: each covers one half of the road and they alternate
    pistons: [
      { start: 0.514, end: 0.530, side: -1, period: 3.2, offset: 0.0 },
      { start: 0.514, end: 0.530, side: 1, period: 3.2, offset: 1.6 },
      { start: 0.848, end: 0.864, side: 1, period: 2.8, offset: 0.4 },
      { start: 0.848, end: 0.864, side: -1, period: 2.8, offset: 1.8 }
    ],
    conveyors: [
      { start: 0.29, end: 0.335, dir: 1, strength: 6.0 },
      { start: 0.625, end: 0.67, dir: -1, strength: 6.0 }
    ],
    // Slag on the outside of the three lobe corners (outside is -lat on this layout)
    slagStrips: [
      { start: 0.021, end: 0.081, side: -1, width: 5.0 },
      { start: 0.355, end: 0.415, side: -1, width: 5.0 },
      { start: 0.689, end: 0.749, side: -1, width: 5.0 }
    ],
    flyoverShots: [
      { kind: 'orbit', center: { x: 0, y: 30, z: 0 }, radius: 330, height: 120, sweep: 1.1 },
      { kind: 'side', u: 0.462, side: 1 }
    ],
    // Trefoil knot: the road crosses itself 3 times, alternating over / under (y 22 low, 38 high)
    controlPoints: (() => {
      const pts = [];
      const S = 95, A = 11, n = 30, t0 = 0.777 * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const t = (k / n) * Math.PI * 2 + t0;
        pts.push(new THREE.Vector3(
          (Math.sin(t) + 2 * Math.sin(2 * t)) * S,
          30 - A * Math.sin(3 * t),
          (Math.cos(t) - 2 * Math.cos(2 * t)) * S
        ));
      }
      return pts;
    })(),
    boostPads: [
      { u: 0.115, lat: 0 },
      { u: 0.45,  lat: 0 },
      { u: 0.60,  lat: 4 },
      { u: 0.785, lat: 0 },
      { u: 0.95,  lat: -4 }
    ],
    itemRows: [0.09, 0.25, 0.42, 0.56, 0.66, 0.90]
  },
  {
    id: 'speedforce',
    issueNum: 10,
    coverTitle: 'SPEED FORCE RING',
    coverSub: 'x5 FLOW & DRAFTING',
    bannerTitle: 'SPEED FORCE RING GP',
    mapTitle: 'SPEED FORCE',
    theme: 'speedforce',
    mechanicLabel: '⚡ SPEED FLOW',
    mechanicHint: 'CHAIN GATES FOR x5 SPEED',
    maxLightningChain: 5,
    hasLightningWake: true,
    width: 28,
    samples: 600,
    fogColor: 0x26040c,
    fogDensity: 0.00078,
    abyssColor: 0x120206,
    lightningGates: [
      { u: 0.09, lat:  0.0 },
      { u: 0.14, lat: -5.0 },
      { u: 0.19, lat:  5.0 },
      { u: 0.36, lat:  0.0 },
      { u: 0.41, lat:  5.5 },
      { u: 0.46, lat: -5.5 },
      { u: 0.68, lat:  0.0 },
      { u: 0.73, lat: -5.0 },
      { u: 0.78, lat:  5.0 },
      { u: 0.88, lat:  0.0 }
    ],
    splits: [
      { start: 0.51, end: 0.62, maxGap: 5.8, extraOut: 12.2, leftElev: 4.5, rightElev: -4.0 }
    ],
    openDropZones: [
      { start: 0.50, end: 0.63 }
    ],
    controlPoints: [
      new THREE.Vector3(0, 30, 130),
      new THREE.Vector3(0, 30, -90),
      new THREE.Vector3(35, 36, -280),
      new THREE.Vector3(170, 48, -395),
      new THREE.Vector3(350, 56, -390),
      new THREE.Vector3(490, 44, -265),
      new THREE.Vector3(515, 28, -85),
      new THREE.Vector3(395, 24, 55),
      new THREE.Vector3(280, 32, 135),
      new THREE.Vector3(375, 44, 285),
      new THREE.Vector3(270, 50, 415),
      new THREE.Vector3(90, 40, 445),
      new THREE.Vector3(-95, 28, 405),
      new THREE.Vector3(-250, 36, 315),
      new THREE.Vector3(-295, 46, 175),
      new THREE.Vector3(-205, 38, 95),
      new THREE.Vector3(-115, 32, 200),
      new THREE.Vector3(-30, 30, 245)
    ],
    boostPads: [
      { u: 0.04, lat: 0 },
      { u: 0.27, lat: 0 },
      { u: 0.56, lat: -13.5 },
      { u: 0.57, lat: 13.5 },
      { u: 0.83, lat: 0 },
      { u: 0.94, lat: 0 }
    ],
    itemRows: [0.11, 0.30, 0.585, 0.72, 0.90]
  },
  {
    // GALACTIC WARPWAY (back from the archive in Storm Coast's Cosmic Cup slot, 2026-12; Storm Coast
    // is archived in archive/retired-tracks.js). Four floating streets joined by portals: pick a
    // cyan or gold portal at each street's end; street 2 is driven upside down.
    id: 'space',
    issueNum: 11,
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
    // CLOCKTOWER HARBOUR (replaced Watchtower Finale; original archived in archive/retired-tracks.js)
    // A dusk harbour loop. Signature: a timed drawbridge on the canal crossing. The high bridge road
    // (left fork) carries two boost pads; when the clocktower runs out of green, bollards rise and
    // funnel everyone onto the low quay road (right fork) while the bridge leaves lift.
    id: 'harbour',
    issueNum: 12,
    coverTitle: 'CLOCKTOWER HARBOUR',
    coverSub: 'TIMED DRAWBRIDGE',
    bannerTitle: 'CLOCKTOWER HARBOUR GP',
    mapTitle: 'HARBOUR',
    theme: 'harbour',
    mechanicLabel: '🕰 DRAWBRIDGE',
    mechanicHint: 'BEAT THE CLOCK • TAKE THE BRIDGE',
    width: 28,
    samples: 640,
    fogColor: 0x241a3a,
    fogDensity: 0.00085,
    abyssColor: 0x06232e,
    splits: [
      { start: 0.5628, end: 0.6401, maxGap: 6.0, extraOut: 12.0, leftElev: 5.5, rightElev: -3.5 }
    ],
    openDropZones: [],
    // Timed bascule bridge over the canal on the LEFT fork of split 0 (times in seconds of race clock)
    drawbridge: {
      splitIdx: 0,
      funnelStartU: 0.5412,
      armU: 0.5568,
      gateEndU: 0.5808,     // keep guiding until the forks have fully separated
      gapU: 0.6014,
      gapHalfU: 0.0074,
      period: 16,
      warnAt: 7.0,
      armDownAt: 8.0,
      armMoveDur: 0.8,
      leavesUpAt: 9.0,
      leafMoveDur: 1.4,
      leavesDownAt: 11.6,
      armUpAt: 13.2,
    },
    controlPoints: [
      new THREE.Vector3(0, 16, 240),
      new THREE.Vector3(0, 16, -40),
      new THREE.Vector3(45, 17, -125),
      new THREE.Vector3(0, 18, -210),
      new THREE.Vector3(45, 19, -300),
      new THREE.Vector3(170, 22, -340),
      new THREE.Vector3(210, 24, -450),
      new THREE.Vector3(310, 25, -510),
      new THREE.Vector3(395, 26, -465),
      new THREE.Vector3(480, 27, -495),
      new THREE.Vector3(580, 31, -340),
      new THREE.Vector3(610, 36, -140),
      new THREE.Vector3(510, 40, 30),
      new THREE.Vector3(320, 40, 70),
      new THREE.Vector3(150, 37, 120),
      new THREE.Vector3(170, 25, 300),
      new THREE.Vector3(270, 18, 390),
      new THREE.Vector3(210, 19, 480),
      new THREE.Vector3(110, 18, 450),
      new THREE.Vector3(30, 17, 530),
      new THREE.Vector3(-85, 17, 500),
      new THREE.Vector3(-80, 16, 410),
      new THREE.Vector3(-60, 16, 330)
    ],
    boostPads: [
      { u: 0.0515, lat: 0 },
      { u: 0.242, lat: -4.0 },
      { u: 0.4048, lat: 4.0 },
      { u: 0.5859, lat: -16 },   // High bridge road reward (before the leaves)
      { u: 0.6203, lat: -16 },   // High bridge road reward (after the leaves)
      { u: 0.7283, lat: 0 },
      { u: 0.938, lat: 0 }
    ],
    itemRows: [0.0685, 0.2739, 0.447, 0.524, 0.6967, 0.8946]
  },
  {
    id: 'blackhole',
    issueNum: 13,
    coverTitle: 'EVENT HORIZON',
    coverSub: 'BLACK HOLE SPIRAL',
    bannerTitle: 'EVENT HORIZON GP',
    mapTitle: 'EVENT HORIZON',
    theme: 'blackhole',
    mechanicLabel: '🌀 BLACK HOLE',
    mechanicHint: 'WATCH FOR TIME DILATION',
    width: 28,
    samples: 700,
    fogColor: 0x1d0c38,
    fogDensity: 0.00052,
    abyssColor: 0x2a1052,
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
    itemRows: [0.09, 0.24, 0.44, 0.66, 0.78, 0.91]
  },
  (() => {
    // Ring roads round eight small planets, joined by jumps (layout math: utils/asteroidRingMath.js)
    const lay = buildRingLayout();
    const arcAt = (pl, f) => +(pl.arc.start + (pl.arc.end - pl.arc.start) * f).toFixed(4);
    const outer = lay.planets.filter((pl) => pl.outer);
    return {
      id: 'asteroids',
      issueNum: 14,
      coverTitle: 'ASTEROID SLALOM',
      coverSub: 'RING ROADS & JUMPS',
      bannerTitle: 'ASTEROID SLALOM GP',
      mapTitle: 'ASTEROID SLALOM',
      theme: 'asteroids',
      mechanicLabel: '☄ RING RUN',
      mechanicHint: 'RIDE THE RINGS • JUMP THE GAPS',
      hasPlanetGravityApex: true,
      width: 28,
      samples: 640,
      fogColor: 0x050e24,
      fogDensity: 0.00048,
      abyssColor: 0x020612,
      // Planets (centre, size, colours) and the u-range of road on each one's ring, for the decor
      ringPlanets: lay.planets.map((pl) => ({
        name: pl.name, x: pl.x, y: pl.y, z: pl.z, r: pl.r, col: pl.col, em: pl.em, ring: pl.ring,
        side: pl.s, arc: pl.arc
      })),
      // The road stops between rings: every car flies the gap on a real gravity arc
      crossoverJumps: lay.jumps.map(({ takeoffU, landU, height, gapStart, gapEnd }) => ({ takeoffU, landU, height, gapStart, gapEnd })),
      rollingAsteroids: outer.map((pl, k) => ({ u: arcAt(pl, 0.55), speed: 1.35 + 0.1 * k, amp: 9.2, phase: 1.3 * k })),
      splits: [],
      openDropZones: [],
      // Slalom: every ring bends the other way. Drifting round a planet (it's on the inside of the
      // bend) awards Nitro + a speed kick.
      driftZones: lay.planets.map((pl) => ({
        start: arcAt(pl, 0.12), end: arcAt(pl, 0.88), side: pl.s, label: `${pl.name} RING SLALOM`
      })),
      controlPoints: lay.points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
      boostPads: [
        // A kick into every jump, and one on the apex of each big outer ring (on the planet side)
        ...lay.jumps.map((j) => ({ u: +(j.takeoffU - 0.006).toFixed(4), lat: 0 })),
        ...outer.map((pl) => ({ u: arcAt(pl, 0.4), lat: pl.s * 6 }))
      ],
      itemRows: lay.planets.map((pl) => arcAt(pl, pl.outer ? 0.75 : 0.5)),
      flyoverShots: [
        { kind: 'side', u: +(lay.jumps[0].takeoffU - 0.01).toFixed(4), side: -1 },
        { kind: 'chase', u: arcAt(lay.planets[2], 0.2) }
      ]
    };
  })(),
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
    samples: 1050,
    // These were missing, so the ground under the forks rendered pure black (the "black puddle")
    fogColor: 0x12062a,
    fogDensity: 0.0005,
    abyssColor: 0x2a094f,
    // 4 Seamless Connected Track Branches (acting directly as regular track forks — zero mode switches!)
    splits: [
      { start: 0.27, end: 0.38, maxGap: 5.0, extraOut: 11.4, leftElev: 0.0, rightElev: 1.8 },
      { start: 0.41, end: 0.51, maxGap: 5.0, extraOut: 11.4, leftElev: 1.8, rightElev: 0.0 },
      { start: 0.74, end: 0.83, maxGap: 5.0, extraOut: 11.4, leftElev: 0.0, rightElev: 1.8 },
      { start: 0.86, end: 0.94, maxGap: 4.8, extraOut: 1.0, leftElev: 1.8, rightElev: 0.0 } // narrow: sits on a ~27 m hairpin
    ],
    openDropZones: [],
    // Two smooth 360° Forward Corkscrew Barrel-Twists inside the Wormhole, plus a full roll on
    // every fork: both branches spin round the shared centre line together (a double helix).
    // Each fork roll sits inside the part of the split where the decks are fully apart
    // (22%..78% of the split), so the decks separate flat, roll 360°, and merge flat.
    corkscrewTwistZones: [
      { start: 0.07, end: 0.24, turns: 1 },
      { start: 0.2942, end: 0.3558, turns: -1 },
      { start: 0.4320, end: 0.4880, turns: 1 },
      { start: 0.55, end: 0.72, turns: -1 },
      { start: 0.7598, end: 0.8102, turns: 1 },
      { start: 0.8776, end: 0.9224, turns: -1 }
    ],
    // Laid out 1.6x the original size (2026-12) so every corkscrew, fork roll included, runs much
    // longer: x/z scaled about the origin, heights about y = 34 (the slopes stay the same).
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
    ].map((p) => new THREE.Vector3(p.x * 1.6, 34 + (p.y - 34) * 1.6, p.z * 1.6)),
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
      { u: 0.925, lat: -9.9 }, // after the hairpin, not on its entry
      { u: 0.925, lat:  9.9 },
      { u: 0.96, lat: 0 }
    ],
    itemRows: [0.06, 0.32, 0.475, 0.53, 0.78, 0.90, 0.945]
  },
  {
    id: 'dreadnought',
    issueNum: 16,
    coverTitle: 'DREADNOUGHT RUN',
    coverSub: 'BLAST DOORS & ZERO-G',
    bannerTitle: 'DREADNOUGHT RUN GP',
    mapTitle: 'DREADNOUGHT',
    theme: 'starbattle',
    mechanicLabel: '🚨 RED ALERT',
    mechanicHint: 'BEAT THE BLAST DOORS • SINGLE FILE WHEN WALLS CLOSE',
    width: 28,
    samples: 640,
    fogColor: 0x0a071c,
    fogDensity: 0.00050,
    abyssColor: 0x040510,
    // Track fractions are re-derived from the layout (tests/dreadnought.test.js checks them).
    // The grid, start straight and first sector (control points 0-2 and the last one) are the
    // same as Star-Fleet Clash had; features there keep their old world positions.
    splits: [
      { start: 0.235, end: 0.32, maxGap: 5.0, extraOut: 12.5, leftElev: 0, rightElev: 0 },
      { start: 0.68, end: 0.765, maxGap: 5.0, extraOut: 12.5, leftElev: 0, rightElev: 0 }
    ],
    openDropZones: [],
    dreadnought: {
      hull: { start: 0.215, end: 0.795 },
      hangar: { start: 0.45, end: 0.52 },
      zeroG: { start: 0.55, end: 0.66 },
      // Express corridor behind a blast door (with mag-rails: faster) vs an always-open service lane
      doors: [
        { u: 0.262, splitIdx: 0, side: -1, period: 7.0, openFor: 3.6, warnFor: 1.5, offset: 0.0, railBonus: 12 },
        { u: 0.707, splitIdx: 1, side: 1, period: 7.5, openFor: 3.8, warnFor: 1.5, offset: 2.2, railBonus: 12 }
      ],
      trenchWalls: [
        { start: 0.36, end: 0.43, period: 9.0, offset: 1.0, openFor: 4.2, warnFor: 1.2, closedFor: 2.6, closedHalf: 3.0 }
      ]
    },
    // The escape: the road breaks off where the hull is blown open; every car rides the arc
    crossoverJumps: [
      { takeoffU: 0.80, landU: 0.846, height: 9, gapStart: 0.811, gapEnd: 0.832 }
    ],
    orbitalStrikes: [
      { u: 0.133, lat: -6.5, phase: 0.0, color: 0xff1744 },
      { u: 0.193, lat:  6.5, phase: 1.8, color: 0x00e5ff },
      { u: 0.885, lat:  0.0, phase: 0.7, color: 0xffab00 },
      { u: 0.925, lat: -6.5, phase: 2.3, color: 0x00e5ff }
    ],
    battleSweeps: [
      { u: 0.0905, speed: 1.55, amp: 9.2, phase: 0.0 },
      { u: 0.465, speed: 1.75, amp: 9.5, phase: 1.9 },
      { u: 0.50, speed: 1.65, amp: 9.2, phase: 3.4 },
      { u: 0.867, speed: 1.80, amp: 9.5, phase: 4.5 }
    ],
    flyoverShots: [
      { kind: 'chase', u: 0.225 },
      { kind: 'side', u: 0.79, side: 1 }
    ],
    controlPoints: [
      new THREE.Vector3(0,    44,  140),  // 0: Flagship Launch Deck (unchanged start)
      new THREE.Vector3(0,    44,  -50),  // 1: Fighter Trench Run (unchanged)
      new THREE.Vector3(55,   48, -210),  // 2: Cruiser Bow Sweep (unchanged)
      new THREE.Vector3(200,  54, -310),  // 3: Boarding the Dreadnought
      new THREE.Vector3(380,  56, -370),  // 4: Blast Door Fork #1
      new THREE.Vector3(560,  58, -330),
      new THREE.Vector3(660,  58, -180),  // 6: Closing Trench Walls
      new THREE.Vector3(665,  56,    0),
      new THREE.Vector3(610,  52,  150),  // 8: Hangar
      new THREE.Vector3(520,  50,  260),  // 9: Zero-G Engine Bay
      new THREE.Vector3(470,  50,  400),
      new THREE.Vector3(380,  52,  520),  // 11: Blast Door Fork #2
      new THREE.Vector3(240,  56,  560),  // 12: Escape through the hull breach
      new THREE.Vector3(110,  52,  470),
      new THREE.Vector3(15,   44,  295)   // Final run to the Launch Deck (unchanged)
    ],
    boostPads: [
      { u: 0.048, lat: 0 },
      { u: 0.2175, lat: 0 }, // no pads on the service lanes: the express corridor (behind the door) is the fast way
      { u: 0.952, lat: 0 }
    ],
    itemRows: [0.109, 0.28, 0.44, 0.60, 0.74, 0.93]
  }
];

// 4 CHAMPIONSHIP GRAND PRIXS (4 RACES EACH = ALL 16 TRACKS!) WITH CUSTOM COMIC SVG LOGOS
export const GRAND_PRIXS = [
  {
    id: 'justice',
    num: 1,
    name: 'JUSTICE CUP',
    difficultyLabel: 'NORMAL',
    aiSpeedScale: 0.98,
    aiCarTier: 0,
    courseIndices: [0, 1, 5, 6], // Metropolis, Fortress, Gotham Loop, Midnight Carnival
    unlocksGp: 1,
    unlocksCarTier: 1,
    unlockText: 'UNLOCKED: TITAN CUP + LEAGUE 2 CARS!',
    logoBg: '#10245e',
    logoSvg: `<svg class="gp-logo-svg" viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="10,8 54,8 60,24 32,58 4,24" fill="#ffea00" stroke="#05070f" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="15,14 49,14 53,24 32,49 11,24" fill="#ff1744" stroke="#05070f" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="35,17 20,34 31,34 26,46 44,28 33,28" fill="#00e5ff" stroke="#05070f" stroke-width="2.5" stroke-linejoin="round"/>
    </svg>`
  },
  {
    id: 'titan',
    num: 2,
    name: 'TITAN CUP',
    difficultyLabel: 'HARD',
    aiSpeedScale: 1.11,
    aiCarTier: 1,
    courseIndices: [3, 2, 7, 8], // Sky-Spire, Monorail Junction, Updraft Canyon, Crossfire Foundry
    unlocksGp: 2,
    unlocksCarTier: 2,
    unlockText: 'UNLOCKED: COSMIC CUP + LEAGUE 3 CARS!',
    logoBg: '#36101f',
    logoSvg: `<svg class="gp-logo-svg" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M8,46 L6,18 L20,28 L32,10 L44,28 L58,18 L56,46 Z" fill="#ffd740" stroke="#05070f" stroke-width="4" stroke-linejoin="round"/>
      <rect x="10" y="45" width="44" height="9" fill="#ff5722" stroke="#05070f" stroke-width="3.5"/>
      <polygon points="32,20 39,33 32,42 25,33" fill="#00e676" stroke="#05070f" stroke-width="2.8"/>
      <circle cx="17" cy="36" r="3.5" fill="#00e5ff" stroke="#05070f" stroke-width="2"/>
      <circle cx="47" cy="36" r="3.5" fill="#00e5ff" stroke="#05070f" stroke-width="2"/>
    </svg>`
  },
  {
    id: 'cosmic',
    num: 3,
    name: 'COSMIC CUP',
    difficultyLabel: 'MASTER',
    aiSpeedScale: 1.21,
    aiCarTier: 2,
    courseIndices: [4, 9, 10, 11], // Maelstrom, Speed Force, Storm Coast, Clocktower Harbour
    unlocksGp: 3,
    unlocksCarTier: 3,
    unlockText: 'UNLOCKED: INFINITY CUP + LEAGUE 4 CARS!',
    logoBg: '#1c0a3d',
    logoSvg: `<svg class="gp-logo-svg" viewBox="0 0 64 64" aria-hidden="true">
      <ellipse cx="32" cy="34" rx="27" ry="11" transform="rotate(-22 32 34)" fill="none" stroke="#00e5ff" stroke-width="5"/>
      <circle cx="32" cy="32" r="15" fill="#ff00a8" stroke="#05070f" stroke-width="3.8"/>
      <circle cx="28" cy="27" r="5" fill="#ffea00"/>
      <path d="M8,42 Q32,52 56,24" fill="none" stroke="#ffea00" stroke-width="3.5" stroke-linecap="round"/>
      <polygon points="52,10 54,15 59,16 55,19 56,24 52,21 48,24 49,19 45,16 50,15" fill="#fff4d6" stroke="#05070f" stroke-width="1.5"/>
    </svg>`
  },
  {
    id: 'infinity',
    num: 4,
    name: 'INFINITY CUP',
    difficultyLabel: 'COSMIC',
    aiSpeedScale: 1.27,
    aiCarTier: 3,
    courseIndices: [12, 13, 14, 15], // Event Horizon, Asteroid Slalom, Wormhole Corkscrew, Dreadnought Run
    unlocksGp: null,
    unlocksCarTier: 4,
    unlockText: 'ALL 4 CUPS WON! WIN A RACE WITH EVERY CAR FOR HYPERION PRIME',
    logoBg: '#120526',
    logoSvg: `<svg class="gp-logo-svg" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M5,24 L20,16 L24,32 L20,48 L5,40 L12,32 Z" fill="#00e5ff" stroke="#05070f" stroke-width="3" stroke-linejoin="round"/>
      <path d="M59,24 L44,16 L40,32 L44,48 L59,40 L52,32 Z" fill="#00e5ff" stroke="#05070f" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="32" cy="32" r="17" fill="#ffab00" stroke="#05070f" stroke-width="3.5"/>
      <circle cx="32" cy="32" r="12" fill="#ff1744" stroke="#05070f" stroke-width="2.5"/>
      <circle cx="32" cy="32" r="7.5" fill="#05070f" stroke="#ffea00" stroke-width="2.5"/>
      <ellipse cx="32" cy="32" rx="22" ry="6.5" transform="rotate(-18 32 32)" fill="none" stroke="#ffea00" stroke-width="2.8"/>
    </svg>`
  }
];
// Six-car races: points for 1st..6th
export const GP_POINTS_BY_RANK = [10, 7, 5, 3, 2, 1];

// BRIEF INTRO TRACK (First-time player onboarding: Forward -> Steer -> Nitro -> Gift Cubes -> Drift!)
export const INTRO_COURSE = {
  id: 'intro',
  isIntro: true,
  issueNum: 0,
  issueLabel: 'TRAINING',
  name: 'HERO PROVING GROUNDS',
  shortName: 'INTRO TRACK',
  coverTitle: 'HERO PROVING GROUNDS',
  coverSub: 'FIRST-TIME TRAINING TRACK',
  bannerTitle: 'HERO PROVING GROUNDS',
  mapTitle: 'INTRO TRACK',
  theme: 'metropolis',
  mechanicLabel: '★ TRAINING',
  mechanicHint: 'FOLLOW THE 5 DRIVING STEPS',
  width: 32,
  samples: 360,
  fogColor: 0x090d1e,
  fogDensity: 0.0011,
  abyssColor: 0x060918,
  allowCrestAirtime: false,
  splits: [],
  openDropZones: [],
  // Brief, smooth, wide scenic loop (~1,240m): straight launch -> gentle S-sweep -> Nitro runway -> Gift Cubes -> wide drifting curve
  controlPoints: [
    new THREE.Vector3(0, 16, 120),
    new THREE.Vector3(0, 16, -60),
    new THREE.Vector3(35, 18, -175),
    new THREE.Vector3(135, 20, -225),
    new THREE.Vector3(240, 18, -165),
    new THREE.Vector3(265, 16, -35),
    new THREE.Vector3(245, 16, 110),
    new THREE.Vector3(175, 18, 225),
    new THREE.Vector3(60, 18, 260),
    new THREE.Vector3(-10, 16, 205),
  ],
  boostPads: [
    { u: 0.28, lat: 0 },
    { u: 0.54, lat: 0 },
    { u: 0.86, lat: 0 },
  ],
  // Generous rows of ? Gift Cubes so players always have a row right ahead during Step 4
  itemRows: [0.16, 0.34, 0.50, 0.66, 0.82],
};

// Normalize canonical display fields on every course so menus, HUD, finish screen & a11y never see undefined
for (const c of COURSES) {
  if (!c.name) c.name = c.coverTitle || c.mapTitle || c.id;
  // One name per track everywhere players read it (menu tiles, cup lists, results, HUD, banner);
  // the minimap keeps its shorter mapTitle, which is always part of that name
  if (!c.shortName) c.shortName = c.coverTitle || c.mapTitle || c.id;
  if (!c.issueLabel) c.issueLabel = `ISSUE #${String(c.issueNum || 1).padStart(2, '0')}`;
}

