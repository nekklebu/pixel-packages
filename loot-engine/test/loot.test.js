'use strict';

const assert = require('assert');
const { createLoot, createAchievements, memoryStore, DEFAULT_CRATES } = require('..');

/* Seeded RNG so a failure is reproducible. Math.random() in a loot test just
   produces flaky suites that get ignored. */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const REGISTRY = [
  { kind: 'palette', id: 'p_c1', name: 'Common One', rarity: 'common' },
  { kind: 'palette', id: 'p_c2', name: 'Common Two', rarity: 'common' },
  { kind: 'palette', id: 'p_u1', name: 'Uncommon One', rarity: 'uncommon' },
  { kind: 'palette', id: 'p_r1', name: 'Rare One', rarity: 'rare' },
  { kind: 'palette', id: 'p_r2', name: 'Rare Two', rarity: 'rare' },
  { kind: 'palette', id: 'p_e1', name: 'Epic One', rarity: 'epic' },
  { kind: 'palette', id: 'p_ub', name: 'Uber One', rarity: 'uber' },
  { kind: 'hat', id: 'h_c1', name: 'Common Hat', rarity: 'common' },
  // gated: should never drop until the newt is owned
  { kind: 'hat', id: 'h_newt', name: 'Newt Hat', rarity: 'common', requires: { kind: 'species', id: 'newt' } },
  { kind: 'species', id: 'toad', name: 'Toad', rarity: 'common' },
  { kind: 'species', id: 'newt', name: 'Newt', rarity: 'rare' },
];

function build(overrides) {
  return createLoot(Object.assign({
    store: memoryStore(),
    registry: REGISTRY,
    random: mulberry32(7),
    crates: {
      // common-only, so any rare/epic that appears must have come from pity
      plain: { id: 'plain', name: 'Plain', cost: 100, pulls: 1, weights: { common: 100 } },
      ubers: { id: 'ubers', name: 'Ubers', cost: 100, pulls: 1, weights: { uber: 100 } },
      eggs: { id: 'eggs', name: 'Eggs', cost: 100, pulls: 1, weights: { common: 70, rare: 30 }, pools: ['species'] },
    },
  }, overrides || {}));
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (e) {
    console.error('  FAIL ' + name + '\n       ' + e.message);
    process.exitCode = 1;
  }
}

console.log('loot-engine');

test('pity guarantees a rare by the 10th pull', () => {
  const loot = build();
  loot.award('plain', 30);
  const rarities = [];
  for (let i = 0; i < 10; i++) rarities.push(loot.open('plain').results[0].rarity);
  assert(rarities.includes('rare'), 'no rare in first 10: ' + rarities.join(','));
  // and the counter reset, so it is not rare forever after
  assert.strictEqual(loot.state().pity.rare, 0);
});

test('pity guarantees an epic by the 40th pull', () => {
  const loot = build();
  loot.award('plain', 60);
  const rarities = [];
  for (let i = 0; i < 40; i++) rarities.push(loot.open('plain').results[0].rarity);
  assert(rarities.includes('epic'), 'no epic in first 40');
});

test('pity never manufactures an uber', () => {
  const loot = build();
  loot.award('plain', 100);
  for (let i = 0; i < 100; i++) {
    const r = loot.open('plain').results[0];
    assert.notStrictEqual(r.rarity, 'uber', 'pity conjured an uber from a common-only crate');
  }
});

test('a natural uber is not demoted by the epic guarantee', () => {
  const loot = build();
  loot.state().pity.epic = 99; // epic guarantee is overdue
  loot.award('ubers', 1);
  assert.strictEqual(loot.open('ubers').results[0].rarity, 'uber');
});

test('gated items stay out of the pool until the requirement is owned', () => {
  const loot = build();
  loot.award('plain', 40);
  for (let i = 0; i < 40; i++) {
    const r = loot.open('plain').results[0];
    if (r.id === 'h_newt') assert.fail('gated hat dropped without owning the newt');
  }
  assert(!loot.owns('hat', 'h_newt'));
});

test('duplicates pay dust instead of nothing', () => {
  const loot = build();
  loot.award('plain', 60);
  for (let i = 0; i < 60; i++) loot.open('plain');
  assert(loot.state().stats.dupes > 0, 'expected some duplicates over 60 pulls');
  assert(loot.state().dust > 0, 'duplicates produced no dust');
});

test('dust accrues BEFORE the collection is exhausted', () => {
  /* The regression this exists for, and the reason the test above did not
     catch it: an unconditional preference for unowned items makes a duplicate
     impossible until every item of a rarity is already held. Dust is the
     exchange's only currency, so it stayed at 0 through the entire early game
     while reveal-on-pull kept filling the shop with things to want. A 26-week
     simulation opened 30 crates, reached 22/52, and ended on `dust 0`.

     The old test passed throughout, because its registry holds three commons
     and 60 pulls exhaust it on the way past. Proving the mechanism is not the
     same as proving it is reachable. */
  const big = [];
  for (let i = 0; i < 40; i++) {
    big.push({ kind: 'palette', id: 'b' + i, name: 'Big ' + i, rarity: 'common' });
  }
  const loot = build({ registry: big, dupeChance: 0.35, random: mulberry32(3) });
  loot.award('plain', 30);
  for (let i = 0; i < 30; i++) loot.open('plain');

  /* Assert the SETUP too. Without this the test silently degrades into the
     old one the moment the registry or pull count changes. */
  const unowned = big.filter((i) => !loot.owns(i.kind, i.id));
  assert(unowned.length > 0, 'test is invalid: the pool was exhausted, so dust proves nothing');
  assert(loot.state().dust > 0, 'no dust while items remain unowned — the exchange has no currency');
});

