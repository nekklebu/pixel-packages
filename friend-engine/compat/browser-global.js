'use strict';

/* Migration path for typagotchi.

   Upstream loads the art modules as <script> tags that each attach themselves
   to `window.TB`. This package is the same code with a different wrapper, so
   this shim puts it back on a global namespace and lets typagotchi adopt the
   package without changing how it consumes the modules.

   Caveat worth knowing up front: this is a CommonJS module, so it only helps if
   there is a bundler in the path. Plain <script src=...> tags cannot consume it
   as-is. For an unbundled drop-in you would need a build step that concatenates
   the src/ modules and calls install() on each -- roughly what tools/extract.js
   does in reverse.

   Nothing in the engine depends on this file. It exists so the two projects can
   converge on one copy of the renderer instead of drifting. */

const MODULES = ['pixbuf', 'palettes', 'species', 'accessories', 'faces', 'anim', 'renderer'];

/**
 * Install every art module onto a TB namespace, in dependency order.
 * @param {object} [win] defaults to globalThis
 * @returns {object} the TB namespace
 */
function installBrowserGlobals(win) {
  const w = win || globalThis;
  const TB = (w.TB = w.TB || {});
  for (const m of MODULES) require('../src/' + m)(TB);
  return TB;
}

module.exports = { installBrowserGlobals, MODULES };
