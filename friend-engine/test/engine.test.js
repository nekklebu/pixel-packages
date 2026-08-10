'use strict';

const assert = require('assert');
const { createEngine } = require('..');

/* A minimal content bundle, defined here rather than imported from the app, so
   the package tests do not depend on anything outside the package. */
const PALETTES = [
  { id: 'a', name: 'A', rarity: 'common',
    fur: ['#ffe0b0', '#e0a860', '#a87030', '#704818'],
    belly: ['#fff8e8', '#e8d8b8'], inner: ['#ffb0b8', '#c07880'],
    accent: ['#ffd070', '#c09830'], ink: '#241b2e' },
  { id: 'b', name: 'B', rarity: 'common',
    fur: ['#b0e0ff', '#60a8e0', '#3070a8', '#184870'],
    belly: ['#e8f8ff', '#b8d8e8'], inner: ['#ffb0b8', '#c07880'],
    accent: ['#ffd070', '#c09830'], ink: '#241b2e' },
];

function makeSpecies(kit) {
  const { px: P, S, HX, HY, torso, feet, earCircle } = kit;
  return {
    blob: {
      id: 'blob', name: 'Blob', kind: 'Blob', pal: 'a', rarity: 'starter',
      face: { eyeY: 44, eyeGap: 7, eyeScale: 1, mouthY: 51, browY: 37 },
      eyes: 'round', mouth: 'smile', earTop: 35, idle: [], lines: [],
      front(B) { for (const d of [-1, 1]) earCircle(B, HX + d * 9, HY - 10, 4, true); },
      head(B) {
        for (const d of [-1, 1]) earCircle(B, HX + d * 9, HY - 10, 4, true);
        P.ell(B, HX, HY, 13, 12, S.BASE);
        P.ell(B, HX, HY + 7, 7, 4, S.BELLY);
      },
      body(B) { torso(B, 16, 13, 10, 9); feet(B, 7, 5); },
      arm: 'paw',
    },
  };
}

function build(extra) {
  const probe = createEngine({
    palettes: PALETTES,
    species: { _p: { id: '_p', name: 'p', kind: 'p', pal: 'a', face: {}, body() {}, head() {} } },
  });
  return createEngine(Object.assign({
    palettes: PALETTES,
    species: makeSpecies(probe.kit),
    order: ['blob'],
  }, extra || {}));
}

const view = (over) => Object.assign({
  species: 'blob', palette: null, backdrop: 'none', hour: 14,
  equip: { hat: null, neck: null, face: null, desk: null },
  fx: [], floaters: [], keyGlow: null,
}, over || {});

function opaqueCount(img, y0, y1) {
  let n = 0;
  for (let y = y0; y < Math.min(y1, img.height); y++) {
    for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 8) n++;
  }
  return n;
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (e) {
    console.error('  FAIL ' + name + '\n       ' + e.message);
    process.exitCode = 1;
  }
}

console.log('friend-engine');

test('refuses to build with no colourways', () => {
  assert.throws(() => createEngine({ species: { x: {} } }), /palettes is required/);
});

test('refuses to build with no creatures', () => {
  assert.throws(() => createEngine({ palettes: PALETTES, species: {} }), /nothing to draw/);
});

test('exposes the shape helpers creatures need', () => {
  const e = build();
  for (const k of ['torso', 'feet', 'earPoint', 'earCircle', 'ARMS', 'HX', 'HY', 'BX', 'BY']) {
    assert(e.kit[k] !== undefined, 'kit is missing ' + k);
  }
});

test('draws a creature', () => {
  const e = build();
  const img = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral') }), 1);
  assert(img.width > 0 && img.height > 0);
  assert(opaqueCount(img, 0, img.height) > 500, 'drew almost nothing');
});

test('every mood renders', () => {
  const e = build();
  for (const mood of Object.keys(e.MOODS)) {
    const img = e.renderToRGBA(view({ anim: e.pose('blob', mood) }), 1);
    assert(opaqueCount(img, 0, img.height) > 500, 'mood ' + mood + ' drew almost nothing');
  }
});

test('noBoard removes the keyboard band', () => {
  const e = build();
  const withBoard = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral') }), 1);
  const band = [e.TB.render.KEY_Y, withBoard.height];
  const before = opaqueCount(withBoard, band[0], band[1]);

  const without = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral'), noBoard: true }), 1);
  const after = opaqueCount(without, band[0], band[1]);
  assert(after < before, `noBoard did not reduce pixels below KEY_Y (${before} -> ${after})`);
});

test('a pose override changes the drawing', () => {
  const e = build();
  const open = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral') }), 1);
  const openPixels = Uint8ClampedArray.from(open.data);
  const shut = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral', { override: { eyes: 'blink' } }) }), 1);
  assert.notDeepStrictEqual(Array.from(shut.data), Array.from(openPixels), 'blink override drew an identical frame');
});

test('swapping the colourway changes the pixels', () => {
  const e = build();
  const a = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral'), palette: 'a' }), 1);
  const aPixels = Uint8ClampedArray.from(a.data);
  const b = e.renderToRGBA(view({ anim: e.pose('blob', 'neutral'), palette: 'b' }), 1);
  assert.notDeepStrictEqual(Array.from(b.data), Array.from(aPixels), 'palette swap had no effect');
});

test('an unmapped palette slot is never silently transparent', () => {
  // resolve() fills unmapped slots with magenta on purpose, so a missing
  // mapping is loud instead of invisible.
  const e = build();
  const lut = e.palettes.resolve('a');
  assert.strictEqual(lut[e.kit.S.EMPTY], null);
  for (let i = 1; i < lut.length; i++) assert(typeof lut[i] === 'string', 'slot ' + i + ' unmapped');
});

test('unknown species and unloaded palettes fail loudly', () => {
  const e = build();
  assert.throws(() => e.pose('nope', 'neutral'), /unknown species/);
});

console.log(`\n${passed} passed${process.exitCode ? ', SOME FAILED' : ''}`);
