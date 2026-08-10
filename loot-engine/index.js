'use strict';

const { createLoot, blankState, defaultScarcity } = require('./src/loot');
const { createAchievements } = require('./src/achievements');
const { DEFAULT_RARITY, DEFAULT_ORDER } = require('./src/rarity');
const { DEFAULT_CRATES } = require('./src/crates');
const { memoryStore, fileStore, localStorageStore } = require('./src/store');

module.exports = {
  createLoot,
  createAchievements,
  blankState,
  defaultScarcity,
  DEFAULT_RARITY,
  DEFAULT_ORDER,
  DEFAULT_CRATES,
  memoryStore,
  fileStore,
  localStorageStore,
};
