'use strict';

/* Render without a browser.

   The vendored renderer draws through a canvas 2D context, but only ever uses
   it to allocate an ImageData and hand it back -- every pixel is plotted into
   that buffer by hand. So a stub context that captures the ImageData is enough
   to run the whole pipeline in Node, which is what makes baking sprites on a
   build machine and previewing layouts off-device possible.

   Same approach typagotchi's own tools/sheet.js uses. */

/* Every ImageData minted by any stub context lands here.
   This is shared rather than per-canvas on purpose. The renderer keeps its
   pixels on an OFFSCREEN canvas it creates itself in init() and only ever
   drawImage()s that onto the visible one, so capturing per-canvas would hand
   back the empty visible buffer. It allocates exactly one ImageData and then
   mutates it in place every frame, so the newest one is always the right one. */
let lastImageData = null;

function stubContext() {
  return {
    imageSmoothingEnabled: false,
    createImageData(w, h) {
      lastImageData = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
      return lastImageData;
    },
    putImageData() {}, drawImage() {}, clearRect() {}, fillRect() {}, fillText() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
}

/**
 * A canvas-shaped object the renderer accepts, plus access to what it drew.
 * @returns {{canvas: object, latest: function}} `latest()` is the live
 *          ImageData: {width, height, data} with RGBA bytes.
 */
function createHeadlessCanvas() {
  const ctx = stubContext();
  const canvas = {
    width: 1, height: 1, style: {},
    getContext: () => ctx,
    toDataURL: () => '',
  };
  return { canvas, latest: () => lastImageData };
}

/**
 * The vendored renderer calls bare `document.createElement('canvas')` for its
 * offscreen buffer, so a global has to exist. Installs a minimal one only if
 * the environment has none, and returns a function that puts things back.
 *
 * Global mutation is unpleasant, but the alternative is patching the vendored
 * renderer, which would make every future re-sync a merge conflict.
 */
function installGlobals() {
  const g = globalThis;
  const had = Object.prototype.hasOwnProperty.call(g, 'document');
  if (had) return () => {};
  g.document = {
    createElement: () => createHeadlessCanvas().canvas,
    addEventListener() {},
  };
  return () => { delete g.document; };
}

// ---- minimal RGBA PNG writer (no dependencies) ------------------------
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

/** Encode RGBA bytes as a PNG buffer. */
function encodePNG(width, height, rgba) {
  const zlib = require('zlib');
  const src = Buffer.from(rgba.buffer || rgba, rgba.byteOffset || 0, width * height * 4);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    src.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // colour type: RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writePNG(file, width, height, rgba) {
  const fs = require('fs');
  const path = require('path');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encodePNG(width, height, rgba));
}

/** Crop RGBA rows to `height`, returning a new view. Used to trim furniture. */
function cropRows(width, rgba, height) {
  return rgba.subarray(0, width * height * 4);
}

module.exports = { createHeadlessCanvas, installGlobals, encodePNG, writePNG, cropRows };
