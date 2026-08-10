/* =============================================================
   mode-creature.js — creature editing, registered as a studio mode.

   Ships with the package rather than with either app, because it is the one
   document type every host with creatures wants. It needs only the
   friend-engine: `TB.species` for the table, `TB.render` for the preview,
   `TB.acc` for accessories and `TB.anim` for the life.

   Everything typagotchi's own studio does — palette, backdrop, hour, accessory
   try-on, socket readout, the six face metrics, style pickers, an animated
   preview — plus the things its document model always supported and its UI
   never exposed: idle routines and lines. And a mood picker, which is the one
   that actually changes how you draw a face.
   ============================================================= */
(function (TB) {
  'use strict';

  let cv = null;                 // the engine draws here
  let A = null;                  // its animator
  let raf = 0;
  const view = {
    palette: null, backdrop: 'none', hour: 14,
    equip: { hat: null, neck: null, face: null, desk: null },
    animate: true, mood: '',
  };
  let currentDoc = null;
  let currentApi = null;

  // ---- little DOM helpers ---------------------------------------------
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  function pane(host, title) {
    const p = el('div', 'pane');
    p.appendChild(el('h3', null, title));
    host.appendChild(p);
    return p;
  }
  function row(host, label, node, valueNode) {
    const r = el('label', 'row');
    r.appendChild(el('span', null, label));
    r.appendChild(node);
    if (valueNode) r.appendChild(valueNode);
    host.appendChild(r);
    return node;
  }
  function select(options, value, onchange) {
    const s = el('select');
    for (const o of options) {
      const opt = document.createElement('option');
      if (typeof o === 'string') { opt.value = o; opt.textContent = o; }
      else { opt.value = o.value; opt.textContent = o.label; }
      s.appendChild(opt);
    }
    s.value = value == null ? '' : value;
    s.onchange = () => onchange(s.value);
    return s;
  }
  /** A slider that writes straight into the doc and shows its number. */
  function slider(host, label, min, max, step, get, set, api) {
    const i = el('input');
    i.type = 'range'; i.min = min; i.max = max; if (step) i.step = step;
    i.value = get();
    const b = el('b', null, String(get()));
    i.oninput = () => { b.textContent = i.value; set(+i.value); api.refresh(); };
    row(host, label, i, b);
    return i;
  }

  // ---- the live preview ------------------------------------------------
  function ensureCanvas() {
    if (cv) return;
    cv = document.createElement('canvas');
    TB.render.init(cv);
    TB.render.setScale(3);
    A = new TB.anim.Animator();
  }

  /** One frame, through the REAL rig: build, outline, shade, face, sockets. */
  function drawFrame(doc, api) {
    ensureCanvas();
    const sp = TB.doc.toSpecies(doc);
    TB.species.SPECIES[sp.id] = sp;
    /* By ID. The renderer caches a built rig per species and `invalidate()`
       with no argument deletes rigCache[undefined] — a no-op — so the preview
       would have shown the first build forever and drawing would have appeared
       to do nothing. */
    if (TB.render.invalidate) TB.render.invalidate(sp.id);

    /* A mood pins the face; with none set the animator runs its own idle
       routines, which is what you want when judging whether a creature reads
       as alive rather than as a portrait. */
    if (view.mood) A.setMood(view.mood, 9999); else A.mood = null;
    A.idleTime = 3;

    const pose = A.update(view.animate ? 1 / 60 : 0, sp, {});
    TB.render.draw({
      species: sp.id, palette: view.palette || doc.pal, backdrop: view.backdrop,
      hour: view.hour, equip: view.equip, anim: pose,
      fx: [], floaters: [], keyGlow: null,
      /* A host flag the engine ignores when absent, so one mode previews
         correctly in both: typagotchi keeps its keyboard, pixelfriend does not. */
      noBoard: !!TB.studioNoBoard,
    }, 3);

    const out = api.previewCanvas;
    if (out.width !== cv.width || out.height !== cv.height) {
      out.width = cv.width; out.height = cv.height;
    }
    const cx = out.getContext('2d');
    cx.imageSmoothingEnabled = false;
    cx.clearRect(0, 0, out.width, out.height);
    cx.drawImage(cv, 0, 0);

    /* Where the accessories decided the head actually is. Measured off the
       sprite you drew, so a hat sitting wrong is the head telling you the
       crown or eye line is not where you think. */
    const out2 = api.el('sock');
    if (out2) {
      try {
        const sk = TB.species.build(sp).sk;
        out2.textContent = sk
          ? `crown ${sk.crownY}   eye ${sk.eyeY}   neck ${sk.neckY}   width ±${sk.rx}`
            + (sk.eyesOccluded ? '   eyes covered by front layer' : '')
          : '—';
      } catch (e) { out2.textContent = 'build failed: ' + e.message; }
    }
  }

  function loop() {
    raf = 0;
    if (!currentDoc || !currentApi) return;
    if (!view.animate) return;
    drawFrame(currentDoc, currentApi);
    raf = requestAnimationFrame(loop);
  }
  function kick() {
    if (raf) return;
    raf = requestAnimationFrame(loop);
  }

  // ---- accessory option lists -----------------------------------------
  function accOptions(slot) {
    const table = (TB.acc && TB.acc.SLOTS && TB.acc.SLOTS[slot]) || {};
    const out = [{ value: '', label: '(none)' }];
    for (const id in table) out.push({ value: id, label: table[id].name || id });
    return out;
  }

  TB.Studio.register({
    id: 'creature',
    label: 'Creature',
    kind: 'grid',
    doc: TB.doc,
    pasteHint: 'Paste into the species table (creatures.js / species.js).',

    list() { return TB.species.ORDER.slice(); },
    from(id) { return TB.doc.fromSpecies(id); },
    lut(doc) { return TB.palettes.resolve(doc ? doc.pal : null); },

    preview(doc, api) {
      currentDoc = doc; currentApi = api;
      drawFrame(doc, api);
      if (view.animate) kick();
    },

    /** Everything a creature is, that is not painted. */
    panels(doc, api) {
      currentDoc = doc; currentApi = api;
      view.palette = doc.pal;

      // ---- Live controls, under the preview ----------------------------
      const live = api.el('modeLive');
      live.innerHTML = '';

      row(live, 'Palette', select(TB.palettes.LIST.map((p) => ({ value: p.id, label: p.name })),
        doc.pal, (v) => { doc.pal = v; view.palette = v; api.editor.lut = TB.palettes.resolve(v);
          api.editor.render(); api.refresh(); }));

      const backdrops = Object.keys((TB.render && TB.render.BACKDROPS) || { none: 1 });
      row(live, 'Backdrop', select(backdrops, view.backdrop,
        (v) => { view.backdrop = v; api.refresh(); }));

      const hr = el('input'); hr.type = 'range'; hr.min = 0; hr.max = 23; hr.value = view.hour;
      const hrv = el('b', null, '14:00');
      const setHr = () => { hrv.textContent = String(hr.value).padStart(2, '0') + ':00'; };
      setHr();
      hr.oninput = () => { view.hour = +hr.value; setHr(); api.refresh(); };
      row(live, 'Hour', hr, hrv);

      /* Mood. Their studio has no equivalent, and it is the control that
         actually changes how you draw a face — an eye placement that reads
         fine neutral can fall apart at `angry`. */
      const moods = [''].concat(Object.keys(TB.anim.MOODS || {}));
      row(live, 'Mood', select(moods.map((m) => ({ value: m, label: m || '(idle — let him live)' })),
        view.mood, (v) => { view.mood = v; api.refresh(); }));

      const anim = el('input'); anim.type = 'checkbox'; anim.checked = view.animate;
      const animLab = el('label', 'check');
      animLab.appendChild(anim);
      animLab.appendChild(el('span', null, 'Animate'));
      live.appendChild(animLab);
      anim.onchange = () => { view.animate = anim.checked; if (view.animate) kick(); else api.refresh(); };

      /* Fire any idle routine on demand. The engine has 33 and a creature
         declares a handful; this plays whichever you point at, which is the
         only way to check that a tail or an ear survives one. */
      const idleWrap = el('div', 'chips');
      for (const name of Object.keys(TB.anim.IDLES || {})) {
        const b = el('button', null, name);
        b.title = 'play ' + name;
        b.onclick = () => { A && A.playIdle(name); view.animate = true; anim.checked = true; kick(); };
        idleWrap.appendChild(b);
      }
      live.appendChild(el('p', 'hint', 'Play an idle:'));
      live.appendChild(idleWrap);

      // ---- Try things on -----------------------------------------------
      const host = api.el('modePanels');
      host.innerHTML = '';
      const tryPane = pane(host, 'Try things on');
      for (const [slot, label] of [['hat', 'Hat'], ['neck', 'Neck'], ['face', 'Eyes']]) {
        row(tryPane, label, select(accOptions(slot), view.equip[slot] || '',
          (v) => { view.equip[slot] = v || null; api.refresh(); }));
      }
      tryPane.appendChild(el('p', 'hint',
        'Accessories place themselves from the head you drew. If a hat sits wrong, '
        + 'that is the head telling you something — usually that the crown or the eye '
        + 'line is not where you think it is.'));

      // ---- Face ---------------------------------------------------------
      const fp = pane(host, 'Face');
      fp.appendChild(el('p', 'hint',
        'The face is printed on top from these numbers — it is not something you '
        + 'draw. Move them until the eyes land where the head wants them.'));
      slider(fp, 'Eye line', 20, 60, 1, () => doc.face.eyeY, (v) => { doc.face.eyeY = v; api.editor.render(); }, api);
      slider(fp, 'Eye gap', 3, 16, 1, () => doc.face.eyeGap, (v) => { doc.face.eyeGap = v; api.editor.render(); }, api);
      slider(fp, 'Eye size', 0.5, 1.6, 0.05, () => doc.face.eyeScale, (v) => { doc.face.eyeScale = v; }, api);
      slider(fp, 'Mouth', 30, 66, 1, () => doc.face.mouthY, (v) => { doc.face.mouthY = v; }, api);
      slider(fp, 'Brow', 18, 55, 1, () => doc.face.browY, (v) => { doc.face.browY = v; }, api);
      slider(fp, 'Ear top', 10, 50, 1, () => doc.earTop, (v) => { doc.earTop = v; }, api);

      row(fp, 'Eye style', select(Object.keys(TB.faces.EYES), doc.eyes,
        (v) => { doc.eyes = v; api.refresh(); }));
      row(fp, 'Mouth style', select(Object.keys(TB.faces.MOUTHS), doc.mouth,
        (v) => { doc.mouth = v; api.refresh(); }));
      row(fp, 'Arms', select(Object.keys(TB.species.ARMS), doc.arm,
        (v) => { doc.arm = v; api.refresh(); }));

      const ht = el('input'); ht.type = 'checkbox'; ht.checked = !!doc.frontIsHeadTop;
      const htLab = el('label', 'check');
      htLab.appendChild(ht);
      htLab.appendChild(el('span', null, 'Front layer is the top of the head'));
      fp.appendChild(htLab);
      ht.onchange = () => { doc.frontIsHeadTop = ht.checked; api.refresh(); };
      fp.appendChild(el('p', 'hint',
        'Leave that off for ears and horns — a hat goes over them. Turn it on only '
        + "when the front layer IS the highest part of the head, like a frog's eye "
        + 'bulges, so hats rest on it instead of at skull level.'));

      /* ---- Behaviour ----------------------------------------------------
         The document model has carried `idle` and `lines` from the start and
         no studio ever exposed them, so every friend drawn in one came out
         with the default two routines and no voice. */
      const bp = pane(host, 'Behaviour');
      bp.appendChild(el('p', 'hint',
        'Idle routines this creature may play, and the things it says. Both have '
        + 'always been part of a species and neither had a control until now.'));

      const idleBox = el('div', 'chips');
      const drawIdles = () => {
        idleBox.innerHTML = '';
        for (const name of Object.keys(TB.anim.IDLES || {})) {
          const on = doc.idle.indexOf(name) !== -1;
          const b = el('button', on ? 'on' : null, name);
          b.onclick = () => {
            const i = doc.idle.indexOf(name);
            if (i === -1) doc.idle.push(name); else doc.idle.splice(i, 1);
            if (!doc.idle.length) doc.idle.push('blinkslow');
            drawIdles();
            api.refresh();
          };
          idleBox.appendChild(b);
        }
      };
      drawIdles();
      bp.appendChild(idleBox);

      const lines = el('textarea');
      lines.rows = 4;
      lines.value = (doc.lines || []).join('\n');
      lines.oninput = () => {
        doc.lines = lines.value.split('\n').map((s) => s.trim()).filter(Boolean);
        if (!doc.lines.length) doc.lines = ['...'];
        api.refresh();
      };
      const lw = el('label', 'col');
      lw.appendChild(el('span', null, 'Lines (one per row)'));
      lw.appendChild(lines);
      bp.appendChild(lw);

      // ---- extra identity fields ----------------------------------------
      const idh = api.el('modeIdentity');
      idh.innerHTML = '';
      const kind = el('input'); kind.type = 'text'; kind.value = doc.kind || '';
      kind.oninput = () => { doc.kind = kind.value; api.refresh(); };
      row(idh, 'Kind', kind);
      const blurb = el('textarea'); blurb.rows = 2; blurb.value = doc.blurb || '';
      blurb.oninput = () => { doc.blurb = blurb.value; api.refresh(); };
      const bw = el('label', 'col');
      bw.appendChild(el('span', null, 'Blurb'));
      bw.appendChild(blurb);
      idh.appendChild(bw);

      if (view.animate) kick();
    },

    /** Every mood at once — the fastest way to see a face fall apart. */
    sheet(doc, api) {
      ensureCanvas();
      const sp = TB.doc.toSpecies(doc);
      TB.species.SPECIES[sp.id] = sp;
      const moods = Object.keys(TB.anim.MOODS || {});
      const shots = [];
      for (const m of moods) {
        const a = new TB.anim.Animator();
        a.setMood(m, 9999);
        a.idleTime = 3;
        const pose = a.update(1 / 60, sp, {});
        TB.render.draw({
          species: sp.id, palette: view.palette || doc.pal, backdrop: 'none', hour: 14,
          equip: view.equip, anim: pose, fx: [], floaters: [], keyGlow: null,
          noBoard: !!TB.studioNoBoard,
        }, 2);
        const c = document.createElement('canvas');
        c.width = cv.width; c.height = cv.height;
        c.getContext('2d').drawImage(cv, 0, 0);
        shots.push({ c, m });
      }
      const cols = Math.ceil(Math.sqrt(shots.length));
      const rows = Math.ceil(shots.length / cols);
      const out = document.createElement('canvas');
      out.width = cols * shots[0].c.width;
      out.height = rows * shots[0].c.height;
      const cx = out.getContext('2d');
      cx.imageSmoothingEnabled = false;
      cx.fillStyle = '#15131f';
      cx.fillRect(0, 0, out.width, out.height);
      shots.forEach((s, i) => {
        cx.drawImage(s.c, (i % cols) * s.c.width, Math.floor(i / cols) * s.c.height);
      });
      return out;
    },
  });
})(window.TB = window.TB || {});
