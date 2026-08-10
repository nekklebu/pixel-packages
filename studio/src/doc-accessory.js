/* =============================================================
   doc-accessory.js — the thing a hat is, while you are making it

   An accessory in accessories.js is:

     { name, rarity, dye, draw(B), aboveFront?, noFit?, noOutline? }

   ONE layer, and it is drawn in the CREATURE's coordinate space — the same
   80x88 buffer, positioned against HX / HEAD_TOP / HY — not on a little canvas
   of its own. `bake()` then outlines it, shades it, and fits it to whichever
   head is wearing it using that species' measured sockets.

   Which is why this document carries a GHOST: the head you are drawing onto,
   shown underneath. Drawing a hat against an empty grid is guesswork, and the
   thing you are fitting is exactly what you cannot see.

   COLOURS COME FROM A DYE, NOT FROM YOU
   ------------------------------------
   Paint CLOTH / CLOTH2 and their dark steps. A named dye maps them at draw
   time, so one hat exists in ten colourways and none of them is in the art.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S;

  const LAYERS = ['draw'];
  const LAYER_HELP = {
    draw: 'The flat shape. Outline and shading are added — unless you tick No outline.',
  };

  /* Desk clutter has its own small buffer; everything else is drawn at
     creature size because it has to line up with a head. */
  const SLOTS = ['hat', 'neck', 'face', 'desk'];
  const SIZE = { hat: [80, 88], neck: [80, 88], face: [80, 88], desk: [24, 20] };

  const PAINTS = [
    { slot: S.EMPTY, key: '.', name: 'Erase' },
    { slot: S.CLOTH, key: 'c', name: 'Cloth (main)' },
    { slot: S.CLOTHD, key: 'd', name: 'Cloth shadow' },
    { slot: S.CLOTH2, key: 'v', name: 'Cloth 2 (trim)' },
    { slot: S.CLOTH2D, key: 'f', name: 'Cloth 2 shadow' },
    { slot: S.METAL, key: 'm', name: 'Metal' },
    { slot: S.METALD, key: 'n', name: 'Metal dark' },
    { slot: S.ACCENT, key: 'a', name: 'Accent' },
    { slot: S.INK, key: 'e', name: 'Ink' },
    { slot: S.WHITE, key: 'w', name: 'White' },
    { slot: S.GLOW, key: 'g', name: 'Glow' },
  ];

  function dyes() { return Object.keys((TB.acc && TB.acc.DYE) || { red: 1 }); }

  function blank(slot) {
    slot = slot || 'hat';
    const [w, h] = SIZE[slot] || SIZE.hat;
    const layers = { draw: P.Buf(w, h) };
    return {
      v: 1,
      kindOf: 'accessory',
      id: 'newhat',
      name: 'New Accessory',
      slot: slot,
      rarity: 'common',
      dye: 'blue',
      aboveFront: false,
      noFit: false,
      noOutline: false,
      W: w, H: h,
      mirrorX: Math.round((TB.species && TB.species.HX) || w / 2),
      LAYERS, PAINTS, LAYER_HELP,
      layers,
      guides: guides(slot),
      ghost: null, ghostLut: null,
    };
  }

  /** The lines an accessory is positioned against. */
  function guides(slot) {
    const sp = TB.species;
    if (!sp || slot === 'desk') return [];
    const HEAD_TOP = sp.HY - 12;
    return [
      { y: HEAD_TOP, color: '#ffcf6b', label: 'head top' },
      { y: sp.HY, color: '#7ee0c0', label: 'head centre / eye line' },
      { y: sp.BY, color: '#8fb8ff', label: 'body centre' },
    ];
  }

  function stamp(dst, src) {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const v = src.d[y * src.w + x];
        if (v !== 0) P.set(dst, x, y, v);
      }
    }
  }

  /** The shape accessories.js bakes. */
  function toItem(doc) {
    const L = doc.layers.draw;
    const item = {
      name: doc.name,
      rarity: doc.rarity,
      dye: doc.dye,
      draw(B) { stamp(B, L); },
    };
    if (doc.aboveFront) item.aboveFront = true;
    if (doc.noFit) item.noFit = true;
    if (doc.noOutline) item.noOutline = true;
    return item;
  }

  /**
   * Start from an existing one.
   *
   * Runs its own draw into a bare buffer and stops before outline and shade —
   * lifting the finished sprite would hand back art with the rim-light burned
   * in, and the pipeline would shade it twice.
   */
  function fromItem(slot, id) {
    const table = TB.acc && TB.acc.SLOTS && TB.acc.SLOTS[slot];
    const src = table && table[id];
    if (!src) return null;
    const doc = blank(slot);
    doc.id = id;
    doc.name = src.name || id;
    doc.rarity = src.rarity || 'common';
    doc.dye = src.dye || 'blue';
    doc.aboveFront = !!src.aboveFront;
    doc.noFit = !!src.noFit;
    doc.noOutline = !!src.noOutline;
    try {
      /* Accessories receive (B, sp, scale) and a few adapt to the species they
         are worn by. A painted document is one drawing, so anything reading
         `sp` is flattened to how it looks on this creature. */
      src.draw(doc.layers.draw, TB.species.SPECIES[TB.species.ORDER[0]], 2);
    } catch (e) {
      doc.warning = `${id} could not be lifted: ${e.message}`;
    }
    if (!doc.warning && src.draw.length > 1) {
      doc.warning = `${id} adapts to the creature wearing it (its draw takes the species). `
        + 'A painted document holds one drawing, so saving would freeze it to one shape.';
    }
    return doc;
  }

  // ---- serialisation -------------------------------------------------
  function encode(doc) {
    const out = {};
    for (const k in doc) {
      if (k === 'layers' || k === 'guides' || k === 'ghost' || k === 'ghostLut'
        || k === 'LAYERS' || k === 'PAINTS' || k === 'LAYER_HELP') continue;
      out[k] = doc[k];
    }
    out.layers = { draw: P.toAscii(doc.layers.draw) };
    return out;
  }
  function decode(obj) {
    const doc = blank(obj.slot || 'hat');
    for (const k in obj) if (k !== 'layers') doc[k] = obj[k];
    doc.LAYERS = LAYERS; doc.PAINTS = PAINTS; doc.LAYER_HELP = LAYER_HELP;
    const txt = obj.layers && obj.layers.draw;
    if (txt) {
      const sp = P.sprite(txt, 'draw');
      const b = P.Buf(doc.W, doc.H);
      for (let y = 0; y < Math.min(sp.h, doc.H); y++) {
        for (let x = 0; x < Math.min(sp.w, doc.W); x++) b.d[y * doc.W + x] = sp.d[y * sp.w + x];
      }
      doc.layers.draw = b;
    }
    doc.guides = guides(doc.slot);
    return doc;
  }

  /** An accessories.js entry, ready to paste into the right SLOTS table. */
  function toSource(doc) {
    const q = (s) => "'" + String(s).replace(/'/g, "\\'") + "'";
    const out = [];
    const flags = [];
    if (doc.aboveFront) flags.push('aboveFront: true');
    if (doc.noFit) flags.push('noFit: true');
    if (doc.noOutline) flags.push('noOutline: true');
    out.push('    ' + doc.id + ': {');
    out.push('      name: ' + q(doc.name) + ', rarity: ' + q(doc.rarity)
      + ', dye: ' + q(doc.dye) + (flags.length ? ', ' + flags.join(', ') : '') + ',');
    const c = TB.doc.cropped(doc.layers.draw);
    if (c) {
      out.push('      draw(B) {');
      out.push('        P.blit(B, P.sprite(`');
      out.push(c.text);
      out.push('`, ' + q(doc.id) + '), ' + c.x + ', ' + c.y + ');');
      out.push('      },');
    }
    out.push('    },');
    return out.join('\n');
  }

  TB.docAcc = {
    LAYERS, LAYER_HELP, PAINTS, SLOTS, SIZE, dyes,
    blank, guides, toItem, fromItem, encode, decode, toSource,
  };
})(window.TB = window.TB || {});
