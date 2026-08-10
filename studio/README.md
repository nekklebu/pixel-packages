# @pixelfriend/studio

The pixel editor, as a package. A workbench for drawing the things an app is
made of — **it is never part of the app**, and no app loads anything from it.

Extracted from typagotchi's Friend Studio and made host-agnostic: the shell
knows how to paint palette slots into layers, preview through the real pipeline,
and hand back pasteable source. It does **not** know what a document is.

## Modes

Each host registers the document types it cares about:

```js
TB.Studio.register({
  id: 'prop', label: 'Prop',
  kind: 'grid',                 // 'grid' = pixel editor, 'form' = panels only
  doc: TB.docProp,              // blank/encode/decode/toSource (+ LAYERS/PAINTS for grids)
  list()      { return Object.keys(PROPS); },
  from(id)    { return TB.docProp.fromProp(id); },
  lut(doc)    { return lutFor(doc.mat); },
  preview(doc, api) { /* draw into api.previewCanvas */ },
  panels(doc, api)  { /* build controls into api.el('modePanels') */ },
  pasteHint: 'Paste into the PROPS table',
});
TB.Studio.boot('prop');
```

**Creature mode ships with the package**, because it is the one every host with
creatures wants. Everything else belongs to the host — typagotchi has no props,
pixelfriend has no keyboards.

A mode gets an `api` rather than reaching into the shell: `api.doc`,
`api.editor`, `api.previewCanvas`, `api.el(id)`, `api.refresh()`, `api.warn(msg)`.

### Two rails, and one rule

Modes put their own controls in `#modePanels` (right) and `#modeLeft` (left).
**Never write to `#left` itself** — the paint, tool and layer controls live
there and are shared. A form mode that cleared `#left` broke every grid mode you
switched to afterwards, which is exactly how that rule got written down.

## Installing into a host

```bash
node packages/studio/tools/install.js --into ../some-app/studio
```

Copies the shell, editor, creature document and creature mode into
`<host>/studio/vendor/`. A copy rather than a symlink or a relative
`<script src="../../..">`: the projects are sibling directories today and may
not always be, and a studio that breaks when a folder moves is worse than one
you re-run a command for.

## What is shared and what is not

| | |
|---|---|
| `editor.js` | The grid. Generalised — canvas size, mirror axis, layer list and guides all come off the document, where they used to come from the species module. |
| `doc-creature.js` | The creature document: six layers, face printed from anchors. |
| `studio.js` | Shell, mode registry, file open/save, keys. |
| `mode-creature.js` | Creature mode. |
| `shell.html` | Markup and styling. |

## Creature mode

Everything typagotchi's own studio does:

- palette, backdrop and hour-of-day, with an **animated** preview
- accessory try-on (hat / neck / eyes) and the measured **socket readout** —
  crown, eye line, neck, half-width, and whether the front layer is covering
  the eyes
- the six face metrics — eye line, eye gap, eye size, mouth, brow, ear top
- eye / mouth / arm style pickers, and the front-is-head-top switch
- brush size, zoom, mirror, onion, guides, grid, undo/redo, clear layer
- library picker, save, open, copy source, PNG

And then some:

- **Mood picker.** All 22 engine moods, live. This is the control that actually
  changes how you draw a face — an eye placement that reads fine at `neutral`
  can fall apart at `angry`, and there was no way to find that out before.
- **Play any idle.** All 33 routines, on demand, so you can check a tail or an
  ear survives `stretchbig` before shipping it.
- **Idle-set and lines editors.** The document model has carried `idle` and
  `lines` since the beginning and no studio ever exposed them, so every friend
  drawn in one came out with the default routines and no voice.
- **Contact sheet.** Every mood at once as a single PNG. The fastest way to see
  a face fall apart.
- **Flip layer.** Bakes the mirror onto the layer, for when you drew a symmetric
  creature with mirror on and then need the halves to be real pixels.
- A status line telling you the canvas size and layer count, and a live
  **fidelity check** on anything you open (see below).

### One bug worth knowing about

The renderer caches a built rig per species id, and `invalidate()` takes that
id. Calling it bare deletes `rigCache[undefined]` — a no-op — so the preview
shows the first build forever and drawing appears to do nothing. Always
`TB.render.invalidate(sp.id)`.

## Accessory mode

Hats, neckwear, eyewear and desk clutter — the fourth content type, and the one
nobody could draw before. Their studio lets you try accessories **on**; there
was no way to make one.

An accessory is a single layer painted in `CLOTH` / `CLOTH 2` and their dark
steps. A named **dye** colours them at draw time, which is how one hat exists in
ten colourways with none of them in the art. Pick the slot, the dye, the rarity,
and the three flags that matter: *above the front layer* (for antennae and
haloes, too thin to survive being layered under a pair of ears), *do not fit*,
and *no outline*.

**The head is drawn underneath.** An accessory lives in the creature's own 80×88
coordinate space and is fitted to each head afterwards by measured sockets — so
drawing one against an empty grid is guesswork about the one thing you cannot
see. The wearer's silhouette shows as a ghost under the paint, in its own
palette, and you can change whose.

**And it answers the question their README poses.** "If a hat sits wrong, that's
the head telling you something" is true, and was untestable — you could only see
a hat on the friend you were editing. This shows it on **every creature at
once**, live, and clicking one switches the ghost to that head. `Sheet` exports
the lot as a single PNG.

Desk clutter gets its own smaller buffer (24×20) and is not fitted to anybody,
because it sits on a table rather than on a head. Changing the slot swaps the
canvas.

### A bug this mode uncovered in the engine

`bake()` threw `SELF_PLACING is not defined` on the very first call. The
accessories extraction had been cutting from `const HATS` to `function bake(` —
which swept up `SELF_PLACING`, `REF`, `ANCHOR` and `fitToHead` along with the
content. All mechanism, all referenced by `bake`, none of it a hat.

The package had shipped an accessories module whose fitting was broken from the
day it was extracted, and nothing noticed because the only host using it had no
accessories to bake. The cut now ends at `const REF` and the module is 131 lines
instead of 64.

### Accessories are per host

Try-on lists whatever is in `TB.acc.SLOTS`. In pixelfriend that is currently
empty — the packaged `accessories.js` is mechanism with the content cut out,
and no hats have been authored for this project yet. In typagotchi it is the
full twenty.

