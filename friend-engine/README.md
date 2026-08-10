# @pixelfriend/friend-engine

Pixel-creature rendering. Flat, slot-painted layers go in; an outlined, shaded,
animated sprite comes out. Creatures, colourways and accessories are injected,
so the same engine can dress a typing companion, a budget nag, or anything else.

Extracted from typagotchi, whose renderer this is. See **Vendoring** for how the
two stay in step.

## The one idea

**You paint roles, not colours.** Every pixel stores a palette *slot* — fur,
belly, ear-inside, accent, ink — and the colour is decided at draw time. That is
what lets one drawing wear every colourway.

**Draw flat.** The outline and the light/shadow are added by the pipeline. Art
that arrives pre-outlined gets outlined twice and comes out muddy.

## Usage

```js
const { createEngine } = require('@pixelfriend/friend-engine');

const engine = createEngine({ palettes, species, order, accessories });

const img = engine.renderToRGBA({
  species: 'squirrel', palette: null, backdrop: 'none', hour: 14,
  equip: { hat: 'beanie', neck: null, face: null, desk: null },
  anim: engine.pose('squirrel', 'angry'),
  fx: [], floaters: [], keyGlow: null,
  noBoard: true,
}, 1);                        // -> {width, height, data} RGBA
```

Content needs engine pieces to declare itself — palettes want the `P` builder,
creatures want the drawing primitives and shared geometry. So build a throwaway
engine first to borrow `engine.palettes.P` and `engine.kit`, then create the real
one. `app/src/content/index.js` shows the pattern.

## Authoring a creature

Layers, back to front. Each receives a buffer and paints slots into it:

| Layer | What it is |
|---|---|
| `back(B, sway)` | tail, wings. Behind the body, swayed automatically. |
| `body(B)` | the seated torso. |
| `head(B)` | the head. Hat sockets are measured off this. |
| `headDetail(B)` | whiskers, stripes. Runs *after* shading, so it stays crisp. |
| `front(B)` | ears, horns. Painted again *over* headwear, so hats sit under. |

Eyes and mouths are **not drawn** — they are printed from the face library using
the `face: {eyeY, eyeGap, eyeScale, mouthY, browY}` anchors and the `eyes` /
`mouth` style names. Draw the head around them.

`engine.kit` carries the geometry (`HX, HY, BX, BY, PW, PH, DESK`), the slot
constants (`S`), the drawing primitives (`px`), the limb charmaps (`ARMS`) and
the shape helpers (`torso`, `feet`, `earPoint`, `earCircle`).

## Moods

`engine.pose(speciesId, mood, opts)` returns a ready-to-draw pose. 22 moods exist
(`engine.MOODS`) — `neutral`, `smug`, `angry`, `panic`, `rich` (money eyes),
`confused`, `sleepy`, `dizzy`, `dead`, and so on. Each is a combination of eye,
brow and mouth overrides.

The pose is plain data on the way to the renderer, so `opts.override` is the
cheap way to get a variant frame: `pose(id, 'angry', {override: {eyes: 'blink'}})`.

## Headless

The renderer only ever uses a canvas context to allocate an ImageData and hand it
back — every pixel is plotted by hand. So a stub context is enough to run the
whole pipeline in Node, which is what makes baking sprites on a build machine and
previewing layouts off-device possible.

`createEngine` does this automatically when no `canvas` is passed. `writePNG` and
`encodePNG` are exported for dumping the result. Note that `installGlobals()`
puts a minimal `document` on `globalThis` when none exists, because the vendored
renderer calls bare `document.createElement` for its offscreen buffer — patching
that out would make every future re-sync a merge conflict.

## Vendoring

`src/pixbuf.js`, `faces.js`, `anim.js` and `renderer.js` are **vendored verbatim**
from typagotchi. Only the module wrapper differs:

```
(function (TB) { ...body... })(window.TB = window.TB || {});
  becomes
module.exports = function install(TB) { ...body... };
```

`species.js` and `accessories.js` are **mixed**: each holds a large content table
wrapped in genuinely reusable mechanism (the rig builder, accessory dyeing and
socket baking). Their content tables are cut out at their own section comments
and left empty for a host to fill, so no typagotchi creature ships inside a
general-purpose engine.

Re-sync with:

```bash
node tools/extract.js --from ../../../typing-buddy/src/js/art
```

Every marker is asserted, so if upstream moves a section this fails loudly rather
than silently writing a half-file. Diffing the output is then a real review,
because the only thing that can have changed is the body.

**Do not edit `src/*.js` by hand** for the four verbatim modules — edit upstream
and re-extract. `palettes.js` is the exception: it is written here, because the
slot→hex resolution is engine and the colourway list is content.

### Two deliberate differences from upstream

1. **`view.noBoard`** skips the keyboard. `drawKeyboard` is unconditional
   upstream, which is right for a typing companion and wrong for everyone else.
   Absent the flag, behaviour is identical.
2. **The `TB.species` export is widened** to include `torso`, `feet`, `earPoint`,
   `earCircle` and `HAT_HALF`. Upstream keeps them private because upstream is
   the only thing authoring creatures. Behaviour is unchanged.

`compat/browser-global.js` re-installs everything onto `window.TB`, so typagotchi
can eventually consume this package instead of its own copies. It needs a bundler
in the path — plain `<script>` tags cannot consume CommonJS.

## Tests

```bash
node test/engine.test.js
```

Covers all 22 moods rendering, the `noBoard` gate, palette swapping actually
changing pixels, pose overrides, and that no palette slot is silently
transparent (unmapped slots resolve to magenta on purpose, so a missing mapping
is loud rather than invisible).
