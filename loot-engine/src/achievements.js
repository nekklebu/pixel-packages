'use strict';

/**
 * Achievement engine. The check loop is generic; the list is host content.
 *
 * An achievement is:
 *   { id, name, desc, reward: {crate?, dust?, balance?}, check(state, ctx) -> bool }
 *
 * `check` is called with the loot engine's state and whatever context the host
 * passes, and must be a pure predicate. It runs often, so keep it cheap.
 *
 * Achievements are one-way. Nothing here ever un-earns one, and hosts should
 * not either -- a collection that can shrink is a collection people stop
 * looking at.
 */
function createAchievements(opts) {
  if (!opts || !opts.loot) throw new Error('createAchievements: opts.loot is required');
  const loot = opts.loot;
  const LIST = opts.list || [];
  const onUnlock = opts.onUnlock || (() => {});

  const BY_ID = {};
  for (const a of LIST) BY_ID[a.id] = a;

  /** Returns newly-unlocked achievements, rewards already granted. */
  function check(ctx) {
    const state = loot.state();
    const won = [];
    for (const a of LIST) {
      if (state.achievements[a.id]) continue;
      let ok = false;
      try {
        ok = !!a.check(state, ctx || {});
      } catch (e) {
        // A broken predicate must not take down a settlement run.
        ok = false;
      }
      if (!ok) continue;

      state.achievements[a.id] = ctx && ctx.now ? ctx.now : Date.now();
      const r = a.reward || {};
      if (r.crate) loot.award(r.crate, r.count || 1);
      if (r.dust) state.dust += r.dust;
      if (r.balance) loot.earn(r.balance, 'achievement:' + a.id);
      won.push(a);
    }
    if (won.length) {
      loot.save();
      for (const a of won) onUnlock(a);
    }
    return won;
  }

  function progress() {
    const state = loot.state();
    const done = LIST.filter((a) => state.achievements[a.id]).length;
    return { done, total: LIST.length, pct: LIST.length ? done / LIST.length : 0 };
  }

  /** Unlocked and locked, for a collection screen. */
  function all() {
    const state = loot.state();
    return LIST.map((a) => ({
      id: a.id, name: a.name, desc: a.desc, reward: a.reward,
      unlockedAt: state.achievements[a.id] || null,
    }));
  }

  return { LIST, BY_ID, check, progress, all };
}

module.exports = { createAchievements };
