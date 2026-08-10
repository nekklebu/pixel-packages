# @pixelfriend/loot-engine

Crates, rarity, pity, duplicate conversion, an exchange, and achievements.

Extracted from typagotchi's `lootbox.js` and `achievements.js`, where the weights
were tuned against simulated players rather than guessed at. Everything
game-specific is now injected, so the same economy can sit behind typing, chores,
budgeting, or anything else with a faucet.

## What is engine and what is yours

The engine owns rarity ordering, crate rolling, the pity counter, duplicate
conversion, exchange pricing, scarcity pricing, and the achievement check loop.

You inject three things:

- **a registry** — what is ownable: `{kind, id, name, rarity, requires?}`
- **a store** — where state lives (`memoryStore`, `fileStore`, `localStorageStore`)
- **a faucet** — whatever calls `earn()`

```js
const { createLoot, createAchievements, fileStore } = require('@pixelfriend/loot-engine');

const loot = createLoot({
  store: fileStore('./state/loot.json'),
  registry: () => [...palettes, ...hats, ...creatures],
  crates: MY_CRATES,              // override `cost` — see below
  labels: { balance: 'Saved', dust: 'Crumbs' },
  random: Math.random,            // inject a seeded RNG in tests
});

loot.earn(60, 'takeout-under-budget');
if (loot.buy('cozy').ok) {
  for (const pull of loot.open('cozy').results) console.log(pull.name, pull.isNew);
}
```

## Two currencies, on purpose

`balance` is earned by your faucet and buys crates — a gamble. `dust` comes only
from duplicates and buys one named item outright in the exchange — no luck
involved.

They are separate because collapsing them removes the thing that stops bad luck
feeling bad. If a duplicate paid the same currency you buy crates with, a dupe
would just be a smaller crate, and would still feel like losing.

## Things that are load-bearing

**Pity only pulls a roll up, and never touches uber.** A natural uber must not be
demoted to epic by the epic guarantee, and no counter may ever manufacture one.
`noPity` on the uber tier is what enforces this. Rolling it is the only way in;
that is what makes it a chase rather than a purchase.

**`DEFAULT_CRATES` costs are typagotchi's, and are almost certainly wrong for
you.** They are priced in typing points where a heavy day earns hundreds of
thousands. The shape — pulls, weights, guarantees — is the reusable part.
Override `cost`.

**The cheap crate has a 0.05 uber weight deliberately.** When ubers lived only in
the two dearest crates, the early game had zero uber exposure, so raising the
odds changed nothing because nobody was rolling. A lottery ticket in the cheap
crate fixes the shape of the chase without making it common.

**Crate prices rise as the collection fills** (`1 + 1.4·pct^1.8`) and the
surcharge lifts entirely at 100%. That stretches the end of the grind rather than
the start, and stops a pure luck chase feeling taxed.

**`requires` gates an item behind owning another.** An uber accessory for a
creature you have never met is a dud pull, not a jackpot.

## One fix relative to upstream

In typagotchi the exchange is unreachable. `grant()` marks an item both `owned`
and `seen` in the same call, so `exchangeable()`'s `!owns && seen` condition can
never be true and the list is always empty — dust accumulates with nothing to
spend it on.

This engine adds `revealOnPull` (default 1): every pull also glimpses an unowned
item you did not get, drawn from any rarity in the crate's pools. That is what
gives the exchange stock. Set it to `0` for upstream behaviour, or call
`reveal(kind, id)` yourself for a different policy.

Drawing from every rarity rather than the one just pulled is deliberate:
same-rarity reveals dry up the moment you own all the commons, and glimpsing a
rare you cannot roll yet is the better tease.

## Achievements

Generic check loop, host-supplied list:

```js
const ach = createAchievements({
  loot,
  onUnlock: (a) => friend.say(`${a.name}!`),
  list: [{
    id: 'first_clean_week', name: 'Spotless', desc: 'Finish a week under every limit.',
    reward: { crate: 'cozy' }, check: (s) => s.stats.earned['clean-week'] > 0,
  }],
});
ach.check();   // -> newly unlocked, rewards already granted
```

A thrown predicate is caught and treated as "not yet", so one bad check cannot
take down a settlement run.

Achievements are one-way, and nothing here ever un-earns an item. A collection
that can shrink is a collection people stop looking at.

## Tests

```bash
node test/loot.test.js
```

Seeded RNG throughout — a loot test on `Math.random()` is a flaky test that gets
ignored.
