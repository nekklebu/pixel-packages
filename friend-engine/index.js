'use strict';

const { createHeadlessCanvas, installGlobals, encodePNG, writePNG, cropRows } = require('./src/headless');

/* Install order matters: pixbuf must exist before the modules that grab
   `TB.px` at install time. Everything else resolves at call time, so content
   can be swapped after the fact. */
const MODULES = ['pixbuf', 'palettes', 'species', 'accessories', 'faces', 'anim', 'renderer'];

/**
 * Build a rendering engine over a content bundle.
 *
 * @param {object} content
 * @param {object} content.species      id -> creature definition (see README)
 * @param {string[]} [content.order]    display order; defaults to Object.keys
 * @param {Array} content.palettes      colourway records
 * @param {object} [content.accessories] {hat, neck, face, desk} -> id -> item
 * @param {object} [content.canvas]     a canvas; omit for a headless one
 * @param {number} [content.scale]      initial render scale (default 1)
 */
function createEngine(content) {
  content = content || {};
  const TB = {};
  for (const m of MODULES) require('./src/' + m)(TB);

  if (!content.palettes || !content.palettes.length) {
    throw new Error('createEngine: content.palettes is required -- the engine ships no colourways');
  }
  TB.palettes.load(content.palettes);

  // Content tables were emptied at extraction; fill them in place so that the
  // objects SLOTS and the renderer already hold stay the same references.
  Object.assign(TB.species.SPECIES, content.species || {});
  const order = content.order || Object.keys(content.species || {});
  TB.species.ORDER.length = 0;
  TB.species.ORDER.push(...order);

  if (content.accessories) {
    for (const slot of ['hat', 'neck', 'face', 'desk']) {
      if (content.accessories[slot]) Object.assign(TB.acc.SLOTS[slot], content.accessories[slot]);
    }
  }

  if (!TB.species.ORDER.length) {
    throw new Error('createEngine: content.species is empty -- nothing to draw');
  }

  const headless = content.canvas ? null : createHeadlessCanvas();
  if (headless) installGlobals();
  TB.render.init(content.canvas || headless.canvas);
  if (content.scale) TB.render.setScale(content.scale);

  /**
   * Draw a view and get the raw pixels back. Only meaningful headless.
   * @returns {{width:number,height:number,data:Uint8ClampedArray}}
   */
  function renderToRGBA(view, scale) {
    if (!headless) throw new Error('renderToRGBA: engine was built with a real canvas');
    TB.render.draw(view, scale === undefined ? 1 : scale);
    const img = headless.latest();
    if (!img) throw new Error('renderToRGBA: renderer produced no image');
    return img;
  }

  /** Convenience: a pose for a creature in a given mood, ready to draw. */
  function pose(speciesId, mood, opts) {
    opts = opts || {};
    const sp = TB.species.SPECIES[speciesId];
    if (!sp) throw new Error(`pose: unknown species '${speciesId}'`);
    const a = new TB.anim.Animator();
    if (mood) a.setMood(mood, opts.hold === undefined ? 9999 : opts.hold);
    const p = a.update(opts.dt === undefined ? 1 / 60 : opts.dt, sp, opts.ctx || {});
    // The pose is plain data on the way to the renderer, so overriding a
    // feature here is the cheapest way to get a variant frame.
    if (opts.override) Object.assign(p, opts.override);
    return p;
  }

  return {
    TB,
    render: TB.render,
    species: TB.species,
    palettes: TB.palettes,
    acc: TB.acc,
    faces: TB.faces,
    anim: TB.anim,
    Animator: TB.anim.Animator,
    MOODS: TB.anim.MOODS,
    /** Geometry, slot constants and shape helpers for authoring creatures. */
    kit: {
      PW: TB.species.PW, PH: TB.species.PH,
      HX: TB.species.HX, HY: TB.species.HY,
      BX: TB.species.BX, BY: TB.species.BY,
      DESK: TB.species.DESK, HAT_HALF: TB.species.HAT_HALF,
      ARMS: TB.species.ARMS,
      torso: TB.species.torso,
      feet: TB.species.feet,
      earPoint: TB.species.earPoint,
      earCircle: TB.species.earCircle,
      px: TB.px,
      S: TB.px.S,
    },
    pose,
    renderToRGBA,
    headless,
  };
}

module.exports = {
  createEngine,
  createHeadlessCanvas,
  installGlobals,
  encodePNG,
  writePNG,
  cropRows,
};
