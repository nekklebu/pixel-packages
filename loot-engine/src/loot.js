'use strict';

const { DEFAULT_RARITY, DEFAULT_ORDER } = require('./rarity');
const { DEFAULT_CRATES } = require('./crates');

/* Two currencies, because they do different jobs and collapsing them removes
   the thing that stops bad luck feeling bad:
     balance — earned by the host's faucet, buys crates (a gamble)
     dust    — comes only from duplicates, buys a specific named item outright
   Dust is the apology for a dupe. If duplicates paid the same currency you buy
   crates with, a dupe would just be a smaller crate and would still feel like
   losing. */

function blankState() {
  return {
    v: 1,
    balance: 0,
    lifetimeBalance: 0,
    dust: 0,
    crates: {},
    owned: {},                 // kind -> { id: 1 }
    seen: {},                  // "kind:id" -> 1, drives the exchange
    pity: { rare: 0, epic: 0 },
    achievements: {},          // id -> unlocked timestamp
    stats: { cratesOpened: 0, dupes: 0, pulls: 0, earned: {} },
  };
}

function defaultScarcity(pct) {
  /* Crates get dearer as the collection fills, which stretches the END of the
     grind rather than the start. Once everything attainable is owned the
     surcharge lifts entirely: at that point you are only buying for uber pulls,
     and taxing a pure luck chase just makes it feel stuck. */
  if (pct >= 1) return 1;
  return 1 + 1.4 * Math.pow(pct, 1.8);
}

/**
 * @param {object} opts
 * @param {{read:function,write:function}} opts.store  persistence adapter
 * @param {Array|function} opts.registry  ownable items: {kind,id,name,rarity,requires?}
 *        `requires: {kind,id}` gates an item behind owning another (a palette
 *        that only makes sense once you have the creature it belongs to).
 * @param {object} [opts.crates]      crate table; override `cost` for your faucet
 * @param {object} [opts.rarity]      rarity tiers
 * @param {string[]} [opts.order]     rarity order, weakest first
 * @param {object} [opts.pity]        {rare, epic} — guarantee every N pulls
 * @param {string[]} [opts.exclusiveKinds] kinds only reachable from crates that
 *        name them explicitly in `pools`. Defaults to ['species'].
 * @param {number} [opts.revealOnPull] unowned items of the same rarity revealed
 *        per pull, which is what gives the exchange stock. 0 disables.
 * @param {number} [opts.dupeChance] peak odds of deliberately rolling an item
 *        you already own, scaled down by how little of that rarity you hold.
 *        This is the ONLY source of dust; at 0 the exchange has no currency.
 * @param {number} [opts.dustMultiplier] multiplier on a duplicate's payout.
 * @param {function} [opts.priceModifier] (crateId, state) => multiplier
 * @param {function} [opts.random]    injectable RNG, for deterministic tests
 */
