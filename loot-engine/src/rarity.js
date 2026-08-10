'use strict';

/* Rarity tiers. `dupe` is what a duplicate converts to in soft currency;
   `price` is what the exchange charges for that tier.

   Uber sits outside the economy deliberately: no pity counter can conjure one
   and no amount of currency can buy one. Rolling it is the only way in. That
   is what makes it a chase rather than a purchase, so noPity/noExchange are
   load-bearing rather than incidental. */
const DEFAULT_RARITY = {
  starter: { label: 'Starter', color: '#8f95ad', dupe: 3, price: 30 },
  common: { label: 'Common', color: '#9fd8b0', dupe: 6, price: 45 },
  uncommon: { label: 'Uncommon', color: '#7fb0f0', dupe: 16, price: 120 },
  rare: { label: 'Rare', color: '#c78ff0', dupe: 45, price: 320 },
  epic: { label: 'Epic', color: '#ffcf6b', dupe: 140, price: 900 },
  uber: { label: 'UBER', color: '#ff6fd8', dupe: 500, noExchange: true, noPity: true },
};

/** Weakest to strongest. Comparisons and pity step-downs rely on this order. */
const DEFAULT_ORDER = ['starter', 'common', 'uncommon', 'rare', 'epic', 'uber'];

module.exports = { DEFAULT_RARITY, DEFAULT_ORDER };
