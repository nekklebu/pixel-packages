'use strict';

/* Reference crate table, carried over from typagotchi where these weights were
   tuned against simulated players rather than guessed at.

   The SHAPE is the reusable part. The `cost` figures are not: they are priced
   in typing points, where a heavy day earns hundreds of thousands. Any host
   with a different faucet must override `cost` or nothing will ever be
   affordable. The weights, pulls and guarantees are worth keeping.

   Note the 0.05 uber weight in the cheapest crate. That is deliberate and was
   a fix, not an accident: when ubers lived only in the two dearest crates the
   whole early game had zero uber exposure, so raising the odds changed nothing
   because nobody was rolling. A lottery ticket in the cheap crate fixes the
   shape of the chase without making it common. */
const DEFAULT_CRATES = {
  scrap: {
    id: 'scrap', name: 'Scrap Crate', cost: 28000, pulls: 1, color: '#9fd8b0',
    blurb: 'Odds and ends found under the furniture.',
    weights: { common: 80, uncommon: 18, rare: 2, epic: 0, uber: 0.05 },
    pools: null, // null = every kind in the registry except those marked exclusive
  },
  cozy: {
    id: 'cozy', name: 'Cozy Crate', cost: 140000, pulls: 2, color: '#7fb0f0',
    blurb: 'Two pulls. Noticeably nicer things.',
    weights: { common: 45, uncommon: 40, rare: 13, epic: 2, uber: 0.5 },
    pools: null,
  },
  star: {
    id: 'star', name: 'Starlight Crate', cost: 450000, pulls: 3, color: '#c78ff0',
    blurb: 'Three pulls, nothing common. Guaranteed rare or better.',
    weights: { common: 0, uncommon: 30, rare: 52, epic: 18, uber: 4.0 },
    guarantee: 'rare',
    pools: null,
  },
  egg: {
    id: 'egg', name: 'Mystery Egg', cost: 600000, pulls: 1, color: '#ffcf6b',
    blurb: 'Something in here is alive. A new friend, guaranteed.',
    weights: { common: 55, rare: 33, epic: 12 },
    pools: ['species'],
  },
};

module.exports = { DEFAULT_CRATES };
