'use strict';
// ---------------------------------------------------------------------------
// Game data. Pen masses/lengths are approximate real-world figures for pens
// sold in India (rounded; they're meant to feel right, not be lab-accurate).
// Units: grams, centimetres.
// ---------------------------------------------------------------------------
const THICK = 1.3;   // pens are drawn (and collide) a bit thicker than real so they read on screen
const CATEGORIES = [
  { id: 'heavy', name: 'Heavyweight', sub: 'Metal & premium · 25–37 g',
    blurb: 'Dense steel and brass barrels. Slow to launch, but they bulldoze anything in their way.' },
  { id: 'medium', name: 'Middleweight', sub: 'Gel, roller & plastic-metal · 14–20 g',
    blurb: 'The all-rounders. Solid mass with decent speed — Pilot, Lamy, Parker.' },
  { id: 'light', name: 'Lightweight', sub: 'Fine-tip gel pens · 7–13 g',
    blurb: 'Nimble gel pens. Quick off the mark and easy to spin — but easy to shove around.' },
  { id: 'ball', name: 'Ball Pens', sub: 'Classroom ballpoints · 5–9 g',
    blurb: 'The everyday school weapon: Reynolds, Cello, Linc, Pilot. Cheap plastic, pure skill.' },
];

// round: 0 = hex/flat (doesn't roll), 1 = perfectly round (rolls sideways easily)
// grip : surface friction multiplier. bounce: restitution. com: COM shift toward the back end (cm)
function P(id, cat, brand, name, mass, len, dia, round, grip, bounce, com, look) {
  return { id, cat, brand, name, mass, len, dia, round, grip, bounce, com, look };
}
const PENS = [
  // ---- Heavyweight --------------------------------------------------------
  P('jotter', 'heavy', 'Parker', 'Jotter Stainless Steel CT', 25, 13.2, 1.1, .9, .78, .52, .5,
    { barrel: '#b8bdc3', nose: '#8d939a', cap: '#c5cad0', clip: '#e3e6ea', label: 'PARKER', lc: '#575c63', metal: true, button: true }),
  P('urban', 'heavy', 'Parker', 'Urban Muted Black CT', 27, 13.8, 1.1, .9, .8, .5, .5,
    { barrel: '#1f2226', nose: '#9aa0a6', cap: '#2b2e33', clip: '#c9ced3', grip: '#8e9399', gripLen: .14, label: 'URBAN', lc: '#aab0b6', metal: true, button: true }),
  P('cross', 'heavy', 'Cross', 'Classic Century Chrome', 28, 13.6, 1.0, 1, .72, .55, .3,
    { barrel: '#cfd3d8', nose: '#b0b5bb', cap: '#d8dce1', bands: ['#c9a24a'], label: 'CROSS', lc: '#6b7078', metal: true }),
  P('lamystudio', 'heavy', 'Lamy', 'Studio Brushed Steel', 31, 14.0, 1.2, .95, .78, .5, .6,
    { barrel: '#8f959c', nose: '#6d7379', cap: '#a1a7ad', clip: '#d0d4d8', label: 'LAMY', lc: '#3d4147', metal: true }),
  P('waterman', 'heavy', 'Waterman', 'Hémisphère Mars Black GT', 32, 13.7, 1.15, 1, .7, .5, .5,
    { barrel: '#0e0f12', nose: '#c8a64a', cap: '#15161b', clip: '#c8a64a', bands: ['#c8a64a'], label: 'WATERMAN', lc: '#c8a64a', gloss: true }),
  P('montblanc', 'heavy', 'Montblanc', 'Meisterstück Classique', 37, 14.0, 1.35, 1, .68, .48, .6,
    { barrel: '#0b0b0d', nose: '#d4b25c', cap: '#0b0b0d', clip: '#d4b25c', bands: ['#d4b25c', '#d4b25c'], label: 'MONTBLANC', lc: '#d4b25c', gloss: true }),

  // ---- Middleweight -------------------------------------------------------
  P('g2', 'medium', 'Pilot', 'G-2 0.7 Gel', 16, 14.3, 1.1, .9, 1.15, .42, .2,
    { barrel: '#e4ecf4', trans: true, ink: '#1a1a22', nose: '#8d949b', cap: '#1a1a22', clip: '#1a1a22', grip: '#2a2a30', gripLen: .2, label: 'G-2', lc: '#1a1a22', button: true }),
  P('drgrip', 'medium', 'Pilot', 'Dr. Grip', 19, 14.0, 1.4, .95, 1.3, .4, .2,
    { barrel: '#2a56b0', nose: '#a7adb4', cap: '#d9dde2', clip: '#d9dde2', grip: '#1b1b1f', gripLen: .26, label: 'Dr. GRIP', lc: '#dce6ff', button: true }),
  P('frixion', 'medium', 'Pilot', 'Frixion Ball', 14, 14.4, 1.05, .9, 1.0, .4, .2,
    { barrel: '#eef0f3', trans: true, ink: '#1f3fae', nose: '#a0a6ad', cap: '#1f3fae', clip: '#1f3fae', grip: '#1f3fae', gripLen: .16, label: 'FRIXION', lc: '#1f3fae', button: true }),
  P('safari', 'medium', 'Lamy', 'Safari ABS', 17, 14.1, 1.2, .5, 1.0, .4, .2,
    { barrel: '#e53935', nose: '#4a4d52', cap: '#e53935', clip: '#d2d6da', hex: true, label: 'LAMY safari', lc: '#ffffff' }),
  P('vector', 'medium', 'Parker', 'Vector Standard CT', 20, 13.7, 1.1, .95, .9, .46, .4,
    { barrel: '#1d3f8f', nose: '#c4c9ce', cap: '#c4c9ce', clip: '#d9dde1', label: 'PARKER VECTOR', lc: '#d7e1ff', metal: false, gloss: true, button: true }),
  P('jetstream', 'medium', 'Uni-ball', 'Jetstream SXN-217', 15, 14.2, 1.15, .9, 1.1, .4, .2,
    { barrel: '#f2f3f5', nose: '#9ca2a9', cap: '#1d1d22', clip: '#1d1d22', grip: '#1d1d22', gripLen: .2, label: 'JETSTREAM', lc: '#1d1d22', button: true }),

  // ---- Lightweight --------------------------------------------------------
  P('v5', 'light', 'Pilot', 'V5 Hi-Tecpoint', 13, 14.4, 1.0, .9, 1.0, .42, .1,
    { barrel: '#cfe4f6', trans: true, ink: '#1e5bd6', nose: '#9ba3ab', cap: '#1c4ea0', clip: '#1c4ea0', grip: '#1c4ea0', gripLen: .15, label: 'HI-TECPOINT V5', lc: '#12376e' }),
  P('v7', 'light', 'Pilot', 'V7 Hi-Tecpoint', 13.5, 14.5, 1.0, .9, 1.0, .42, .1,
    { barrel: '#f1d9d9', trans: true, ink: '#d22e2e', nose: '#9ba3ab', cap: '#d22e2e', clip: '#d22e2e', grip: '#d22e2e', gripLen: .15, label: 'HI-TECPOINT V7', lc: '#8a1c1c' }),
  P('ubeye', 'light', 'Uni-ball', 'Eye Micro UB-150', 12.5, 14.0, 1.0, .9, 1.0, .42, .1,
    { barrel: '#e6e8ec', trans: true, ink: '#202024', nose: '#b0b5bb', cap: '#2a2a2e', clip: '#2a2a2e', grip: '#333', gripLen: .14, label: 'uni-ball eye', lc: '#33363b' }),
  P('signo', 'light', 'Uni-ball', 'Signo 307', 11.5, 14.1, 1.0, .9, 1.05, .4, .1,
    { barrel: '#f3f3f5', nose: '#aaaeb3', cap: '#1b1b1f', clip: '#bfc3c8', grip: '#1b1b1f', gripLen: .16, label: 'signo 0.7', lc: '#444', button: true }),
  P('energel', 'light', 'Pentel', 'EnerGel BL107', 11.5, 14.2, 1.0, .9, 1.25, .4, .1,
    { barrel: '#f2f4f7', nose: '#bcc1c6', cap: '#d9262c', clip: '#c92228', grip: '#d9262c', gripLen: .2, label: 'EnerGel', lc: '#d9262c' }),
  P('ocean', 'light', 'Linc', 'Ocean Gel', 8, 14.3, .95, .85, 1.0, .38, .1,
    { barrel: '#9fd0f0', trans: true, ink: '#2f6fe0', nose: '#2f6fe0', cap: '#2f6fe0', grip: '#2f6fe0', gripLen: .14, label: 'OCEAN GEL', lc: '#174a9c' }),
  P('racer', 'light', 'Reynolds', 'Racer Gel', 7, 14.5, .95, .8, 1.0, .38, .1,
    { barrel: '#f1f1f1', nose: '#e2382d', cap: '#e2382d', grip: '#e2382d', gripLen: .13, label: 'RACER GEL', lc: '#e2382d' }),

  // ---- Ball pens ----------------------------------------------------------
  P('r045', 'ball', 'Reynolds', '045 Carbure', 6, 14.0, .95, .55, 1.0, .36, .1,
    { barrel: '#f2f2f2', nose: '#1f5fbf', cap: '#1f5fbf', hex: true, label: 'REYNOLDS 045', lc: '#1f5fbf' }),
  P('trimax', 'ball', 'Reynolds', 'Trimax', 6.5, 14.2, .95, .35, 1.0, .36, .1,
    { barrel: '#eef2f6', nose: '#1ba37e', cap: '#1d4ed8', hex: true, label: 'TRIMAX', lc: '#1d4ed8' }),
  P('jetter', 'ball', 'Reynolds', 'Jetter', 5, 14.3, .9, .6, 1.0, .36, .1,
    { barrel: '#ffffff', nose: '#e0332b', cap: '#e0332b', hex: true, label: 'JETTER', lc: '#e0332b' }),
  P('butterflow', 'ball', 'Cello', 'Butterflow', 5.5, 14.5, .9, .8, 1.0, .36, .1,
    { barrel: '#ffffff', trans: true, ink: '#1d4ed8', nose: '#1d4ed8', cap: '#1d4ed8', label: 'butterflow', lc: '#1d4ed8' }),
  P('gripper', 'ball', 'Cello', 'Gripper', 8, 14.0, 1.05, .9, 1.3, .34, .1,
    { barrel: '#eaf2fb', nose: '#9aa3ad', cap: '#1d4ed8', grip: '#1d4ed8', gripLen: .24, label: 'GRIPPER', lc: '#1d4ed8' }),
  P('pentonic', 'ball', 'Linc', 'Pentonic', 7, 14.8, .9, .8, 1.0, .38, .1,
    { barrel: '#f4f4f4', trans: true, ink: '#222', nose: '#c5c9ce', cap: '#1a1a1a', clip: '#1a1a1a', label: 'PENTONIC', lc: '#222' }),
  P('bps', 'ball', 'Pilot', 'BP-S Fine Ball Point', 8.5, 14.6, 1.0, .9, 1.0, .38, .1,
    { barrel: '#f4f7fb', trans: true, ink: '#1c3f9e', nose: '#aeb4ba', cap: '#1c3f9e', clip: '#1c3f9e', grip: '#1c3f9e', gripLen: .14, label: 'PILOT BP-S', lc: '#1c3f9e', button: true }),
  P('easytouch', 'ball', 'Pilot', 'Easytouch', 8, 14.2, 1.0, .9, 1.0, .38, .1,
    { barrel: '#ffffff', nose: '#c0c5ca', cap: '#e8452c', clip: '#e8452c', grip: '#e8452c', gripLen: .14, label: 'EASYTOUCH', lc: '#e8452c', button: true }),
];
const PEN = Object.fromEntries(PENS.map(p => [p.id, p]));

