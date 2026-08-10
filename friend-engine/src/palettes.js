'use strict';

/* Palette mechanism, split out of typagotchi's palettes.js.
   The slot->hex resolution below IS the engine contract -- it is what lets one
   flat drawing wear every colourway. The colourway LIST is content, so it is
   loaded by the host instead of shipped here.

   A palette record:
     { id, name, rarity,
       fur:    [light, base, shade, deep],   // 4-step ramp
       belly:  [light, shade],
       inner:  [light, dark],                // ear interiors, paw pads, tongue
       accent: [light, dark],                // beak, horn, claw, shell
       ink,                                  // eyes and mouth lines
       outline?, species?, sparkle? }        // optional extras
*/
module.exports = function install(TB) {
  const LIST = [];
  const BY_ID = {};

  /** Compact builder, so a host can declare colourways without the noise. */
  function P(id, name, rarity, fur, belly, inner, accent, ink, extra) {
    const p = { id, name, rarity, fur, belly, inner, accent, ink: ink || '#241b2e' };
    if (extra) for (const k in extra) p[k] = extra[k];
    return p;
  }

  /** Replace the colourway set. Called by createEngine({palettes}). */
  function load(list) {
    LIST.length = 0;
    for (const k in BY_ID) delete BY_ID[k];
    for (const p of list || []) {
      LIST.push(p);
      BY_ID[p.id] = p;
    }
    return LIST;
  }

  /** lighten/darken a hex by t in [-1,1] */
  function shift(hex, t) {
    let r = parseInt(hex.slice(1, 3), 16);
    let g = parseInt(hex.slice(3, 5), 16);
    let b = parseInt(hex.slice(5, 7), 16);
    if (t < 0) { r *= (1 + t); g *= (1 + t); b *= (1 + t); }
    else { r += (255 - r) * t; g += (255 - g) * t; b += (255 - b) * t; }
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }

  /** Build the slot -> hex lookup array the blitter indexes into. */
  function resolve(palId, opts) {
    const S = TB.px.S;
    const p = BY_ID[palId] || LIST[0];
    opts = opts || {};
    if (!p) throw new Error('friend-engine: no palettes loaded -- pass createEngine({palettes})');

    const c = new Array(TB.px.NSLOT).fill('#ff00ff'); // magenta = unmapped slot, loudly
    c[S.EMPTY] = null;
    // Outline is derived from the darkest fur step unless overridden, which is
    // what keeps very different creatures reading as one set.
    c[S.OUTLINE] = opts.outline || p.outline || shift(p.fur[3], -0.42);
    c[S.LIGHT] = p.fur[0];
    c[S.BASE] = p.fur[1];
    c[S.SHADE] = p.fur[2];
    c[S.DEEP] = p.fur[3];
    c[S.BELLY] = p.belly[0];
    c[S.BELLYS] = p.belly[1];
    c[S.INNER] = p.inner[0];
    c[S.INNERD] = p.inner[1];
    c[S.ACCENT] = p.accent[0];
    c[S.ACCENTD] = p.accent[1];
    c[S.INK] = p.ink;
    c[S.WHITE] = '#ffffff';
    c[S.BLUSH] = p.inner[0];
    c[S.CLOTH] = opts.cloth || '#e0576b';
    c[S.CLOTHD] = opts.clothD || '#a8384c';
    c[S.CLOTH2] = opts.cloth2 || '#5b8fd6';
    c[S.CLOTH2D] = opts.cloth2D || '#3a5f9c';
    c[S.METAL] = '#b8bdd6';
    c[S.METALD] = '#6f7590';
    c[S.GLOW] = opts.glow || '#ffe9a8';
    c[S.SHADOW] = '#000000';
    return c;
  }

  /** Colourways this creature may wear (species-locked ones aside). */
  function forSpecies(speciesId) {
    return LIST.filter((p) => !p.species || p.species === speciesId);
  }
  /** Guards stale or imported saves that name an illegal combination. */
  function allowed(palId, speciesId) {
    const p = BY_ID[palId];
    return !!p && (!p.species || p.species === speciesId);
  }

  TB.palettes = { LIST, BY_ID, P, load, resolve, shift, forSpecies, allowed };
};