function createLoot(opts) {
  if (!opts || !opts.store) throw new Error('createLoot: opts.store is required');
  if (!opts.registry) throw new Error('createLoot: opts.registry is required');

  const RARITY = opts.rarity || DEFAULT_RARITY;
  const ORDER = opts.order || DEFAULT_ORDER;
  const CRATES = opts.crates || DEFAULT_CRATES;
  const PITY = Object.assign({ rare: 10, epic: 40 }, opts.pity || {});
  const EXCLUSIVE = opts.exclusiveKinds || ['species'];
  const REVEAL_N = opts.revealOnPull === undefined ? 1 : opts.revealOnPull;
  /* Both default to the old behaviour so an embedder that says nothing gets
     exactly what it got before: no deliberate dupes, no dust multiplier. */
  const DUPE_CHANCE = opts.dupeChance === undefined ? 0 : opts.dupeChance;
  const DUST_MULT = opts.dustMultiplier === undefined ? 1 : opts.dustMultiplier;
  const priceModifier = opts.priceModifier || (() => 1);
  const scarcityCurve = opts.scarcity || defaultScarcity;
  const random = opts.random || Math.random;
  const labels = Object.assign({ balance: 'Points', dust: 'Shinies' }, opts.labels || {});

  let state = Object.assign(blankState(), opts.store.read() || {});
  let catalogueCache = null;

  /* Every public mutator persists, so a host can never lose a grant by
     forgetting to save. `batch` suppresses the intermediate writes during a
     multi-pull crate open, which would otherwise hit the disk four times for
     one action. */
  let batching = 0;
  const save = () => { if (batching === 0) opts.store.write(state); };
  function batch(fn) {
    batching++;
    try { return fn(); } finally { batching--; save(); }
  }
  const rank = (r) => ORDER.indexOf(r);
  const pickFrom = (arr) => arr[(random() * arr.length) | 0];
  const tier = (r) => RARITY[r] || RARITY[ORDER[1]] || {};

  function catalogue() {
    if (catalogueCache) return catalogueCache;
    const items = typeof opts.registry === 'function' ? opts.registry() : opts.registry;
    catalogueCache = items.map((i) => Object.assign({}, i, { rarity: i.rarity || 'common' }));
    return catalogueCache;
  }
  function invalidate() { catalogueCache = null; }

  function owns(kind, id) { return !!(state.owned[kind] && state.owned[kind][id]); }
  function hasSeen(kind, id) { return !!state.seen[kind + ':' + id]; }

  function reveal(kind, id) {
    state.seen[kind + ':' + id] = 1;
    save();
  }

  function grant(kind, id) {
    if (!state.owned[kind]) state.owned[kind] = {};
    const isNew = !state.owned[kind][id];
    state.owned[kind][id] = 1;
    reveal(kind, id);
    save();
    return isNew;
  }

  /** Which kinds a crate can draw from. */
  function poolsFor(crate) {
    if (crate.pools) return crate.pools;
    const kinds = new Set(catalogue().map((i) => i.kind));
    for (const k of EXCLUSIVE) kinds.delete(k);
    return [...kinds];
  }

  /**
   * Items of a rarity that could legitimately drop right now. A gated item is
   * withheld until its requirement is owned -- an uber accessory for a creature
   * you have never met is a dud pull, not a jackpot.
   */
  function poolFor(kinds, rarity) {
    return catalogue().filter((i) =>
      kinds.indexOf(i.kind) !== -1 &&
      i.rarity === rarity &&
      (!i.requires || owns(i.requires.kind, i.requires.id)));
  }

  function rollRarity(weights) {
    let total = 0;
    for (const r in weights) total += weights[r];
    let n = random() * total;
    for (const r of ORDER) {
      if (!weights[r]) continue;
      n -= weights[r];
      if (n <= 0) return r;
    }
    return ORDER[1] || ORDER[0];
  }

  /** One pull: pity escalation, pool step-down, dupe conversion. */
  function pull(crate) {
    let rarity = rollRarity(crate.weights);

    /* Pity only ever pulls a roll UP, and never touches an uber. A natural uber
       must not be demoted to epic by the epic guarantee, and no counter may
       ever manufacture one. */
    if (!tier(rarity).noPity) {
      if (state.pity.epic >= PITY.epic - 1) rarity = 'epic';
      else if (state.pity.rare >= PITY.rare - 1 && rank(rarity) < rank('rare')) rarity = 'rare';
      else if (crate.guarantee && rank(rarity) < rank(crate.guarantee)) rarity = crate.guarantee;
    }

    const kinds = poolsFor(crate);
    let pool = poolFor(kinds, rarity);
    let tries = 0;
    while (!pool.length && tries < ORDER.length) {
      rarity = ORDER[Math.max(0, rank(rarity) - 1)];
      pool = poolFor(kinds, rarity);
      tries++;
    }
    if (!pool.length) pool = catalogue().filter((i) => kinds.indexOf(i.kind) !== -1);
    if (!pool.length) return null;

    /* PREFER SOMETHING NEW — BUT NOT ABSOLUTELY, OR DUST NEVER EXISTS.
       This used to be `fresh.length ? pickFrom(fresh) : pickFrom(pool)`, an
       unconditional preference, and it quietly severed the whole exchange:
       dust comes only from duplicates, a duplicate needs every item of that
       rarity already owned, and a 26-week simulation opened 30 crates, reached
       22/52, and ended on `dust 0`. Meanwhile `revealOnPull` kept stocking the
       exchange with things to want. A shop that fills with stock and never
       issues a coin.

       So dupes happen — weighted by how much of the rarity you already hold.
       Owning 2 of 20 commons barely ever dupes, which is right when every pull
       should feel like a win; owning 18 of 20 dupes often, which is right when
       dust is the only realistic route to the last two. The rate rises exactly
       as its usefulness does, and the early game stays generous without any
       special-casing for "new player". */
    const fresh = [], held = [];
    for (const i of pool) (owns(i.kind, i.id) ? held : fresh).push(i);
    /* sqrt, not linear. Scaling straight by ownership share sounds right and
       measures wrong: holding 10% of a pool gives 0.35 x 0.10 = 3.5% odds, so
       over a realistic first two months you see about one duplicate and ~10
       dust against a 45-dust price tag — which is the same starved exchange
       the unconditional preference gave us, just slower to diagnose. sqrt
       lifts the early game (10% held -> 11% odds) while keeping the same shape
       and ceiling: ~25% at half owned, ~33% at nine-tenths. */
    const share = pool.length ? held.length / pool.length : 0;
    const dupeOdds = DUPE_CHANCE * Math.sqrt(share);
    /* DRAWN UNCONDITIONALLY, even when it cannot matter. Inside the branch it
       was short-circuited away whenever `held` was empty, so the number of RNG
       draws per pull depended on how much of that rarity you happened to own —
       and a seeded run would diverge from another seeded run at the first pull
       where ownership differed, in every roll after it. economy.js and
       simulate.js both compare seeded scenarios; a stream that reshapes itself
       around state makes those incomparable and a failing loot test
       irreproducible. */
    const roll = random();
    const item = (!fresh.length || (held.length && roll < dupeOdds))
      ? pickFrom(held.length ? held : pool)
      : pickFrom(fresh);

    if (rarity === 'uber' || rarity === 'epic') { state.pity.epic = 0; state.pity.rare = 0; }
    else if (rarity === 'rare') { state.pity.rare = 0; state.pity.epic++; }
    else { state.pity.rare++; state.pity.epic++; }

    const isNew = grant(item.kind, item.id);
    state.stats.pulls++;

    let dust = 0;
    if (!isNew) {
      /* DUST_MULT is Crumb's `scrounge` perk, which was written, given a
         creature and a description — "duplicate pulls pay a little more dust"
         — and then never read by anything. */
      dust = Math.round((tier(item.rarity).dupe || 0) * DUST_MULT);
      state.dust += dust;
      state.stats.dupes++;
    }

    /* Glimpse a few things you did not get, so the exchange has stock. Upstream
       this never happened -- grant() marks an item both owned and seen at once,
       so "seen but not owned" was unreachable and the exchange was always
       empty. Revealing on pull is what makes dust spendable.

       Deliberately drawn from every rarity in the pool rather than the one just
       pulled: same-rarity reveals dry up the moment you own all the commons,
       and glimpsing a rare you cannot roll yet is the better tease anyway. */
    const glimpsed = [];
    if (REVEAL_N > 0) {
      const unseen = catalogue().filter((i) =>
        kinds.indexOf(i.kind) !== -1 &&
        !tier(i.rarity).noExchange &&
        (!i.requires || owns(i.requires.kind, i.requires.id)) &&
        !owns(i.kind, i.id) && !hasSeen(i.kind, i.id));
      for (let n = 0; n < REVEAL_N && unseen.length; n++) {
        const g = unseen.splice((random() * unseen.length) | 0, 1)[0];
        reveal(g.kind, g.id);
        glimpsed.push({ kind: g.kind, id: g.id, name: g.name });
      }
    }

    return {
      kind: item.kind, id: item.id, name: item.name, rarity: item.rarity,
      isNew, dust, glimpsed,
    };
  }

  // ---- collection maths ------------------------------------------------
  function attainable() { return catalogue().filter((i) => !tier(i.rarity).noExchange); }
  function attainablePct() {
    const cat = attainable();
    if (!cat.length) return 0;
    return cat.filter((i) => owns(i.kind, i.id)).length / cat.length;
  }
  function scarcity() { return scarcityCurve(attainablePct()); }

  function collectionSummary() {
    const cat = catalogue();
    const by = {};
    for (const i of cat) {
      by[i.kind] = by[i.kind] || { owned: 0, total: 0 };
      by[i.kind].total++;
      if (owns(i.kind, i.id)) by[i.kind].owned++;
    }
    const owned = cat.filter((i) => owns(i.kind, i.id)).length;
    return { by, owned, total: cat.length, pct: cat.length ? owned / cat.length : 0 };
  }

  // ---- currency and crates ---------------------------------------------
  /** The faucet's entry point. `reason` is bookkeeping so a host can report
   *  where progress actually came from. */
  function earn(amount, reason) {
    const n = Math.max(0, Math.round(amount));
    if (!n) return 0;
    state.balance += n;
    state.lifetimeBalance += n;
    if (reason) state.stats.earned[reason] = (state.stats.earned[reason] || 0) + n;
    save();
    return n;
  }

  function priceOf(crateId) {
    const crate = CRATES[crateId];
    if (!crate) return Infinity;
    return Math.round(crate.cost * priceModifier(crateId, state) * scarcity());
  }

  function award(crateId, n) {
    if (!CRATES[crateId]) return { error: 'Unknown crate.' };
    state.crates[crateId] = (state.crates[crateId] || 0) + (n || 1);
    save();
    return { ok: true, crate: crateId, count: state.crates[crateId] };
  }

  function buy(crateId) {
    const price = priceOf(crateId);
    if (!CRATES[crateId]) return { error: 'Unknown crate.' };
    if (state.balance < price) return { error: `Not enough ${labels.balance}.`, price };
    state.balance -= price;
    state.crates[crateId] = (state.crates[crateId] || 0) + 1;
    save();
    return { ok: true, price };
  }

  function open(crateId) {
    const crate = CRATES[crateId];
    if (!crate) return { error: 'Unknown crate.' };
    if (!state.crates[crateId]) return { error: 'You do not have one of those.' };
    return batch(() => {
      state.crates[crateId]--;
      state.stats.cratesOpened++;
      const results = [];
      for (let i = 0; i < crate.pulls; i++) {
        const r = pull(crate);
        if (r) results.push(r);
      }
      return { crate, results };
    });
  }

  // ---- exchange: spend dust on a specific item you have glimpsed --------
  function exchangePrice(item) {
    const base = tier(item.rarity).price || 0;
    // A creature is worth more than a hat for it.
    return EXCLUSIVE.indexOf(item.kind) !== -1 ? base * 3 : base;
  }
  function exchangeable() {
    return catalogue().filter((i) =>
      !tier(i.rarity).noExchange && !owns(i.kind, i.id) && hasSeen(i.kind, i.id));
  }
  function redeem(kind, id) {
    const item = catalogue().find((i) => i.kind === kind && i.id === id);
    if (!item) return { error: 'Unknown item.' };
    if (tier(item.rarity).noExchange) return { error: `${tier(item.rarity).label} items can only be found in crates.` };
    if (owns(kind, id)) return { error: 'Already owned.' };
    if (!hasSeen(kind, id)) return { error: 'You have not seen this one yet.' };
    const price = exchangePrice(item);
    if (state.dust < price) return { error: `Not enough ${labels.dust}.`, price };
    state.dust -= price;
    grant(kind, id);
    save();
    return { ok: true, item, price };
  }

  return {
    RARITY, ORDER, CRATES, labels,
    state: () => state,
    save,
    catalogue, invalidate,
    owns, hasSeen, reveal, grant,
    earn, priceOf, award, buy, open,
    exchangeable, exchangePrice, redeem,
    collectionSummary, attainable, attainablePct, scarcity,
  };
}

module.exports = { createLoot, blankState, defaultScarcity };
