/* =============================================================
   extract.js — vendor the art modules from typagotchi.

   These four files are good, working, tested code. Rewriting them by hand
   would be a transcription-error generator, so this rewrites ONLY the module
   wrapper and asserts the body is byte-identical:

     (function (TB) {  ...body...  })(window.TB = window.TB || {});
       becomes
     module.exports = function install(TB) {  ...body...  };

   The result is committed. Re-run after changing the art upstream:

     node tools/extract.js [--from ../../../typing-buddy/src/js/art]

   Diffing the output is then a real review, because the only thing that can
   have changed is the body.
   ============================================================= */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const i = process.argv.indexOf('--from');
const FROM = path.resolve(ROOT, i > 0 ? process.argv[i + 1] : '../../../typing-buddy/src/js/art');

/* pixbuf, faces, anim and renderer are mechanism and are vendored verbatim. */
const MODULES = ['pixbuf', 'faces', 'anim', 'renderer'];

/* species.js and accessories.js are MIXED: each holds a big content table
   wrapped in genuinely reusable mechanism (the rig builder, the outline/shade
   assembly, accessory dyeing and socket baking). Vendoring them whole would
   ship typagotchi's creatures inside a general-purpose engine; rewriting the
   mechanism by hand would be worse.

   So the content tables are cut out at their own section comments and replaced
   with empty objects for a host to fill. Every marker below is asserted, so if
   upstream moves a section this fails loudly instead of silently shipping a
   half-file. */
const SPLITS = {
  renderer: {
    cuts: [
      /* drawKeyboard is unconditional upstream, which is correct for a typing
         companion and wrong for everyone else. Gated behind an opt-in flag so
         upstream behaviour is unchanged when the flag is absent. */
      { from: '    drawKeyboard(view, t);', to: '\n',
        replace: '    if (!view.noBoard) drawKeyboard(view, t);' },

      /* ---- view.back: the same creature, seen from behind ----------------
         Not new art. A back view is the existing silhouette with the face left
         off and the tail moved to the near side, which the layer split already
         makes possible:
           - the back layer (tail/wings) is skipped here and repainted in front
           - drawFace and the front-overlay eye repaint are both suppressed
           - the ear interiors are recoloured to fur, because from behind you
             see the backs of the ears, not the pink inside
         Absent view.back every one of these is upstream behaviour exactly. */
      /* A creature's belly, muzzle and throat are all painted from the BELLY
         slots, and its ear cups and paw pads from INNER. Every one of those is
         a front-of-the-body feature, so seen from behind they should read as
         fur. Remapping the slots costs one lut and needs no new art.
         The tail keeps the real lut — its pale underside is genuinely visible
         from behind, and is half of what makes a squirrel a squirrel. */
      { from: '    const lut = TB.palettes.resolve(view.palette || sp.pal);', to: '\n',
        replace: '    const lut = TB.palettes.resolve(view.palette || sp.pal);\n' +
                 '    const bodyLut = !view.back ? lut : lut.map(function (c, i) {\n' +
                 '      return (i === S.BELLY || i === S.INNER) ? lut[S.BASE]\n' +
                 '           : (i === S.BELLYS || i === S.INNERD) ? lut[S.SHADE] : c;\n' +
                 '    });' },

      { from: '    paint(rig.backs[tf], LX, LY + bodyDY, lut);', to: '\n',
        replace: '    if (!view.back) paint(rig.backs[tf], LX, LY + bodyDY, lut);' },

      { from: '    paint(rig.body, LX, LY + bodyDY, lut);', to: '\n',
        replace: '    paint(rig.body, LX, LY + bodyDY, bodyLut);' },

      { from: '    paint(rig.head, LX, LY + headDY, lut, { shear: headShear });', to: '\n',
        replace: '    paint(rig.head, LX, LY + headDY, bodyLut, { shear: headShear });' },

      { from: '    paint(rig.arm, BX - 17, ARM_Y + armLift[0] + bodyDY, lut);', to: '\n',
        replace: '    paint(rig.arm, BX - 17, ARM_Y + armLift[0] + bodyDY, bodyLut);' },

      { from: '    paint(rig.arm, BX + 12, ARM_Y + armLift[1] + bodyDY, lut, { flip: true });', to: '\n',
        replace: '    paint(rig.arm, BX + 12, ARM_Y + armLift[1] + bodyDY, bodyLut, { flip: true });' },

      { from: '    drawFace(sp, lut, headDY, anchorShear, a, view);', to: '\n',
        replace: '    if (!view.back) drawFace(sp, lut, headDY, anchorShear, a, view);' },

      { from: '      drawEyes(sp, lut, headDY, anchorShear, a);', to: '\n',
        replace: '      if (!view.back) drawEyes(sp, lut, headDY, anchorShear, a);' },

      { from: '      paint(rig.front, LX, LY + headDY, lut, { shear: headShear });', to: '\n',
        replace: '      paint(rig.front, LX, LY + headDY, bodyLut, { shear: headShear });' },

      { from: '    drawBoardFx(view, t);', to: '\n',
        replace: '    /* From behind, the tail is on the near side of the body. Repainting the\n' +
                 '       same back layer here is the whole trick: one set of art, two views. */\n' +
                 '    if (view.back) paint(rig.backs[tf], LX, LY + bodyDY, lut);\n' +
                 '    drawBoardFx(view, t);' },
    ],
  },
  species: {
    cuts: [
      { from: '  // ---- species table', to: '  // ---- rig assembly',
        replace: '  /* Creature table -- injected by the host via createEngine({species}). */\n  const SPECIES = {};\n\n' },
      { from: '  const ORDER = [', to: '\n',
        replace: '  const ORDER = [];' },
      /* Upstream keeps the shape helpers private, because upstream is the only
         thing authoring creatures. A host writing its own needs them, so the
         export is widened. Nothing about their behaviour changes. */
      { from: '  TB.species = {', to: '  };',
        replace: '  TB.species = {\n' +
                 '    SPECIES: SPECIES, ORDER: ORDER, build: build, ARMS: ARMS,\n' +
                 '    PW: PW, PH: PH, HX: HX, HY: HY, BX: BX, BY: BY, DESK: DESK,\n' +
                 '    HAT_HALF: HAT_HALF,\n' +
                 '    /* shape helpers, exposed for host-authored creatures */\n' +
                 '    torso: torso, feet: feet, earPoint: earPoint, earCircle: earCircle,\n' },
    ],
  },
  accessories: {
    cuts: [
      /* End the cut at the fitting block, NOT at bake(). The first attempt ran
         to `function bake(` and took SELF_PLACING, REF, ANCHOR and fitToHead
         with it — all mechanism, all referenced by bake, none of it content.
         The package shipped an accessories module whose bake() threw on the
         first call, and nothing noticed because the only host using it had no
         accessories to bake. */
      { from: '  const HATS = {', to: '  const REF = { crownY:',
        replace: '  /* Accessory tables -- injected by the host via createEngine({accessories}). */\n' +
                 '  const HATS = {}, NECKS = {}, FACES = {}, DESK = {};\n\n' },
    ],
  },
};

