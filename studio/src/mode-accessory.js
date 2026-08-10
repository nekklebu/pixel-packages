/* =============================================================
   mode-accessory.js — hats, neckwear, eyewear and desk clutter.

   The fourth content type, and the one nobody could draw before: their studio
   lets you try accessories ON, but there was no way to make one.

   Its README says "If a hat sits wrong, that's the head telling you
   something." That is true and it was untestable — you could only ever see a
   hat on the friend you happened to be editing. So this previews on the head
   you pick AND on every creature at once, which is the only way to find the
   one skull it does not fit.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px;

  let cv = null;
  let wearer = null;               // whose head we are fitting to
  const el = (t, c, x) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (x !== undefined) n.textContent = x;
    return n;
  };
  function pane(host, title) {
    const p = el('div', 'pane');
    p.appendChild(el('h3', null, title));
    host.appendChild(p);
    return p;
  }
  function row(host, label, node) {
    const r = el('label', 'row');
    r.appendChild(el('span', null, label));
    r.appendChild(node);
    host.appendChild(r);
    return node;
  }
  function select(opts, value, onchange) {
    const s = el('select');
    for (const o of opts) {
      const opt = document.createElement('option');
      if (typeof o === 'string') { opt.value = o; opt.textContent = o; }
      else { opt.value = o.value; opt.textContent = o.label; }
      s.appendChild(opt);
    }
    s.value = value == null ? '' : value;
    s.onchange = () => onchange(s.value);
    return s;
  }
  function check(host, label, value, onchange) {
    const l = el('label', 'check');
    const i = el('input');
    i.type = 'checkbox'; i.checked = !!value;
    i.onchange = () => onchange(i.checked);
    l.appendChild(i);
    l.appendChild(el('span', null, label));
    host.appendChild(l);
    return i;
  }

  function firstSpecies() { return TB.species.ORDER[0]; }

  /** The head, painted faintly under the grid so you can fit a hat to it. */
  function setGhost(doc) {
    if (doc.slot === 'desk') { doc.ghost = null; return; }
    const sp = TB.species.SPECIES[wearer || firstSpecies()];
    if (!sp) { doc.ghost = null; return; }
    const b = P.Buf(doc.W, doc.H);
    try {
      if (sp.body) sp.body(b);
      if (sp.head) sp.head(b);
      if (sp.front) sp.front(b);
      P.outline(b);
      P.shade(b, P.FUR_SHADE);
    } catch (e) { /* a half-built creature is not worth a crash */ }
    doc.ghost = b;
    doc.ghostLut = TB.palettes.resolve(sp.pal);
  }

  /** Render the accessory on one creature, at scale, into a fresh canvas. */
  function wornBy(doc, speciesId, scale) {
    if (!cv) { cv = document.createElement('canvas'); TB.render.init(cv); }
    TB.render.setScale(scale);
    const slot = doc.slot;
    const table = TB.acc.SLOTS[slot];
    const tmpId = '__studio_acc';
    table[tmpId] = TB.docAcc.toItem(doc);          // register it so bake finds it
    TB.render.invalidate(speciesId);               // by id — bare is a no-op

    const equip = { hat: null, neck: null, face: null, desk: null };
    equip[slot] = tmpId;
    const A = new TB.anim.Animator();
    A.idleTime = 3;
    const pose = A.update(1 / 60, TB.species.SPECIES[speciesId], {});
    TB.render.draw({
      species: speciesId, palette: null, backdrop: 'none', hour: 14,
      equip, anim: pose, fx: [], floaters: [], keyGlow: null,
      noBoard: !!TB.studioNoBoard,
    }, scale);
    const out = document.createElement('canvas');
    out.width = cv.width; out.height = cv.height;
    out.getContext('2d').drawImage(cv, 0, 0);
    delete table[tmpId];
    return out;
  }

  TB.Studio.register({
    id: 'accessory',
    label: 'Accessory',
    kind: 'grid',
    doc: TB.docAcc,
    pasteHint: 'Paste into the matching table in accessories.js (HATS / NECKS / FACES / DESK).',

    list() {
      const out = [];
      for (const slot of TB.docAcc.SLOTS) {
        const t = (TB.acc.SLOTS && TB.acc.SLOTS[slot]) || {};
        for (const id in t) out.push(slot + ':' + id);
      }
      return out;
    },
    from(key) {
      const [slot, id] = key.split(':');
      const d = TB.docAcc.fromItem(slot, id);
      if (d) setGhost(d);
      return d;
    },
    lut(doc) { return TB.acc.lutFor(doc ? doc.dye : 'blue'); },

    preview(doc, api) {
      const out = api.previewCanvas;
      const cx = out.getContext('2d');
      cx.imageSmoothingEnabled = false;
      try {
        const one = wornBy(doc, wearer || firstSpecies(), 3);
        out.width = one.width; out.height = one.height;
        cx.clearRect(0, 0, out.width, out.height);
        cx.drawImage(one, 0, 0);
        const s = api.el('sock');
        if (s) s.textContent = doc.slot === 'desk' ? 'desk clutter is not fitted to anybody'
          : 'fitted to ' + (wearer || firstSpecies()) + " — check it on the others too";
      } catch (e) {
        const s = api.el('sock');
        if (s) s.textContent = 'preview failed: ' + e.message;
      }
    },

    panels(doc, api) {
      const live = api.el('modeLive');
      live.innerHTML = '';

      row(live, 'On', select(TB.species.ORDER, wearer || firstSpecies(), (v) => {
        wearer = v;
        setGhost(doc);
        api.editor.render();
        api.refresh();
      }));

      const host = api.el('modePanels');
      host.innerHTML = '';
      const p = pane(host, 'The accessory');

      row(p, 'Slot', select(TB.docAcc.SLOTS, doc.slot, (v) => {
        /* Changing slot changes the canvas: desk clutter has its own small
           buffer because it sits on a table rather than on a head. */
        const fresh = TB.docAcc.blank(v);
        fresh.id = doc.id; fresh.name = doc.name; fresh.dye = doc.dye;
        fresh.rarity = doc.rarity;
        setGhost(fresh);
        api.reload(fresh);
      }));

      row(p, 'Dye', select(TB.docAcc.dyes(), doc.dye, (v) => {
        doc.dye = v;
        api.editor.lut = TB.acc.lutFor(v);
        api.editor.render();
        api.refresh();
      }));

      row(p, 'Rarity', select(['common', 'uncommon', 'rare', 'epic', 'uber'], doc.rarity,
        (v) => { doc.rarity = v; api.refresh(); }));

      check(p, 'Above the front layer', doc.aboveFront, (v) => { doc.aboveFront = v; api.refresh(); });
      check(p, 'Do not fit to the head', doc.noFit, (v) => { doc.noFit = v; api.refresh(); });
      check(p, 'No outline', doc.noOutline, (v) => { doc.noOutline = v; api.refresh(); });

      p.appendChild(el('p', 'hint',
        'Paint CLOTH and CLOTH 2 — a named dye colours them at draw time, which is '
        + 'how one hat exists in ten colourways. Antennae and haloes want "above the '
        + 'front layer": they are too thin to survive being layered under a pair of ears.'));

      /* The thing their own README asks for and their studio cannot do. */
      const fit = pane(host, 'Does it fit?');
      fit.appendChild(el('p', 'hint',
        'Accessories place themselves from the head they are worn by. A hat that sits '
        + 'right on one skull can sit wrong on another, and you cannot see that one '
        + 'creature at a time.'));
      const grid = el('div');
      grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:6px';
      const rebuild = () => {
        grid.innerHTML = '';
        for (const id of TB.species.ORDER) {
          const wrap = el('div');
          wrap.style.cssText = 'background:#0f0d18;border:1px solid var(--line);'
            + 'border-radius:7px;padding:4px;text-align:center;cursor:pointer';
          wrap.title = 'edit against ' + id;
          try {
            const c = wornBy(doc, id, 1);
            c.style.cssText = 'width:100%;image-rendering:pixelated';
            wrap.appendChild(c);
          } catch (e) { wrap.appendChild(el('div', 'hint', 'failed')); }
          wrap.appendChild(el('div', 'hint', id));
          wrap.onclick = () => {
            wearer = id;
            setGhost(doc);
            api.editor.render();
            api.refresh();
          };
          grid.appendChild(wrap);
        }
      };
      fit.appendChild(grid);
      const btn = el('button', null, 'Check every creature');
      btn.style.cssText = 'width:100%;margin-top:6px';
      btn.onclick = rebuild;
      fit.appendChild(btn);
      rebuild();

      setGhost(doc);
      api.editor.render();
    },

    /** Contact sheet: the accessory on all of them, one PNG. */
    sheet(doc) {
      const shots = TB.species.ORDER.map((id) => wornBy(doc, id, 2));
      const cols = Math.min(5, shots.length);
      const rows = Math.ceil(shots.length / cols);
      const out = document.createElement('canvas');
      out.width = cols * shots[0].width;
      out.height = rows * shots[0].height;
      const cx = out.getContext('2d');
      cx.imageSmoothingEnabled = false;
      cx.fillStyle = '#15131f';
      cx.fillRect(0, 0, out.width, out.height);
      shots.forEach((c, i) => {
        cx.drawImage(c, (i % cols) * c.width, Math.floor(i / cols) * c.height);
      });
      return out;
    },
  });
})(window.TB = window.TB || {});