test('dustMultiplier scales the duplicate payout', () => {
  /* Crumb's `scrounge` perk sets this to 1.5 and, for the entire life of the
     project, nothing read it. */
  const run = (mult) => {
    const loot = build({ dustMultiplier: mult, random: mulberry32(11) });
    loot.award('plain', 40);
    for (let i = 0; i < 40; i++) loot.open('plain');
    return loot.state().dust;
  };
  const plain = run(1);
  const scrounged = run(1.5);
  assert(plain > 0, 'no dupes at all — this test cannot measure anything');
  assert(scrounged > plain, 'scrounge paid no more than no perk at all');
  /* Same seed, same pull sequence, so the only difference is the multiplier.
     Not exact: each dupe rounds on its own, so a rare pays 68 rather than
     67.5. Close enough to prove it is applied per-dupe and not, say, once. */
  const ratio = scrounged / plain;
  assert(ratio > 1.45 && ratio < 1.55, 'expected ~1.5x, got ' + ratio.toFixed(3));
});

test('pulls reveal unowned items so the exchange has stock', () => {
  const loot = build();
  loot.award('plain', 6);
  for (let i = 0; i < 6; i++) loot.open('plain');
  const stock = loot.exchangeable();
  assert(stock.length > 0, 'exchange is empty -- reveal-on-pull is not working');
  for (const i of stock) assert(!loot.owns(i.kind, i.id));
});

test('dust redeems a specific seen item, and uber is never redeemable', () => {
  const loot = build();
  loot.reveal('palette', 'p_r1');
  loot.reveal('palette', 'p_ub');
  loot.state().dust = 10000;
  assert(loot.redeem('palette', 'p_r1').ok);
  assert(loot.owns('palette', 'p_r1'));
  assert(loot.redeem('palette', 'p_ub').error, 'uber should not be purchasable');
  assert(loot.redeem('palette', 'p_c1').error, 'unseen item should not be purchasable');
});

test('crate price rises with the collection and lifts at 100%', () => {
  const loot = build();
  const base = loot.priceOf('plain');
  for (const i of REGISTRY) if (i.rarity !== 'uber') loot.grant(i.kind, i.id);
  assert.strictEqual(loot.attainablePct(), 1);
  assert.strictEqual(loot.priceOf('plain'), base, 'surcharge should lift once everything attainable is owned');

  const half = build();
  half.grant('palette', 'p_c1');
  half.grant('palette', 'p_c2');
  half.grant('palette', 'p_u1');
  assert(half.priceOf('plain') > base, 'price should rise partway through the collection');
});

test('earn and buy move the balance', () => {
  const loot = build();
  assert.strictEqual(loot.buy('plain').error !== undefined, true, 'broke with no balance');
  loot.earn(1000, 'test-faucet');
  assert(loot.buy('plain').ok);
  assert.strictEqual(loot.state().stats.earned['test-faucet'], 1000);
  assert.strictEqual(loot.state().crates.plain, 1);
});

test('an exclusive pool only yields its own kind', () => {
  const loot = build();
  loot.award('eggs', 12);
  for (let i = 0; i < 12; i++) {
    const r = loot.open('eggs').results[0];
    assert.strictEqual(r.kind, 'species', 'egg crate yielded a ' + r.kind);
  }
});

test('achievements grant once and are one-way', () => {
  const loot = build();
  const unlocked = [];
  const ach = createAchievements({
    loot,
    onUnlock: (a) => unlocked.push(a.id),
    list: [
      { id: 'first', name: 'First', desc: 'Open a crate.', reward: { crate: 'plain' }, check: (s) => s.stats.cratesOpened >= 1 },
      { id: 'boom', name: 'Boom', desc: 'Never.', reward: { dust: 5 }, check: () => { throw new Error('bad predicate'); } },
    ],
  });
  assert.deepStrictEqual(ach.check().map((a) => a.id), []);
  loot.award('plain', 1);
  loot.open('plain');
  assert.deepStrictEqual(ach.check().map((a) => a.id), ['first']);
  assert.deepStrictEqual(ach.check().map((a) => a.id), [], 'granted twice');
  assert.deepStrictEqual(unlocked, ['first']);
  assert.strictEqual(ach.progress().done, 1);
});

test('state survives a round trip through the store', () => {
  const store = memoryStore();
  const a = createLoot({ store, registry: REGISTRY, random: mulberry32(3) });
  a.earn(500, 'x');
  a.grant('palette', 'p_c1');
  const b = createLoot({ store, registry: REGISTRY, random: mulberry32(3) });
  assert.strictEqual(b.state().balance, 500);
  assert(b.owns('palette', 'p_c1'));
});

console.log(`\n${passed} passed${process.exitCode ? ', SOME FAILED' : ''}`);