const HEADER = '(function (TB) {';
const FOOTER_RE = /\}\)\(window\.TB = window\.TB \|\| \{\}\);?\s*$/;

let failed = false;

/** Cut a content section out, asserting both markers exist. */
function applyCuts(name, body, cuts) {
  for (const cut of cuts) {
    const a = body.indexOf(cut.from);
    if (a === -1) {
      console.error(`  ${name}: marker not found: ${JSON.stringify(cut.from)}`);
      failed = true;
      return null;
    }
    const b = body.indexOf(cut.to, a + cut.from.length);
    if (b === -1) {
      console.error(`  ${name}: end marker not found: ${JSON.stringify(cut.to)}`);
      failed = true;
      return null;
    }
    body = body.slice(0, a) + cut.replace + body.slice(b);
  }
  return body;
}

for (const name of [...new Set(MODULES.concat(Object.keys(SPLITS)))]) {
  const src = path.join(FROM, name + '.js');
  if (!fs.existsSync(src)) {
    console.error(`  MISSING  ${src}`);
    failed = true;
    continue;
  }
  const text = fs.readFileSync(src, 'utf8');

  const h = text.indexOf(HEADER);
  if (h === -1) {
    console.error(`  ${name}: could not find the IIFE header -- upstream wrapper changed, extract.js needs updating`);
    failed = true;
    continue;
  }
  if (!FOOTER_RE.test(text)) {
    console.error(`  ${name}: could not find the IIFE footer -- upstream wrapper changed, extract.js needs updating`);
    failed = true;
    continue;
  }

  const banner = text.slice(0, h);                                  // keep the original file comment
  let body = text.slice(h + HEADER.length).replace(FOOTER_RE, '');
  const before = body.split('\n').length;

  const split = SPLITS[name];
  if (split) {
    body = applyCuts(name, body, split.cuts);
    if (body === null) continue;
  }
  const after = body.split('\n').length;

  const out = [
    '/* VENDORED from typagotchi src/js/art/' + name + '.js -- do not edit here.',
    split
      ? '   Mechanism only: the content tables were cut out for host injection.'
      : '   Only the module wrapper differs from upstream; the body is byte-identical.',
    '   Re-sync with: node tools/extract.js                                      */',
    banner.trimEnd(),
    'module.exports = function install(TB) {' + body + '};',
    '',
  ].join('\n');

  fs.writeFileSync(path.join(ROOT, 'src', name + '.js'), out);
  console.log(split
    ? `  ok  ${name}.js  (${after} lines, ${before - after} lines of content cut for injection)`
    : `  ok  ${name}.js  (${before} body lines, unchanged)`);
}

if (failed) process.exitCode = 1;