// mu: sliding friction of a plastic/metal pen on the surface. w,h: playing top in cm.
const TABLES = [
  { id: 'school', name: 'Classroom Bench Desk', place: 'School', w: 67, h: 43, mu: .34, kind: 'wood',
    blurb: 'Scratched, varnished sheesham. Grippy — shots die quickly.', floor: ['#6d7468', '#656c60'] },
  { id: 'study', name: 'Study Table (Sunmica)', place: 'Home', w: 94, h: 55, mu: .28, kind: 'laminate',
    blurb: 'Smooth laminate top. Balanced and predictable.', floor: ['#8a7a66', '#82725e'] },
  { id: 'steel', name: 'Canteen Steel Table', place: 'Canteen', w: 86, h: 55, mu: .21, kind: 'steel',
    blurb: 'Brushed stainless. Slick — pens run long.', floor: ['#5d6368', '#555b60'] },
  { id: 'teak', name: 'Teak Dining Table', place: 'Dining room', w: 108, h: 65, mu: .26, kind: 'teak',
    blurb: 'Big polished teak. Lots of room, glossy finish.', floor: ['#4a3a30', '#42332a'] },
  { id: 'glass', name: 'Glass-top Centre Table', place: 'Living room', w: 86, h: 55, mu: .13, kind: 'glass',
    blurb: 'Ultra slippery glass. One wrong flick and you are off.', floor: ['#a89b88', '#a09380'] },
];
const TABLE = Object.fromEntries(TABLES.map(t => [t.id, t]));

const MOVES = [
  { id: 'normal', name: 'Normal Hit', icon: '👉', short: 'Straight flick',
    desc: 'A straight flick from where you grab the pen. Grab off-centre to add a little spin.' },
  { id: 'spin', name: 'Spin Hit', icon: '🌀', short: 'Spinning slide',
    desc: 'The pen spins like a top as it slides, sweeping with both ends. Grab left or right of the pen to pick the spin direction.' },
  { id: 'endspin', name: 'End Spin Hit', icon: '🔄', short: 'Pivot & swing',
    desc: 'Pin one end and swing the other like a bat. The end nearest your grab stays put.' },
  { id: 'middle', name: 'Middle Hit', icon: '🎯', short: 'Broadside slam',
    desc: 'The pen turns broadside and slams in with the middle of its barrel. Wide, forgiving contact.' },
  { id: 'long', name: 'Long Hit', icon: '🚀', short: 'Tip-first rocket',
    desc: 'The pen lines up tip-first and shoots down the table with extra power. Slightly less accurate.' },
];

const CPU_NAMES = ['Aarav', 'Rohan', 'Priya', 'Kabir', 'Ishaan', 'Meera', 'Arjun', 'Diya', 'Vihaan', 'Ananya', 'Rahul', 'Simran'];
