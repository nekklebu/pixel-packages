/* =============================================================
   studio.js — the shell, and the registry that makes it shared.

   The studio knows how to paint slots into layers, preview the result, and
   hand back pasteable source. It does NOT know what a document is. Each host
   registers the document types it cares about:

     typagotchi  — creatures
     pixelfriend — creatures, props, homes

   Creature mode ships here because it is the one both want. Anything else is
   the host's business.

   A MODE is:
     { id, label,
       kind: 'grid' | 'form',   grid = pixel editor, form = panels only
       doc,                     blank/encode/decode/toSource, and for grids
                                LAYERS/PAINTS/LAYER_HELP
       list()      -> ids to offer under "start from"
       from(id)    -> a document
       lut(doc)    -> slot -> colour, for displaying the grid
       preview(doc, api)        draw into api.previewCanvas
       panels(doc, api)         optional: build mode-specific controls
       pasteHint }
   ============================================================= */
(function (TB) {
  'use strict';
  const $ = (id) => document.getElementById(id);

  const MODES = [];
  let mode = null;
  let doc = null;
  let ed = null;

  function register(m) {
    MODES.push(m);
    return m;
  }
  function byId(id) { return MODES.find((m) => m.id === id); }

  /* Handed to every mode, so a host never reaches into the shell's internals. */
  const api = {
    get doc() { return doc; },
    get editor() { return ed; },
    get previewCanvas() { return $('prevCv'); },
    refresh: () => refresh(),
    /* Swap the document under the current mode. A mode needs this when one of
       its own controls changes the shape of the thing — an accessory moving to
       the desk slot gets a different canvas entirely. */
    reload: (d) => load(d),
    el: $,
    /** Say so when the studio cannot represent something faithfully. */
    warn(msg) {
      let el = $('warn');
      if (!el) {
        el = document.createElement('div');
        el.id = 'warn';
        el.style.cssText = 'margin:10px 0;padding:8px 10px;border-radius:8px;font-size:10px;'
          + 'line-height:1.5;background:#3a2436;border:1px solid #8f3348;color:#ffb0c4';
        $('right').insertBefore(el, $('right').firstChild);
      }
      el.style.display = msg ? 'block' : 'none';
      el.textContent = msg || '';
    },
  };

  // ------------------------------------------------------------- panels
  function buildPaints() {
    const host = $('paints');
    host.innerHTML = '';
    const paints = (mode.doc && mode.doc.PAINTS) || [];
    const lut = mode.lut ? mode.lut(doc) : [];
    for (const p of paints) {
      const b = document.createElement('button');
      const col = p.slot === 0 ? 'transparent' : (lut[p.slot] || '#ff00ff');
      b.innerHTML = `<span class="sw" style="background:${col}"></span>${p.name}`
        + `<span style="margin-left:auto;color:var(--dimmer)">${p.key}</span>`;
      b.dataset.slot = p.slot;
      b.onclick = () => { ed.paint = p.slot; markPaint(); };
      host.appendChild(b);
    }
    markPaint();
  }
  function markPaint() {
    for (const b of $('paints').children) b.classList.toggle('on', +b.dataset.slot === ed.paint);
  }

  function buildLayers() {
    const host = $('layers');
    host.innerHTML = '';
    const layers = doc.LAYERS || (mode.doc && mode.doc.LAYERS) || [];
    for (const k of layers) {
      const b = document.createElement('button');
      b.textContent = k;
      b.onclick = () => {
        ed.layer = k;
        for (const c of host.children) c.classList.toggle('on', c.textContent === k);
        $('layerHelp').textContent = ((mode.doc && mode.doc.LAYER_HELP) || {})[k] || '';
        ed.render();
      };
      host.appendChild(b);
    }
    if (host.children[0]) host.children[0].click();
  }

  function buildTools() {
    const host = $('tools');
    host.innerHTML = '';
    for (const t of TB.Editor.TOOLS) {
      const b = document.createElement('button');
      b.textContent = t;
      b.onclick = () => {
        ed.tool = t;
        for (const c of host.children) c.classList.toggle('on', c.textContent === t);
      };
      host.appendChild(b);
    }
    host.children[0].click();
  }

  function buildStartFrom() {
    const sel = $('startFrom');
    const items = mode.list ? mode.list() : [];
    sel.innerHTML = '<option value="">Start from…</option>'
      + items.map((i) => `<option value="${i}">${i}</option>`).join('');
    sel.onchange = () => {
      if (!sel.value) return;
      const d = mode.from && mode.from(sel.value);
      if (d) load(d);
      sel.value = '';
    };
  }

  function status(msg) {
    const n = $('status');
    if (n) n.textContent = msg || '';
  }

  // ------------------------------------------------------------- lifecycle
  function refresh() {
    $('src').value = mode.doc && mode.doc.toSource ? mode.doc.toSource(doc) : '';
    if (mode.preview) mode.preview(doc, api);
  }

  function load(d) {
    doc = d;
    $('idIn').value = doc.id || '';
    $('nameIn').value = doc.name || '';
    if (mode.kind === 'grid') {
      ed.lut = mode.lut ? mode.lut(doc) : ed.lut;
      ed.setDoc(doc);
      buildPaints();
      buildLayers();
    }
    const ml = $('modeLeft');
    if (ml) ml.innerHTML = '';        // whatever the last mode put there
    if (mode.panels) mode.panels(doc, api);
    api.warn(doc.warning || null);
    const sb = $('sheetBtn');
    if (sb) sb.style.display = mode.sheet ? '' : 'none';
    refresh();
    status(mode.kind === 'grid'
      ? `${doc.W || (TB.species && TB.species.PW)}×${doc.H || (TB.species && TB.species.PH)} · `
        + `${(doc.LAYERS || (mode.doc && mode.doc.LAYERS) || []).length} layers`
      : '');
  }

  function setMode(id) {
    mode = byId(id) || MODES[0];
    document.body.dataset.mode = mode.id;
    document.body.dataset.kind = mode.kind;
    for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === mode.id);
    $('pasteHint').textContent = mode.pasteHint || '';
    buildStartFrom();
    load(mode.doc.blank());
  }

  function buildModeButtons() {
    const host = $('modes');
    host.innerHTML = '';
    for (const m of MODES) {
      const b = document.createElement('button');
      b.textContent = m.label;
      b.dataset.mode = m.id;
      b.onclick = () => setMode(m.id);
      host.appendChild(b);
    }
  }

  function boot(startMode) {
    if (!MODES.length) throw new Error('studio: no modes registered');
    ed = new TB.Editor($('grid'), { onChange: refresh });
    buildModeButtons();
    buildTools();

    const bind = (id, fn) => { const n = $(id); if (n) fn(n); };

    bind('mirror', (n) => { n.onchange = () => { ed.mirror = n.checked; ed.render(); }; });
    bind('guides', (n) => { n.onchange = () => { ed.guides = n.checked; ed.render(); }; });
    bind('onion', (n) => { n.onchange = () => { ed.onion = n.checked; ed.render(); }; });
    bind('gridChk', (n) => { n.onchange = () => { ed.grid = n.checked; ed.render(); }; });
    bind('zoom', (n) => {
      const v = $('zoomVal');
      n.oninput = () => { ed.zoom = +n.value; if (v) v.textContent = n.value + '×'; ed.resize(); ed.render(); };
    });
    bind('brush', (n) => {
      const v = $('brushVal');
      n.oninput = () => { ed.size = +n.value; if (v) v.textContent = n.value; };
    });
    bind('undo', (n) => { n.onclick = () => { ed.undo(); refresh(); }; });
    bind('redo', (n) => { n.onclick = () => { ed.redo(); refresh(); }; });
    bind('clearLayer', (n) => {
      n.onclick = () => {
        ed.push();
        ed.buf().d.fill(0);
        ed.render();
        refresh();
      };
    });
    /* Mirror a layer onto itself. Drawing half a symmetric creature with mirror
       on and then turning mirror off used to mean the half you had not touched
       stayed empty; this bakes what you see. */
    bind('flipBtn', (n) => {
      n.onclick = () => {
        ed.push();
        const b = ed.buf();
        const ax = (doc.mirrorX !== undefined ? doc.mirrorX : (TB.species ? TB.species.HX : b.w >> 1));
        const src = Int8Array.from(b.d);
        for (let y = 0; y < b.h; y++) {
          for (let x = 0; x < b.w; x++) {
            const v = src[y * b.w + x];
            if (!v) continue;
            const mx = 2 * ax - x;
            if (mx >= 0 && mx < b.w) b.d[y * b.w + mx] = v;
          }
        }
        ed.render();
        refresh();
      };
    });
    bind('pngBtn', (n) => {
      n.onclick = () => {
        const src = mode.kind === 'form' ? $('roomPrev') : $('prevCv');
        const url = src.tagName === 'IMG' ? src.src : src.toDataURL();
        const a = document.createElement('a');
        a.href = url;
        a.download = (doc.id || 'untitled') + '.png';
        a.click();
      };
    });
    bind('sheetBtn', (n) => {
      n.onclick = () => {
        if (!mode.sheet) { status('this mode has no contact sheet'); return; }
        const cvs = mode.sheet(doc, api);
        const a = document.createElement('a');
        a.href = cvs.toDataURL();
        a.download = (doc.id || 'untitled') + '.moods.png';
        a.click();
      };
    });

    $('idIn').oninput = () => { doc.id = $('idIn').value.trim() || 'untitled'; refresh(); };
    $('nameIn').oninput = () => { doc.name = $('nameIn').value; refresh(); };

    $('newBtn').onclick = () => setMode(mode.id);
    $('copyBtn').onclick = () => {
      $('src').select();
      document.execCommand('copy');
      $('copyBtn').textContent = 'Copied';
      setTimeout(() => { $('copyBtn').textContent = 'Copy source'; }, 900);
    };
    $('saveBtn').onclick = () => {
      const blob = new Blob([JSON.stringify(mode.doc.encode(doc), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (doc.id || 'untitled') + '.' + mode.id + '.json';
      a.click();
    };
    $('openBtn').onclick = () => $('fileIn').click();
    $('fileIn').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        const obj = JSON.parse(r.result);
        /* Documents carry the mode that made them, so opening one switches to
           the right editor instead of decoding a jar as a creature. */
        const m = byId(obj.kindOf) || byId('creature');
        if (m.id !== mode.id) setMode(m.id);
        load(m.doc.decode(obj));
      };
      r.readAsText(f);
    };

    addEventListener('keydown', (ev) => {
      if (/input|textarea|select/i.test(ev.target.tagName)) return;
      if (ev.ctrlKey && ev.key.toLowerCase() === 'z') {
        if (ev.shiftKey) ed.redo(); else ed.undo();
        refresh(); return;
      }
      const t = { b: 'pencil', e: 'eraser', g: 'fill', l: 'line', r: 'rect', o: 'ellipse', i: 'picker' }[ev.key.toLowerCase()];
      if (t && !ev.ctrlKey) {
        ed.tool = t;
        for (const c of $('tools').children) c.classList.toggle('on', c.textContent === t);
        return;
      }
      if (ev.key.toLowerCase() === 'm') { ed.mirror = !ed.mirror; $('mirror').checked = ed.mirror; ed.render(); }
      const p = ((mode.doc && mode.doc.PAINTS) || []).find((x) => x.key === ev.key);
      if (p) { ed.paint = p.slot; markPaint(); }
    });

    setMode(startMode || MODES[0].id);
  }

  TB.Studio = { register, boot, MODES, api, status, get doc() { return doc; }, get editor() { return ed; } };
})(window.TB = window.TB || {});
