'use strict';

/* Storage adapters. The engine only needs read()/write(), so a host can back it
   with localStorage, a file, or a database without the engine knowing. */

/** In-memory. For tests and simulations. */
function memoryStore(initial) {
  let data = initial ? JSON.parse(JSON.stringify(initial)) : null;
  return {
    read: () => (data ? JSON.parse(JSON.stringify(data)) : null),
    write: (state) => { data = JSON.parse(JSON.stringify(state)); },
  };
}

/**
 * JSON file on disk, written atomically via a temp file + rename so a crash
 * mid-write cannot leave a half-parsed save. `fs` is required lazily so this
 * module stays importable in a browser.
 */
function fileStore(filePath) {
  const fs = require('fs');
  const path = require('path');
  return {
    read() {
      try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch (e) {
        return null; // missing or corrupt -> start fresh
      }
    },
    write(state) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = filePath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n');
      fs.renameSync(tmp, filePath);
    },
  };
}

/** Browser localStorage, for an Electron or web host. */
function localStorageStore(key, storage) {
  const ls = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!ls) throw new Error('localStorageStore: no storage available');
  return {
    read() {
      try {
        const raw = ls.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    },
    write(state) { ls.setItem(key, JSON.stringify(state)); },
  };
}

module.exports = { memoryStore, fileStore, localStorageStore };
