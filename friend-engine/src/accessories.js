/* VENDORED from typagotchi src/js/art/accessories.js -- do not edit here.
   Mechanism only: the content tables were cut out for host injection.
   Re-sync with: node tools/extract.js                                      */
/* =============================================================
   accessories.js — hats, neckwear, eyewear, desk clutter
   -------------------------------------------------------------
   Drawn with the same shape DSL + auto outline/shade as the
   creatures, so a crown reads as part of the same set on all ten
   animals. Each item carries its own colour LUT, which is what
   lets two differently-dyed items share a frame.
   ============================================================= */
module.exports = function install(TB) {
  'use strict';
  const P = TB.px, S = P.S;
  const HX = 34, HY = 44, BX = 34, BY = 68;
  const HEAD_TOP = HY - 12;
  const PW = 80, PH = 88;

  /* colour presets — items reference these by name */
  const DYE = {
    red: { cloth: '#e0576b', clothD: '#a8384c', cloth2: '#ffd27a', cloth2D: '#c99a3f' },
    blue: { cloth: '#5b8fd6', clothD: '#3a5f9c', cloth2: '#a8d4ff', cloth2D: '#6f9ccc' },
    green: { cloth: '#6fc470', clothD: '#42904a', cloth2: '#ffe08a', cloth2D: '#c9a13f' },
    purple: { cloth: '#9b7fd6', clothD: '#6a52a0', cloth2: '#ffd27a', cloth2D: '#c99a3f' },
    pink: { cloth: '#ff9dc0', clothD: '#cc6d92', cloth2: '#fff0f6', cloth2D: '#d9c2cc' },
    black: { cloth: '#3a3550', clothD: '#221f33', cloth2: '#6f6a8f', cloth2D: '#4a4666' },
    cream: { cloth: '#fff0d6', clothD: '#d6c3a5', cloth2: '#e0576b', cloth2D: '#a8384c' },
    gold: { cloth: '#ffd970', clothD: '#c99a2f', cloth2: '#fff3c4', cloth2D: '#e0c98f' },
    teal: { cloth: '#5fd6c2', clothD: '#33998a', cloth2: '#fff0d6', cloth2D: '#d6c3a5' },
    orange: { cloth: '#ff9a52', clothD: '#c96a25', cloth2: '#fff0d6', cloth2D: '#d6c3a5' },
  };

  function lutFor(dye, extra) {
    const d = DYE[dye] || DYE.red;
    const o = Object.assign({}, d, extra || {});
    const lut = TB.palettes.resolve('cloud', o);
    lut[S.OUTLINE] = (extra && extra.outline) || '#241b2e';
    return lut;
  }

  /* --------------------------------------------------------------
     HEADWEAR
     -------------------------------------------------------------- */
  /* Accessory tables -- injected by the host via createEngine({accessories}). */
  const HATS = {}, NECKS = {}, FACES = {}, DESK = {};

  const REF = { crownY: 31, rx: 14, neckY: 55, eyeY: 45, eyeGap: 7 };
  const ANCHOR = { hat: 'crownY', neck: 'neckY' };

  /* Eyewear is left alone: every item in FACES already reads sp.face.eyeGap and
     sp.face.eyeY, so it has always placed itself per species. Re-anchoring it
     here moved it a second time — Pip's glasses ended up 11px above his eyes. */
  const SELF_PLACING = { face: true };


  /**
   * Move an item onto this head. Whole pixels, one axis, nothing else.
   *
   * An earlier version also scaled: horizontally by head width, vertically by
   * headroom. It fitted the bounding boxes and wrecked the art. Nearest-
   * neighbour resampling at 1.29x doubles some columns and drops others, so a
   * knitted brim came out with a two-pixel stripe in the middle of a one-pixel
   * rib, and squashing turned every beanie into a flat disc. Pixel art does not
   * survive non-integer scaling; Momo was the only one that looked right and
   * she was the only one not being resampled.
   *
   * So: translate only. An item that ends up a little narrow or a little wide
   * for a given head still reads as itself, which a distorted one does not.
   */
  function vspanOf(B) {
    let lo = 1e9, hi = -1;
    for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
      if (B.d[y * B.w + x] !== 0) { if (y < lo) lo = y; if (y > hi) hi = y; break; }
    }
    for (let y = B.h - 1; y >= 0; y--) { let f = false; for (let x = 0; x < B.w; x++) if (B.d[y * B.w + x] !== 0) { f = true; break; } if (f) { hi = y; break; } }
    return hi < 0 ? null : { lo: lo, hi: hi };
  }


  function fitToHead(B, sk, slot) {
    const key = ANCHOR[slot] || 'crownY';
    let dy = sk[key] - REF[key];

    /* Headwear hangs off the eye line, not the crown.

       Crown-anchoring looked obvious and was wrong. Ember, Waffles and Nori have
       8-11 rows between crown and eyes where Momo has 14, so a brim placed the
       same distance below the crown arrived several rows further down the face —
       across the eyes. Nori's hid her eyes completely. Measured from the eyes,
       every item keeps the spacing it was drawn with, and a daisy tucked beside
       Momo's eye stays beside everybody's.

       Pip is the exception: his eye bulges paint over headwear, so a hat cannot
       cover his eyes, and hanging his off the eye line would leave it floating
       well clear of the small head it belongs to. */
    if (slot === 'hat' && !sk.eyesOccluded) {
      dy = sk.eyeY - REF.eyeY;
      const s = vspanOf(B);
      // never lift a hat clean off the head — though a halo already floats on
      // Momo, and is left to carry on floating
      if (s && s.hi >= REF.crownY && s.hi + dy < sk.crownY + 1) dy = sk.crownY + 1 - s.hi;
    }
    if (dy === 0) return B;

    const out = P.Buf(B.w, B.h);
    for (let y = 0; y < B.h; y++) {
      const src = y - dy;
      if (src < 0 || src >= B.h) continue;
      out.d.set(B.d.subarray(src * B.w, (src + 1) * B.w), y * B.w);
    }
    return out;
  }

  function bake(item, sp, isDesk, sk, slot) {
    const B = isDesk ? P.Buf(24, 20) : P.Buf(PW, PH);
    item.draw(B, sp, 2);
    if (!item.noOutline) P.outline(B);
    P.shade(B, P.FUR_SHADE);
    // desk clutter sits on the table, not on anybody's head
    const fitted = (isDesk || !sk || item.noFit || SELF_PLACING[slot]) ? B : fitToHead(B, sk, slot);
    return { buf: fitted, lut: lutFor(item.dye) };
  }

  const SLOTS = { hat: HATS, neck: NECKS, face: FACES, desk: DESK };

  /** flat catalogue for the shop / collection screens */
  function catalogue() {
    const out = [];
    for (const slot in SLOTS) {
      for (const id in SLOTS[slot]) {
        const it = SLOTS[slot][id];
        out.push({ slot: slot, id: id, name: it.name, rarity: it.rarity || 'common', dye: it.dye, def: it });
      }
    }
    return out;
  }

  TB.acc = {
    HATS: HATS, NECKS: NECKS, FACES: FACES, DESK: DESK, SLOTS: SLOTS,
    DYE: DYE, lutFor: lutFor, bake: bake, catalogue: catalogue,
  };
};
