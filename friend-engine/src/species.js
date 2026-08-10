/* VENDORED from typagotchi src/js/art/species.js -- do not edit here.
   Mechanism only: the content tables were cut out for host injection.
   Re-sync with: node tools/extract.js                                      */
/* =============================================================
   species.js — the little friends
   -------------------------------------------------------------
   Every companion is drawn into three 64x72 layers that share one
   coordinate space, so composing them is a straight blit:

       HEAD_C = (32,30)   head centre
       BODY_C = (32,54)   body centre
       desk line at y=62

   Each species draws a flat silhouette; pixbuf's outline+shade
   passes turn it into finished pixel art, which is what keeps ten
   very different animals looking like one set.
   ============================================================= */
module.exports = function install(TB) {
  'use strict';
  const P = TB.px, S = P.S;

  const PW = 80, PH = 88;
  const HAT_HALF = 15;      // how wide a hat reaches, for socket measurement
  const HX = 34, HY = 44;   // head centre
  const BX = 34, BY = 68;   // body centre
  const DESK = 76;

  // ---- shared building blocks -------------------------------------

  /** generic seated torso; `w`/`h` tune the build (chonky vs slim) */
  function torso(B, w, h, bellyW, bellyH) {
    P.ell(B, BX, BY, w, h, S.BASE);
    P.ell(B, BX, BY - 1, w - 2, h - 1, S.BASE);
    if (bellyW) P.ell(B, BX, BY + 2, bellyW - 2, bellyH - 3, S.BELLY);
  }
  /** two feet peeking out at the bottom of the torso */
  function feet(B, spread, w, slot) {
    for (const d of [-1, 1]) P.ell(B, BX + d * spread, BY + 9, w, 3, slot === undefined ? S.BASE : slot);
  }
  /**
   * Pointed ear. Vertices are (inner base, outer base, tip) — the tip is the
   * one that sticks up and out. The inner cup is the same triangle pulled
   * 38% toward its centroid, which keeps a consistent rim on every species.
   */
  function earPoint(B, xi, yi, xo, yo, xt, yt, inner) {
    P.tri(B, xi, yi, xo, yo, xt, yt, S.BASE);
    if (inner) {
      const cx = (xi + xo + xt) / 3, cy = (yi + yo + yt) / 3, k = 0.48;
      P.tri(B,
        xi + (cx - xi) * k, yi + (cy - yi) * k,
        xo + (cx - xo) * k, yo + (cy - yo) * k,
        xt + (cx - xt) * k, yt + (cy - yt) * k, S.INNER);
    }
  }
  /** the classic mouse-ear */
  function earCircle(B, cx, cy, r, inner) {
    P.ell(B, cx, cy, r, r, S.BASE);
    if (inner) P.ell(B, cx, cy + 1, r - 2, r - 2, S.INNER);
  }

  // ---- arms --------------------------------------------------------
  const ARMS = {
    paw: `
.ooo.
o222o
o122o
o122o
o1223
o2233
oiiio
oiiio
.ooo.`,
    wing: `
.oo..
o22o.
o122o
o122o
o1223
o1223
o2333
.o33o
..ooo`,
    flipper: `
.oo..
o22o.
o122o
o1223
o1223
o2233
.o233
.o33o
..oo.`,
    claw: `
.ooo.
o222o
o122o
o1223
o2233
oaaao
oaAao
.aaa.
.ooo.`,
    nub: `
..oo.
.o22o
.o122
.o122
.o223
.o233
.oiio
..oo.`,
  };

  /* Creature table -- injected by the host via createEngine({species}). */
  const SPECIES = {};

  // ---- rig assembly -------------------------------------------------

  /** Build the three finished layers for a species. Cached by the renderer. */
  /**
   * Attachment sockets, measured from the sprite that was actually drawn.
   *
   * Accessories used to be positioned from module constants tuned against
   * Momo's head, so anything with a different skull wore them badly — Pip's
   * head sits lower and wider, so hats floated. Ten hand-tuned rigs would go
   * stale the moment a head changed, so we read the geometry back out of the
   * finished buffer instead.
   *
   * Two buffers go in, because the two questions want different silhouettes.
   * `skull` is the head with the front-layer parts removed, and answers "how
   * high does a hat sit" — otherwise a hat balances on an ear tip. `full` is
   * everything, and answers "how wide is the head here" — subtracting the ears
   * also punches holes in the skull where the two overlap, which read as a head
   * a third of its real width.
   */
  function sockets(skull, full, sp, eyesOccluded) {
    const rowsOf = buf => {
      const rows = [];
      for (let y = 0; y < buf.h; y++) {
        let min = -1, max = -1;
        for (let x = 0; x < buf.w; x++) {
          if (buf.d[y * buf.w + x] !== 0) { if (min < 0) min = x; max = x; }
        }
        rows[y] = min < 0 ? null : { min: min, max: max, w: max - min + 1, cx: (min + max) / 2 };
      }
      return rows;
    };
    const head = skull;
    const rows = rowsOf(skull);
    const fullRows = rowsOf(full);
    let widest = 0, widestY = 0, firstY = -1, lastY = 0;
    for (let y = 0; y < rows.length; y++) {
      if (!rows[y]) continue;
      if (firstY < 0) firstY = y;
      lastY = y;
      if (rows[y].w > widest) { widest = rows[y].w; widestY = y; }
    }
    if (firstY < 0) return fallbackSockets(sp);

    /* Finding the crown by watching the silhouette narrow does not work here:
       cat and shiba ears sit at the *outer edge* of the skull, so the outline
       never narrows and the walk-up runs all the way to the ear tips.

       Every one of the ten does leave the dead-centre columns clear above the
       skull though — ears, horns, tufts and crests are all mounted off-centre,
       and even the frog's eye domes leave a gap between them. So the topmost
       pixel in a narrow central band is the crown, reliably. */
    const cx = HX;
    /* Test real pixels, not the row's bounding span: a row containing two ears
       reports min..max stretching right across the empty gap between them, so
       span arithmetic says "the centre is covered" when it plainly is not. */
    const solidIn = (y, x0, x1) => {
      if (y < 0 || y >= head.h) return false;
      const lo = Math.max(0, x0 | 0), hi = Math.min(head.w - 1, x1 | 0);
      for (let x = lo; x <= hi; x++) if (head.d[y * head.w + x] !== 0) return true;
      return false;
    };

    /* Crown = the highest point of the head across the width a hat covers, not
       the highest point at dead centre. Pip's eye bulges are the top of his
       head but they straddle the centre line rather than crossing it, so a
       centre-column reading came back level with his eyes and put every hat
       across his face. Ears are already out of this buffer, so they cannot
       lift the reading the way they would on the full silhouette. */
    let crownY = firstY;
    for (let y = firstY; y <= lastY; y++) {
      if (solidIn(y, cx - HAT_HALF, cx + HAT_HALF)) { crownY = y; break; }
    }

    /* Half-width of the whole head at a given row. A hat band needs the width
       where the band actually sits, which is not the widest row — the frog's
       skull keeps widening well below its crown. Measured on the full
       silhouette: a band should clear the ears, not thread between them. */
    const rxAt = y => {
      const r = fullRows[Math.round(y)];
      return r ? Math.round(Math.max(r.cx - r.min, r.max - r.cx)) : 0;
    };
    /** Topmost solid row within a column range, so a brim can follow the head. */
    const topAt = (x0, x1) => {
      for (let y = firstY; y <= lastY; y++) if (solidIn(y, x0, x1)) return y;
      return crownY;
    };

    return {
      cx: cx,
      crownY: crownY,                       // top of the skull, ignoring ears
      topY: firstY,                         // topmost pixel, ears included
      chinY: lastY,
      rx: rxAt(crownY + 6),                 // width where a hat band sits
      maxRx: Math.round(widest / 2),
      earUp: Math.max(0, crownY - firstY),  // how far ears rise above the crown
      rxAt: rxAt, topAt: topAt,
      browY: (sp.face && sp.face.browY) !== undefined ? sp.face.browY : crownY + 8,
      eyeY: (sp.face && sp.face.eyeY) !== undefined ? sp.face.eyeY : crownY + 12,
      eyeGap: (sp.face && sp.face.eyeGap) !== undefined ? sp.face.eyeGap : 7,
      // Measured, not assumed: true only when the front layer actually covers
      // this species' eyes, which is Pip's bulges and nobody else's ears.
      eyesOccluded: !!eyesOccluded,
      neckY: lastY - 2,
    };
  }

  function fallbackSockets(sp) {
    return {
      cx: HX, crownY: HY - 12, topY: HY - 18, chinY: HY + 12,
      rx: 14, maxRx: 15, earUp: 6,
      rxAt: () => 14, topAt: () => HY - 12,
      browY: (sp.face && sp.face.browY) || HY - 6,
      eyeY: (sp.face && sp.face.eyeY) || HY + 1,
      neckY: HY + 10,
    };
  }

  function build(sp) {
    const head = P.Buf(PW, PH), body = P.Buf(PW, PH);
    const backs = [];

    sp.head(head);
    P.outline(head);
    P.shade(head, P.FUR_SHADE);
    if (sp.headDetail) sp.headDetail(head);

    sp.body(body);
    P.outline(body);
    P.shade(body, P.FUR_SHADE);
    if (sp.bodyDetail) sp.bodyDetail(body);

    for (let f = 0; f < 5; f++) {
      const b = P.Buf(PW, PH);
      const sway = [-2, -1, 0, 1, 2][f];
      if (sp.back) sp.back(b, sway);
      P.outline(b);
      P.shade(b, P.FUR_SHADE);
      backs.push(b);
    }

    const arm = P.sprite(ARMS[sp.arm] || ARMS.paw, sp.id + ':arm');

    /* The bits that sit in front of headwear — ears, horns, tufts, the frog's
       eye bulges. `front()` only describes a *region*; the pixels are copied
       out of the finished head, so with nothing equipped this repaints exactly
       what is already there and the creature is unchanged. With a hat on, it
       gets painted after the hat, so the hat rests on the skull and the ears
       come through it. */
    let frontBuf = null, skull = head, eyesOccluded = false, frontMask = null;
    if (sp.front) {
      const stencil = P.Buf(PW, PH);
      sp.front(stencil);
      let mask = dilate(stencil);
      // a species can cut regions back out — see the frog's eyes
      if (sp.frontHole) {
        const hole = P.Buf(PW, PH);
        sp.frontHole(hole);
        mask = subtract(mask, hole);
      }
      /* Whether it counts as the *top* of the head is a separate question from
         whether it paints in front, and the two answers differ. Ears and horns
         are things a hat goes over, so they come out of the silhouette when
         deciding where the hat sits — otherwise it balances on an ear tip. Pip's
         eye bulges are the opposite: they are the top of his head and a hat
         rests on them. Subtracting them put his hats down at skull level, which
         on a frog is eye level. */
      if (!sp.frontIsHeadTop) skull = subtract(head, mask);

      /* And whether the overlay covers the eyes is a third question, answered by
         looking rather than assuming: Pip's bulges carry his eyes, Momo's ears
         are nowhere near hers. It decides whether a hat needs holding off the
         eye line, since one painted over cannot cover them anyway. */
      eyesOccluded = maskOverEyes(mask, sp);
      frontMask = mask;
    }

    // sockets are measured on the skull alone, so a hat lands on the head
    // itself rather than balancing on an ear tip
    const sk = sockets(skull, head, sp, eyesOccluded);

    if (frontMask) {
      /* Only the part above the brim line gets painted over headwear.
         Putting the whole ear in front let Momo's, Tofu's and Kiko's ears eat
         most of the hat — Tofu's beanie came out a nub between two big ears.
         A real hat covers the base of an ear and lets the tip through, which is
         both what it should look like and what leaves the hat visible.
         Pip is exempt: his bulges are the head, and clipping them would put the
         hat back in his eyes. */
      const paintMask = sp.frontIsHeadTop ? frontMask : clipBelow(frontMask, sk.crownY + 4);
      frontBuf = maskCopy(head, paintMask);
    }

    return {
      head: head, body: body, backs: backs, arm: arm,
      front: frontBuf, sk: sk,
    };
  }

  /** Drop everything at or below `y` from a stencil. */
  function clipBelow(A, y) {
    const B = P.Buf(A.w, A.h);
    for (let row = 0; row < Math.min(y, A.h); row++) {
      B.d.set(A.d.subarray(row * A.w, (row + 1) * A.w), row * A.w);
    }
    return B;
  }

  /**
   * Does this front-layer region actually cover the eyes?
   *
   * Needs to be most of them, not a stray pixel: Nori's gills clip the outer
   * corner of her eye box without hiding anything, and treating that as
   * "covered" would have exempted her from the rule that keeps hats off eyes —
   * which is the exact species whose hat was covering them.
   */
  function maskOverEyes(mask, sp) {
    const gap = (sp.face && sp.face.eyeGap) || 7;
    const ey = (sp.face && sp.face.eyeY) || HY;
    let n = 0;
    for (const d of [-1, 1]) {
      const cx = HX + d * gap;
      for (let y = ey - 3; y <= ey + 3; y++) {
        for (let x = cx - 3; x <= cx + 3; x++) {
          if (x < 0 || y < 0 || x >= mask.w || y >= mask.h) continue;
          if (mask.d[y * mask.w + x] !== 0) n++;
        }
      }
    }
    return n >= 40;                       // of 98 cells across the two eyes
  }

  /** Grow a stencil by one pixel, to take in the outline the head grew around it. */
  function dilate(A) {
    const B = P.Buf(A.w, A.h);
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      if (A.d[y * A.w + x] === 0) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < A.w && ny < A.h) B.d[ny * A.w + nx] = 1;
      }
    }
    return B;
  }
  /** The finished pixels of `src` that fall inside `mask`. */
  function maskCopy(src, mask) {
    const B = P.Buf(src.w, src.h);
    for (let i = 0; i < src.d.length; i++) if (mask.d[i] !== 0) B.d[i] = src.d[i];
    return B;
  }
  /** The finished pixels of `src` that fall outside `mask`. */
  function subtract(src, mask) {
    const B = P.Buf(src.w, src.h);
    for (let i = 0; i < src.d.length; i++) if (mask.d[i] === 0) B.d[i] = src.d[i];
    return B;
  }

  const ORDER = [];

  TB.species = {
    SPECIES: SPECIES, ORDER: ORDER, build: build, ARMS: ARMS,
    PW: PW, PH: PH, HX: HX, HY: HY, BX: BX, BY: BY, DESK: DESK,
    HAT_HALF: HAT_HALF,
    /* shape helpers, exposed for host-authored creatures */
    torso: torso, feet: feet, earPoint: earPoint, earCircle: earCircle,
  };
};
